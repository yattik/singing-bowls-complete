import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, of, BehaviorSubject } from 'rxjs';
import { map, catchError, tap } from 'rxjs/operators';
import { environment } from '../../environments/environment';

export const CHAKRA_MAP = {
  root: 'CHAKRAS.ROOT',
  sacral: 'CHAKRAS.SACRAL',
  solar: 'CHAKRAS.SOLAR',
  heart: 'CHAKRAS.HEART',
  throat: 'CHAKRAS.THROAT',
  third: 'CHAKRAS.THIRD',
  crown: 'CHAKRAS.CROWN'
} as const;

export type ChakraKey = keyof typeof CHAKRA_MAP;

// ─── Bowl spec sheet code → label maps ──────────────────────────────────────
// Raw codes seeded into `product.metadata` (see `seed-products.ts`) for Tibetan bowls:
// `note` ("DO"/"RE"/...), `gamme` (French free text: "gravé"/"Full Moon"/"naturel"/...),
// `typeGrave` (engraving motif, e.g. "Ganesha"). `buildSpecLines` resolves these straight
// to display text for the active language (mirroring the seed script's own bilingual
// label maps) rather than going through the i18n JSON pipe — the codes are a small, fixed
// enumeration that isn't admin-editable, so a lightweight lookup here is simpler than
// adding ~20 new i18n keys just to spell out "Do", "Ganesha", etc. Only the row labels
// (Gamme, Note/Chakra, Fréquence, ...) use real i18n keys, translated in the template.

type Lang2 = 'en' | 'fr';

/** Musical note code (French solfège, as seeded) → display label, per language. */
const NOTE_LABEL: Record<Lang2, Record<string, string>> = {
  fr: { DO: 'Do', RE: 'Ré', MI: 'Mi', FA: 'Fa', SOL: 'Sol', LA: 'La', SI: 'Si' },
  en: { DO: 'C', RE: 'D', MI: 'E', FA: 'F', SOL: 'G', LA: 'A', SI: 'B' }
};

/** Bowl "gamme" (range/finish) — normalized `metadata.gamme` text → display label. */
const GAMME_LABEL: Record<Lang2, Record<string, string>> = {
  fr: { 'full moon': 'Full Moon', 'gravé': 'Gravé', grave: 'Gravé', naturel: 'Naturel' },
  en: { 'full moon': 'Full Moon', 'gravé': 'Engraved', grave: 'Engraved', naturel: 'Plain' }
};

/** Known engraving motifs (`metadata.typeGrave`) → display label; unknown motifs keep the raw text. */
const TYPE_GRAVE_LABEL: Record<Lang2, Record<string, string>> = {
  fr: {
    'fleur de vie': 'Fleur de vie',
    ganesha: 'Ganesha',
    chakra: 'Chakra',
    aum: 'Aum',
    'double dorjee': 'Double Dorjee',
    buddha: 'Buddha',
    'déesse': 'Déesse',
    shiva: 'Shiva',
    kali: 'Kali'
  },
  en: {
    'fleur de vie': 'Flower of Life',
    ganesha: 'Ganesha',
    chakra: 'Chakra',
    aum: 'Aum',
    'double dorjee': 'Double Dorje',
    buddha: 'Buddha',
    'déesse': 'Goddess',
    shiva: 'Shiva',
    kali: 'Kali'
  }
};

/** Resolve a `Lang2` from the app's active language, defaulting non-fr/en to English. */
function toLang2(lang: string): Lang2 {
  return lang === 'fr' ? 'fr' : 'en';
}

export interface Product {
  id: string;
  title: string;
  type: string;
  /** Musical note / chakra. `null` when the product has no associated note (e.g. malas, accessories). */
  chakra: ChakraKey | null;
  weight: number;
  /** Diameter in centimetres, or `null` when not recorded (mirrors backend `diameterCm`). */
  diameter?: number | null;
  price: number;
  originalPrice?: number;
  bg: string;
  stockQuantity: number;
  featured?: boolean;
  description?: string;
  sku?: string;
  images?: string[];
  audio?: string[];
  videos?: string[];
  /** Raw backend metadata (jsonb). Holds admin-editable extras such as `includes` (see resolveIncludesFromMetadata). */
  metadata?: Record<string, any> | null;
}

export interface ProductMeta {
  descriptionKey: string;
  highlightsKeys: string[];
  gallery: string[];
  audio?: string;
  videos?: string[];
}

export interface ProductPresentation {
  typeLabel: string;
  /** i18n key for the note/chakra label, or '' when the product has no note. */
  chakraLabel: string;
  descriptionKey: string;
  highlightsKeys: string[];
  /**
   * "What's included" lines (plain text, already resolved for the active language).
   * Sourced ONLY from admin-entered `product.metadata.includes`; empty when the admin
   * has set nothing, in which case the section is not rendered (no per-type defaults).
   */
  includesCustom: string[];
  /**
   * Structured spec sheet lines (gamme/motif, note+chakra, frequency, weight, diameter),
   * shown as a bullet list under the product title on the PDP — mirrors the reference
   * "Gamme / Note-Chakra / Fréquence / Poids / Diamètre" layout. Built from `product.chakra`,
   * `product.weight`, `product.diameter` and the raw seeded `metadata` fields
   * (`gamme`, `typeGrave`, `note`, `frequency`); empty for products with none of this data
   * (e.g. jewellery, wellness items). See `buildSpecLines`.
   */
  specs: SpecLine[];
  gallery: string[];
  audio?: string[];
  sku?: string;
  videos?: string[];
  media: ProductMediaItem[];
}

/** One line of the structured product spec sheet (label + value, both plain display text). */
export interface SpecLine {
  /** i18n key for the label, e.g. `PRODUCTS.SPECS.FREQUENCY`. */
  labelKey: string;
  /** Already-resolved display value (not an i18n key — built from product data). */
  value: string;
  /**
   * Router path for the value, when it should link to the matching catalogue listing
   * (e.g. Gamme → that bowl type, Note/Chakra → that chakra filter). `undefined` renders
   * the value as plain text.
   */
  link?: string[];
  /** Query params for `link` (e.g. `{ type: 'engraved' }` or `{ chakra: 'root' }`). */
  queryParams?: Record<string, string>;
}

export interface ProductMediaItem {
  type: 'image' | 'video';
  src: string;
  poster?: string;
}

// ─── Taxonomy ───────────────────────────────────────────────────────────────
// Single source of truth for the storefront taxonomy. It is mirrored on the backend in
// `singing-bowls-backend/src/products/taxonomy.constants.ts` (used to validate admin
// writes) — keep the two in sync when adding or renaming a category/sub-category.

/** The four main categories, in the order they appear in the nav and on the homepage. */
export const CATEGORY_ORDER = ['bowls', 'jewelry_statues', 'wellness', 'sound_instruments'] as const;

export type CategorySlug = (typeof CATEGORY_ORDER)[number];

/**
 * Sub-categories per category, in display order.
 *
 * Note: the backend keeps `accessories` out of the "All in category" bowls listing
 * (`CATEGORY_LISTING_EXCLUDED_TYPES` in `products/taxonomy.constants.ts`), so the "All"
 * tile shows bowls only; the accessories tile (`?type=accessories`) still lists them.
 */
export const CATEGORY_GROUPS: Record<string, string[]> = {
  bowls: [
    'plain',
    'engraved',
    'full_moon',
    'lingam',
    'therapeutic',
    'large_volume',
    'bowls_other',
    'accessories'
  ],
  jewelry_statues: ['statues', 'malas', 'bracelets', 'sacred_other'],
  wellness: ['neti_pot', 'tongue_scraper', 'incense', 'ayurvedic_oils', 'wellness_other'],
  sound_instruments: ['gongs', 'diapasons', 'instruments_other']
};

/**
 * Categories whose sub-categories are surfaced to shoppers (header dropdown, tile row on
 * the listing page, sidebar filter). The remaining categories still tag their products by
 * sub-category for the admin, but the storefront shows the whole category as one listing
 * because the assortment is still small.
 */
export const CATEGORIES_WITH_PUBLIC_SUBCATEGORIES: string[] = ['bowls', 'jewelry_statues'];

/** Sub-categories to show to shoppers for a category — empty when they stay admin-only. */
export function publicSubcategories(category: string): string[] {
  return CATEGORIES_WITH_PUBLIC_SUBCATEGORIES.includes(category)
    ? (CATEGORY_GROUPS[category] ?? [])
    : [];
}

/** Short i18n labels for every category and sub-category slug (nav, tiles, breadcrumbs). */
export const TYPE_MAP: Record<string, string> = {
  // Categories
  bowls: 'NAV.BOWLS',
  jewelry_statues: 'NAV.SACRED',
  wellness: 'NAV.WELLNESS',
  sound_instruments: 'NAV.SOUND_INSTR',
  // 1) Bols Tibétains
  plain: 'BOWLS.PLAIN',
  engraved: 'BOWLS.ENGRAVED',
  full_moon: 'BOWLS.FULL_MOON',
  lingam: 'BOWLS.LINGAM',
  therapeutic: 'BOWLS.THERAPEUTIC',
  large_volume: 'BOWLS.LARGE',
  bowls_other: 'BOWLS.OTHER',
  accessories: 'BOWLS.ACCESSORIES',
  // 2) Bijoux Sacrés & Statues
  statues: 'SACRED.STATUES',
  malas: 'SACRED.MALAS',
  bracelets: 'SACRED.BRACELETS',
  sacred_other: 'SACRED.OTHER',
  // 3) Bien-être & Ayurveda
  neti_pot: 'WELLNESS.NETI_POT',
  tongue_scraper: 'WELLNESS.TONGUE_SCRAPER',
  incense: 'WELLNESS.INCENSE',
  ayurvedic_oils: 'WELLNESS.AYURVEDIC_OILS',
  wellness_other: 'WELLNESS.OTHER',
  // 4) Instruments Sonores
  gongs: 'INSTR.GONGS',
  diapasons: 'INSTR.TUNING_FORKS',
  instruments_other: 'INSTR.OTHER'
};

/**
 * Illustrated icon per category/sub-category.
 *
 * Files live in `public/category-icons/<slug>.webp` (256x256, transparent) and are copied to
 * the build root by the `public` asset glob in `angular.json`, so the served path is
 * `/category-icons/<slug>.webp`. **The filename must match the taxonomy slug exactly** —
 * adding a sub-category means adding the matching artwork, or the tile renders a broken image.
 * Full-resolution sources are archived outside the build in `icon-sources/` (git-ignored).
 */
export function taxonomyIcon(slug: string): string {
  return `/category-icons/${slug}.webp`;
}

export const TYPE_TO_CATEGORY: Record<string, string> = Object.entries(CATEGORY_GROUPS).reduce(
  (acc, [category, types]) => {
    types.forEach(type => {
      acc[type] = category;
    });
    return acc;
  },
  {} as Record<string, string>
);

/**
 * i18n key for a category/sub-category slug. Falls back to a prettified slug for values
 * that are not part of the taxonomy (legacy rows), which the translate pipe passes through
 * unchanged — so unknown slugs stay readable instead of rendering a raw key.
 */
export function taxonomyLabelKey(slug: string | null | undefined): string {
  if (!slug) return '';
  return TYPE_MAP[slug] ?? slug.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

export interface NavTaxonomyItem {
  slug: string;
  labelKey: string;
  /** Served path of the illustrated icon (see `taxonomyIcon`). */
  icon: string;
}

export interface NavCategory extends NavTaxonomyItem {
  /** Empty for categories whose sub-categories stay admin-only. */
  subcategories: NavTaxonomyItem[];
}

/** Navigation model for the header menubar and the mobile drawer. */
export function buildNavCategories(): NavCategory[] {
  return CATEGORY_ORDER.map(slug => ({
    slug,
    labelKey: TYPE_MAP[slug],
    icon: taxonomyIcon(slug),
    subcategories: publicSubcategories(slug).map(sub => ({
      slug: sub,
      labelKey: TYPE_MAP[sub],
      icon: taxonomyIcon(sub)
    }))
  }));
}

// ─── Category / sub-category editorial content ──────────────────────────────
// Rendered above the product grid on the listing page. The copy itself lives in
// `src/assets/i18n/{en,fr}.json` under `TAXONOMY.*`; only the structure is here so
// inline links stay real router links instead of raw HTML.

/** One line of editorial copy: optional bold lead-in, text, an inline link, and a tail. */
export interface TaxonomyLine {
  /** Bold lead-in, e.g. "Prêt à l'usage :". */
  labelKey?: string;
  /** Text rendered before the inline link (or the whole line when there is no link). */
  textKey?: string;
  /** Label of the inline link. */
  linkKey?: string;
  /** Router path the inline link points at. */
  link?: string;
  /** Text rendered after the inline link. */
  tailKey?: string;
}

export interface TaxonomyBlock {
  /** Heading shown above the copy (also used as the page H1). */
  titleKey: string;
  /** Optional bold hook line, e.g. "Vous cherchez un authentique bol chantant tibétain ?". */
  hookKey?: string;
  /** Lead paragraphs, in order. */
  paragraphKeys: string[];
  /** Bulleted selling points. */
  bullets: TaxonomyLine[];
  /** Closing lines, rendered with a pointer glyph. */
  notes: TaxonomyLine[];
}

const GUIDE_PAGE = '/info/nos-conseils';
const APPOINTMENT_PAGE = '/info/essayer-bols';
const GUARANTEE_PAGE = '/info/guarantee';
const CONTACT_PAGE = '/contact';

/** Reassurance bullets repeated under every Tibetan bowl sub-category. */
const BOWL_BULLETS: TaxonomyLine[] = [
  { labelKey: 'TAXONOMY.BOWLS_COMMON.READY_LABEL', textKey: 'TAXONOMY.BOWLS_COMMON.READY_TEXT' },
  {
    labelKey: 'TAXONOMY.BOWLS_COMMON.SAFETY_LABEL',
    linkKey: 'TAXONOMY.BOWLS_COMMON.SAFETY_LINK',
    link: GUARANTEE_PAGE,
    tailKey: 'TAXONOMY.BOWLS_COMMON.SAFETY_TAIL'
  },
  { labelKey: 'TAXONOMY.BOWLS_COMMON.GUIDED_LABEL', textKey: 'TAXONOMY.BOWLS_COMMON.GUIDED_TEXT' }
];

/** Buying-guide + appointment call-outs — formerly shown under every bowl sub-category
 *  but removed per design: they added visual noise without clear value. */
const BOWL_NOTES: TaxonomyLine[] = [];

/** Lead paragraph shared by the sacred jewellery category and each of its sub-categories. */
const SACRED_LEAD = 'TAXONOMY.JEWELRY_STATUES.LEAD';

export const TAXONOMY_CONTENT: Record<string, TaxonomyBlock> = {
  // ── 1) Bols Tibétains ────────────────────────────────────────────────────
  bowls: {
    titleKey: 'CATEGORIES.BOWLS',
    hookKey: 'TAXONOMY.BOWLS.HOOK',
    paragraphKeys: ['TAXONOMY.BOWLS.LEAD'],
    bullets: BOWL_BULLETS,
    notes: BOWL_NOTES
  },
  plain: {
    titleKey: 'BOWLS.PLAIN',
    paragraphKeys: ['TAXONOMY.PLAIN.LEAD', 'TAXONOMY.PLAIN.LEAD_2'],
    bullets: BOWL_BULLETS,
    notes: BOWL_NOTES
  },
  engraved: {
    titleKey: 'BOWLS.ENGRAVED',
    paragraphKeys: ['TAXONOMY.ENGRAVED.LEAD'],
    bullets: BOWL_BULLETS,
    notes: BOWL_NOTES
  },
  full_moon: {
    titleKey: 'BOWLS.FULL_MOON',
    paragraphKeys: ['TAXONOMY.FULL_MOON.LEAD'],
    bullets: BOWL_BULLETS,
    notes: BOWL_NOTES
  },
  lingam: {
    titleKey: 'BOWLS.LINGAM',
    paragraphKeys: ['TAXONOMY.LINGAM.LEAD'],
    bullets: BOWL_BULLETS,
    notes: BOWL_NOTES
  },
  therapeutic: {
    titleKey: 'BOWLS.THERAPEUTIC',
    paragraphKeys: ['TAXONOMY.THERAPEUTIC.LEAD'],
    bullets: BOWL_BULLETS,
    notes: BOWL_NOTES
  },
  large_volume: {
    titleKey: 'BOWLS.LARGE',
    paragraphKeys: ['TAXONOMY.LARGE_VOLUME.LEAD'],
    bullets: BOWL_BULLETS,
    notes: [
      ...BOWL_NOTES,
      {
        labelKey: 'TAXONOMY.LARGE_VOLUME.PRO_TIP_LABEL',
        textKey: 'TAXONOMY.LARGE_VOLUME.PRO_TIP_TEXT'
      },
      {
        labelKey: 'TAXONOMY.LARGE_VOLUME.MADE_TO_ORDER_LABEL',
        textKey: 'TAXONOMY.LARGE_VOLUME.MADE_TO_ORDER_TEXT',
        linkKey: 'TAXONOMY.LARGE_VOLUME.MADE_TO_ORDER_LINK',
        link: CONTACT_PAGE,
        tailKey: 'TAXONOMY.LARGE_VOLUME.MADE_TO_ORDER_TAIL'
      }
    ]
  },
  bowls_other: {
    titleKey: 'BOWLS.OTHER',
    paragraphKeys: ['TAXONOMY.BOWLS_OTHER.LEAD'],
    bullets: BOWL_BULLETS,
    notes: BOWL_NOTES
  },
  accessories: {
    titleKey: 'BOWLS.ACCESSORIES',
    paragraphKeys: ['TAXONOMY.ACCESSORIES.LEAD'],
    bullets: [
      {
        labelKey: 'TAXONOMY.ACCESSORIES.STICKS_LABEL',
        textKey: 'TAXONOMY.ACCESSORIES.STICKS_TEXT'
      },
      {
        labelKey: 'TAXONOMY.ACCESSORIES.BEATERS_LABEL',
        textKey: 'TAXONOMY.ACCESSORIES.BEATERS_TEXT'
      },
      {
        labelKey: 'TAXONOMY.ACCESSORIES.CUSHIONS_LABEL',
        textKey: 'TAXONOMY.ACCESSORIES.CUSHIONS_TEXT'
      }
    ],
    notes: []
  },

  // ── 2) Bijoux Sacrés & Statues ───────────────────────────────────────────
  jewelry_statues: {
    titleKey: 'CATEGORIES.SACRED',
    paragraphKeys: [SACRED_LEAD],
    bullets: [
      {
        labelKey: 'TAXONOMY.JEWELRY_STATUES.STATUES_LABEL',
        textKey: 'TAXONOMY.JEWELRY_STATUES.STATUES_TEXT'
      },
      {
        labelKey: 'TAXONOMY.JEWELRY_STATUES.MALAS_LABEL',
        textKey: 'TAXONOMY.JEWELRY_STATUES.MALAS_TEXT'
      },
      {
        labelKey: 'TAXONOMY.JEWELRY_STATUES.ETHICAL_LABEL',
        textKey: 'TAXONOMY.JEWELRY_STATUES.ETHICAL_TEXT'
      }
    ],
    notes: [{ textKey: 'TAXONOMY.JEWELRY_STATUES.CTA' }]
  },
  statues: {
    titleKey: 'SACRED.STATUES',
    paragraphKeys: [SACRED_LEAD],
    bullets: [
      {
        labelKey: 'TAXONOMY.JEWELRY_STATUES.STATUES_LABEL',
        textKey: 'TAXONOMY.JEWELRY_STATUES.STATUES_TEXT'
      }
    ],
    notes: []
  },
  malas: {
    titleKey: 'SACRED.MALAS',
    paragraphKeys: [SACRED_LEAD],
    bullets: [
      {
        labelKey: 'TAXONOMY.MALAS.LABEL',
        textKey: 'TAXONOMY.MALAS.TEXT'
      }
    ],
    notes: []
  },
  bracelets: {
    titleKey: 'SACRED.BRACELETS',
    paragraphKeys: [SACRED_LEAD],
    bullets: [
      {
        labelKey: 'TAXONOMY.BRACELETS.LABEL',
        textKey: 'TAXONOMY.BRACELETS.TEXT'
      }
    ],
    notes: []
  },
  sacred_other: {
    titleKey: 'SACRED.OTHER',
    paragraphKeys: [SACRED_LEAD],
    bullets: [],
    notes: []
  },

  // ── 3) Bien-être & Ayurveda ──────────────────────────────────────────────
  wellness: {
    titleKey: 'CATEGORIES.WELLNESS',
    paragraphKeys: ['TAXONOMY.WELLNESS.LEAD'],
    bullets: [
      { labelKey: 'TAXONOMY.WELLNESS.RITUALS_LABEL', textKey: 'TAXONOMY.WELLNESS.RITUALS_TEXT' },
      { labelKey: 'TAXONOMY.WELLNESS.CARE_LABEL', textKey: 'TAXONOMY.WELLNESS.CARE_TEXT' },
      { labelKey: 'TAXONOMY.WELLNESS.QUALITY_LABEL', textKey: 'TAXONOMY.WELLNESS.QUALITY_TEXT' }
    ],
    notes: [{ textKey: 'TAXONOMY.WELLNESS.CTA' }]
  },

  // ── 4) Instruments Sonores ───────────────────────────────────────────────
  sound_instruments: {
    titleKey: 'CATEGORIES.SOUND_INSTR',
    paragraphKeys: ['TAXONOMY.SOUND_INSTRUMENTS.LEAD'],
    bullets: [
      {
        labelKey: 'TAXONOMY.SOUND_INSTRUMENTS.THERAPY_LABEL',
        textKey: 'TAXONOMY.SOUND_INSTRUMENTS.THERAPY_TEXT'
      },
      {
        labelKey: 'TAXONOMY.SOUND_INSTRUMENTS.EXPLORATION_LABEL',
        textKey: 'TAXONOMY.SOUND_INSTRUMENTS.EXPLORATION_TEXT'
      },
      {
        labelKey: 'TAXONOMY.SOUND_INSTRUMENTS.SELECTION_LABEL',
        textKey: 'TAXONOMY.SOUND_INSTRUMENTS.SELECTION_TEXT'
      }
    ],
    notes: [{ textKey: 'TAXONOMY.SOUND_INSTRUMENTS.CTA' }]
  }
};

/** Editorial block for a category or sub-category slug, or `null` when there is none. */
export function taxonomyContent(slug: string | null | undefined): TaxonomyBlock | null {
  if (!slug) return null;
  return TAXONOMY_CONTENT[slug] ?? null;
}

/**
 * Homepage "Shop by collection" cards: the four categories with their long titles and icons.
 * The catalogue has no category artwork, so the cards render an icon rather than an image.
 */
export function buildCollectionCards(): NavTaxonomyItem[] {
  return CATEGORY_ORDER.map(slug => ({
    slug,
    labelKey: TAXONOMY_CONTENT[slug]?.titleKey ?? TYPE_MAP[slug],
    icon: taxonomyIcon(slug)
  }));
}

// Per-type presentation defaults for description + highlights + media.
// NOTE: "What's included" is intentionally NOT defined here — that list is
// admin-managed per product via `product.metadata.includes` (see buildProductPresentation).
export const PRODUCT_META_BY_TYPE: Record<string, ProductMeta> = {
  engraved: {
    descriptionKey: 'PRODUCTS.DESCRIPTIONS.ENGRAVED',
    highlightsKeys: ['PRODUCTS.HIGHLIGHTS.HAND_HAMMERED', 'PRODUCTS.HIGHLIGHTS.PURE_TONE', 'PRODUCTS.HIGHLIGHTS.FAIR_TRADE'],
    gallery: []
  },
  full_moon: {
    descriptionKey: 'PRODUCTS.DESCRIPTIONS.FULL_MOON',
    highlightsKeys: ['PRODUCTS.HIGHLIGHTS.FULL_MOON', 'PRODUCTS.HIGHLIGHTS.HARMONICS', 'PRODUCTS.HIGHLIGHTS.ENERGY_BALANCE'],
    gallery: []
  },
  plain: {
    descriptionKey: 'PRODUCTS.DESCRIPTIONS.PLAIN',
    highlightsKeys: ['PRODUCTS.HIGHLIGHTS.STARTER_FRIENDLY', 'PRODUCTS.HIGHLIGHTS.WARM_TONE', 'PRODUCTS.HIGHLIGHTS.CRAFTED_NEPAL'],
    gallery: []
  },
  lingam: {
    descriptionKey: 'PRODUCTS.DESCRIPTIONS.LINGAM',
    highlightsKeys: ['PRODUCTS.HIGHLIGHTS.HAND_HAMMERED', 'PRODUCTS.HIGHLIGHTS.ENERGY_BALANCE', 'PRODUCTS.HIGHLIGHTS.RARE_FIND'],
    gallery: []
  },
  therapeutic: {
    descriptionKey: 'PRODUCTS.DESCRIPTIONS.THERAPEUTIC',
    highlightsKeys: ['PRODUCTS.HIGHLIGHTS.DEEP_RESONANCE', 'PRODUCTS.HIGHLIGHTS.SOUND_HEALING', 'PRODUCTS.HIGHLIGHTS.HAND_HAMMERED'],
    gallery: []
  },
  bowls_other: {
    descriptionKey: 'PRODUCTS.DESCRIPTIONS.BOWLS_OTHER',
    highlightsKeys: ['PRODUCTS.HIGHLIGHTS.COLLECTOR', 'PRODUCTS.HIGHLIGHTS.AUTHENTIC_PATINA', 'PRODUCTS.HIGHLIGHTS.RARE_FIND'],
    gallery: []
  },
  accessories: {
    descriptionKey: 'PRODUCTS.DESCRIPTIONS.ACCESSORIES',
    highlightsKeys: ['PRODUCTS.HIGHLIGHTS.SIZED_FOR_BOWLS', 'PRODUCTS.HIGHLIGHTS.SOFT_FABRIC', 'PRODUCTS.HIGHLIGHTS.HANDMADE'],
    gallery: []
  },
  large_volume: {
    descriptionKey: 'PRODUCTS.DESCRIPTIONS.LARGE_VOLUME',
    highlightsKeys: ['PRODUCTS.HIGHLIGHTS.GROUNDING', 'PRODUCTS.HIGHLIGHTS.DEEP_RESONANCE', 'PRODUCTS.HIGHLIGHTS.SOUND_BATH'],
    gallery: []
  },
  malas: {
    descriptionKey: 'PRODUCTS.DESCRIPTIONS.MALA',
    highlightsKeys: ['PRODUCTS.HIGHLIGHTS.MEDITATION', 'PRODUCTS.HIGHLIGHTS.NATURAL_BEADS', 'PRODUCTS.HIGHLIGHTS.HAND_STRUNG'],
    gallery: []
  },
  bracelets: {
    descriptionKey: 'PRODUCTS.DESCRIPTIONS.BRACELET',
    highlightsKeys: ['PRODUCTS.HIGHLIGHTS.NATURAL_BEADS', 'PRODUCTS.HIGHLIGHTS.RESIZABLE', 'PRODUCTS.HIGHLIGHTS.FAIR_TRADE'],
    gallery: []
  },
  statues: {
    descriptionKey: 'PRODUCTS.DESCRIPTIONS.STATUES',
    highlightsKeys: ['PRODUCTS.HIGHLIGHTS.HAND_FINISHED', 'PRODUCTS.HIGHLIGHTS.BRASS_ALLOY', 'PRODUCTS.HIGHLIGHTS.SHRINE_READY'],
    gallery: []
  },
  sacred_other: {
    descriptionKey: 'PRODUCTS.DESCRIPTIONS.SACRED_OTHER',
    highlightsKeys: ['PRODUCTS.HIGHLIGHTS.HANDMADE', 'PRODUCTS.HIGHLIGHTS.FAIR_TRADE'],
    gallery: []
  },
  neti_pot: {
    descriptionKey: 'PRODUCTS.DESCRIPTIONS.NETI_POT',
    highlightsKeys: ['PRODUCTS.HIGHLIGHTS.NATURAL_MATERIALS', 'PRODUCTS.HIGHLIGHTS.HANDMADE'],
    gallery: []
  },
  tongue_scraper: {
    descriptionKey: 'PRODUCTS.DESCRIPTIONS.TONGUE_SCRAPER',
    highlightsKeys: ['PRODUCTS.HIGHLIGHTS.NATURAL_MATERIALS', 'PRODUCTS.HIGHLIGHTS.HANDMADE'],
    gallery: []
  },
  incense: {
    descriptionKey: 'PRODUCTS.DESCRIPTIONS.INCENSE',
    highlightsKeys: ['PRODUCTS.HIGHLIGHTS.SMALL_BATCH', 'PRODUCTS.HIGHLIGHTS.NATURAL_SCENTS', 'PRODUCTS.HIGHLIGHTS.LONG_BURN'],
    gallery: []
  },
  ayurvedic_oils: {
    descriptionKey: 'PRODUCTS.DESCRIPTIONS.AYURVEDIC_OILS',
    highlightsKeys: ['PRODUCTS.HIGHLIGHTS.AYURVEDIC_FORMULA', 'PRODUCTS.HIGHLIGHTS.ORGANIC', 'PRODUCTS.HIGHLIGHTS.SMALL_BATCH'],
    gallery: []
  },
  wellness_other: {
    descriptionKey: 'PRODUCTS.DESCRIPTIONS.WELLNESS_OTHER',
    highlightsKeys: ['PRODUCTS.HIGHLIGHTS.NATURAL_MATERIALS', 'PRODUCTS.HIGHLIGHTS.SMALL_BATCH'],
    gallery: []
  },
  gongs: {
    descriptionKey: 'PRODUCTS.DESCRIPTIONS.GONGS',
    highlightsKeys: ['PRODUCTS.HIGHLIGHTS.HARMONICS', 'PRODUCTS.HIGHLIGHTS.SOUND_HEALING', 'PRODUCTS.HIGHLIGHTS.DEEP_RESONANCE'],
    gallery: []
  },
  diapasons: {
    descriptionKey: 'PRODUCTS.DESCRIPTIONS.TUNING_FORK',
    highlightsKeys: ['PRODUCTS.HIGHLIGHTS.MEDICAL_GRADE', 'PRODUCTS.HIGHLIGHTS.PURE_TONE', 'PRODUCTS.HIGHLIGHTS.CHAKRA_MATCHED'],
    gallery: []
  },
  instruments_other: {
    descriptionKey: 'PRODUCTS.DESCRIPTIONS.OTHER',
    highlightsKeys: ['PRODUCTS.HIGHLIGHTS.HANDMADE', 'PRODUCTS.HIGHLIGHTS.SMALL_BATCH'],
    gallery: []
  }
};

const DEFAULT_META: ProductMeta = {
  descriptionKey: 'PRODUCTS.DESCRIPTIONS.DEFAULT',
  highlightsKeys: ['PRODUCTS.HIGHLIGHTS.CRAFTED_NEPAL'],
  gallery: [],
  videos: []
};

// Backend response interfaces
interface BackendProduct {
  id: string;
  sku: string;
  slug: string;
  category: string;
  type: string;
  chakra: string | null;
  title: string;
  description: string;
  shortDescription: string;
  price: number;
  originalPrice: number | null;
  discount: number;
  stockQuantity: number;
  inStock: boolean;
  weight: number | null;
  diameter: number | null;
  metadata: Record<string, any> | null;
  featured: boolean;
  images: string[];
  audio: string[];
  videos: string[];
  primaryImage: string | null;
  createdAt: string;
  updatedAt: string;
}

interface PaginatedResponse {
  data: BackendProduct[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface FilterRanges {
  price: { min: number; max: number };
  weight: { min: number; max: number };
}

/**
 * Resolve the admin-entered "What's included" list from a product's metadata for
 * the given language. Metadata shape: `metadata.includes = { en: string[], fr: string[] }`.
 * Falls back to the English list when the requested language has no entries.
 * Returns an empty array when nothing usable is stored.
 */
export function resolveIncludesFromMetadata(
  metadata: Record<string, any> | null | undefined,
  lang: string
): string[] {
  const includes = metadata?.['includes'];
  if (!includes || typeof includes !== 'object') {
    return [];
  }
  const forLang = includes[lang];
  const chosen =
    Array.isArray(forLang) && forLang.length
      ? forLang
      : Array.isArray(includes['en'])
        ? includes['en']
        : [];
  return chosen
    .filter((item: unknown) => typeof item === 'string' && item.trim().length > 0)
    .map((item: string) => item.trim());
}

/**
 * Build the structured spec-sheet lines shown under the product title on the PDP
 * (Gamme / Note+Chakra / Fréquence / Poids / Diamètre — see the reference screenshot).
 * Sourced from `product.chakra`, `product.weight`, `product.diameter`, and the raw
 * `gamme`/`typeGrave`/`note`/`frequency` fields seeded onto `product.metadata` for
 * Tibetan bowls (see `seed-products.ts`). Returns `[]` when a product has none of this
 * data (jewellery, wellness items, instruments) — the section is hidden in that case.
 */
export function buildSpecLines(product: Product, lang: string = 'en'): SpecLine[] {
  const l2 = toLang2(lang);
  const metadata = product.metadata;
  const lines: SpecLine[] = [];

  const rawGamme = typeof metadata?.['gamme'] === 'string' ? metadata['gamme'].trim() : '';
  const rawTypeGrave = typeof metadata?.['typeGrave'] === 'string' ? metadata['typeGrave'].trim() : '';
  if (rawGamme) {
    const gammeLabel = GAMME_LABEL[l2][rawGamme.toLowerCase()] ?? rawGamme;
    const motifLabel = rawTypeGrave
      ? (TYPE_GRAVE_LABEL[l2][rawTypeGrave.toLowerCase()] ?? rawTypeGrave)
      : '';
    // `product.type` is the bowl's own sub-category slug (e.g. `engraved`, `full_moon`),
    // already the taxonomy value used everywhere else to filter/link the catalogue — so
    // the Gamme value links straight to "more bowls of this range" via the same
    // `/products?type=<slug>` pattern as the sub-category tiles and breadcrumbs.
    lines.push({
      labelKey: 'PRODUCTS.SPECS.GAMME',
      value: motifLabel ? `${gammeLabel} (${motifLabel})` : gammeLabel,
      link: ['/products'],
      queryParams: { type: product.type }
    });
  }

  const rawNote = typeof metadata?.['note'] === 'string' ? metadata['note'].trim().toUpperCase() : '';
  const noteLabel = rawNote ? (NOTE_LABEL[l2][rawNote] ?? rawNote) : '';
  const chakraLabel = product.chakra ? (CHAKRA_MAP[product.chakra] ?? product.chakra) : '';
  if (noteLabel || chakraLabel) {
    const value = [noteLabel, chakraLabel].filter(Boolean).join(' / ');
    // Links to the catalogue pre-filtered by chakra (`?chakra=<key>`), the same filter the
    // sidebar dropdown drives — only when the product actually has a chakra key to filter on.
    lines.push({
      labelKey: 'PRODUCTS.SPECS.NOTE_CHAKRA',
      value,
      ...(product.chakra ? { link: ['/products'], queryParams: { chakra: product.chakra } } : {})
    });
  }

  const frequency = Number(metadata?.['frequency']);
  if (frequency > 0) {
    lines.push({ labelKey: 'PRODUCTS.SPECS.FREQUENCY', value: `${Math.round(frequency)} Hz` });
  }

  if (product.weight > 0) {
    lines.push({ labelKey: 'PRODUCTS.SPECS.WEIGHT', value: `${Math.round(product.weight)} g` });
  }

  if (product.diameter) {
    // `Product.diameter` is in centimetres (mirrors backend `diameterCm`); the reference
    // layout shows millimetres, so convert here for display only.
    lines.push({ labelKey: 'PRODUCTS.SPECS.DIAMETER', value: `${Math.round(product.diameter * 10)} mm` });
  }

  return lines;
}

export function buildProductPresentation(product: Product, lang: string = 'en'): ProductPresentation {
  const meta = PRODUCT_META_BY_TYPE[product.type] ?? DEFAULT_META;
  
  // Use product images if available, otherwise fall back to meta gallery
  let gallery = product.images && product.images.length > 0 
    ? product.images 
    : (meta.gallery?.length ? meta.gallery : DEFAULT_META.gallery);
  
  // Use product videos if available, otherwise fall back to meta videos
  let videos = product.videos && product.videos.length > 0
    ? product.videos
    : (meta.videos?.length ? meta.videos : DEFAULT_META.videos ?? []);
  
  // Use product audio if available, otherwise fall back to meta audio
  let audio = product.audio && product.audio.length > 0 
    ? product.audio 
    : (meta.audio ? [meta.audio] : []);

  const media: ProductMediaItem[] = [
    ...gallery.map(src => ({ type: 'image' as const, src })),
    ...videos.map(src => ({ type: 'video' as const, src, poster: gallery[0] }))
  ];

  // "What's included" is admin-managed only: it comes solely from product.metadata.includes.
  // When the admin has set nothing, the list stays empty and the section is hidden — there
  // are no per-type defaults (PRODUCT_META_BY_TYPE.includesKeys is no longer used here).
  // Rendered for all product types, including Tibetan bowl sub-types.
  const includesCustom = resolveIncludesFromMetadata(product.metadata, lang);
  const specs = buildSpecLines(product, lang);

  return {
    typeLabel: TYPE_MAP[product.type] ?? product.type,
    chakraLabel: product.chakra ? (CHAKRA_MAP[product.chakra] ?? product.chakra) : '',
    descriptionKey: product.description || (meta.descriptionKey ?? DEFAULT_META.descriptionKey),
    highlightsKeys: meta.highlightsKeys?.length ? meta.highlightsKeys : DEFAULT_META.highlightsKeys,
    includesCustom,
    specs,
    gallery,
    audio,
    sku: product.sku || `AUM-${product.id.toUpperCase()}`,
    videos,
    media
  };
}

@Injectable({ providedIn: 'root' })
export class ProductCatalogService {
  private readonly apiUrl = environment.apiUrl;
  private http = inject(HttpClient);
  
  // Cache for products
  private productsCache$ = new BehaviorSubject<Product[]>([]);
  private cacheLoaded = false;

  /**
   * Transform backend product to frontend Product format
   */
  private transformBackendProduct(bp: BackendProduct): Product {
    const bg = this.generateBackground(bp.type, bp.chakra);
    
    return {
      id: bp.id,
      title: bp.title,
      type: bp.type,
      // Keep the note absent when the backend has none — no artificial default.
      chakra: (bp.chakra || null) as ChakraKey | null,
      weight: bp.weight ? bp.weight * 1000 : 0, // Convert kg to grams
      diameter: bp.diameter ?? null,
      price: bp.price,
      originalPrice: bp.originalPrice ?? undefined,
      bg: bp.primaryImage ? `url('${bp.primaryImage}')` : bg,
      stockQuantity: bp.stockQuantity,
      featured: bp.featured,
      description: bp.description,
      sku: bp.sku,
      images: bp.images,
      audio: bp.audio,
      videos: bp.videos,
      metadata: bp.metadata ?? undefined,
    };
  }

  /**
   * Generate background gradient based on product type and chakra
   */
  private generateBackground(type: string, chakra: string | null): string {
    const chakraColors: Record<string, string> = {
      root: 'linear-gradient(135deg,#deb887,#a0522d)',
      sacral: 'linear-gradient(135deg,#f5deb3,#cd853f)',
      solar: 'linear-gradient(135deg,#ffe4b5,#daa520)',
      heart: 'linear-gradient(135deg,#ffe4e1,#ff69b4)',
      throat: 'linear-gradient(135deg,#e0ffff,#00ced1)',
      third: 'linear-gradient(135deg,#e6e6fa,#9370db)',
      crown: 'linear-gradient(135deg,#f0f8ff,#4682b4)',
    };

    const typeColors: Record<string, string> = {
      full_moon: 'linear-gradient(135deg,#c4dac8,#6b8f71)',
      engraved: 'linear-gradient(135deg,#e6d3b1,#cbae82)',
      plain: 'linear-gradient(135deg,#f5f5dc,#d2b48c)',
    };

    if (chakra && chakraColors[chakra]) {
      return chakraColors[chakra];
    }
    if (type && typeColors[type]) {
      return typeColors[type];
    }
    return 'linear-gradient(135deg,#e6d3b1,#cbae82)';
  }

  /**
   * Load all products from backend and cache them
   */
  private loadProducts(): Observable<Product[]> {
    return this.http.get<PaginatedResponse>(`${this.apiUrl}/products`, {
      params: { limit: '100' }
    }).pipe(
      map(response => response.data.map(bp => this.transformBackendProduct(bp))),
      tap(products => {
        this.productsCache$.next(products);
        this.cacheLoaded = true;
      }),
      catchError(error => {
        console.error('Error loading products from backend:', error);
        return of([]);
      })
    );
  }

  /**
   * Get all products (loads from backend on first call)
   */
  list(): Product[] {
    // If cache is empty, trigger a load
    if (!this.cacheLoaded) {
      this.loadProducts().subscribe();
    }
    return this.productsCache$.value;
  }

  /**
   * Get all products as Observable
   */
  list$(): Observable<Product[]> {
    if (!this.cacheLoaded) {
      return this.loadProducts();
    }
    return this.productsCache$.asObservable();
  }

  /**
   * Get products with filters from backend
   */
  getProducts(filters?: {
    category?: string;
    type?: string;
    chakra?: string;
    search?: string;
    minPrice?: number;
    maxPrice?: number;
    minWeight?: number;
    maxWeight?: number;
    featured?: boolean;
    hasDiscount?: boolean;
    page?: number;
    limit?: number;
    sort?: string;
    order?: 'asc' | 'desc';
  }): Observable<{ products: Product[]; total: number; totalPages: number }> {
    const params: any = {};
    
    if (filters) {
      if (filters.category) params.category = filters.category;
      if (filters.type) params.type = filters.type;
      if (filters.chakra) params.chakra = filters.chakra;
      if (filters.search) params.search = filters.search;
      if (filters.minPrice !== undefined) params.minPrice = filters.minPrice.toString();
      if (filters.maxPrice !== undefined) params.maxPrice = filters.maxPrice.toString();
      if (filters.minWeight !== undefined) params.minWeight = filters.minWeight.toString();
      if (filters.maxWeight !== undefined) params.maxWeight = filters.maxWeight.toString();
      if (filters.featured !== undefined) params.featured = filters.featured.toString();
      if (filters.hasDiscount !== undefined) params.hasDiscount = filters.hasDiscount.toString();
      if (filters.page) params.page = filters.page.toString();
      if (filters.limit) params.limit = filters.limit.toString();
      if (filters.sort) params.sort = filters.sort;
      if (filters.order) params.order = filters.order;
    }

    return this.http.get<PaginatedResponse>(`${this.apiUrl}/products`, { params }).pipe(
      map(response => ({
        products: response.data.map(bp => this.transformBackendProduct(bp)),
        total: response.pagination.total,
        totalPages: response.pagination.totalPages
      })),
      catchError(error => {
        console.error('Error fetching products:', error);
        return of({ products: [], total: 0, totalPages: 0 });
      })
    );
  }

  /**
   * Get featured products
   */
  listFeatured(): Observable<Product[]> {
    return this.http.get<BackendProduct[]>(`${this.apiUrl}/products/featured`).pipe(
      map(products => products.map(bp => this.transformBackendProduct(bp))),
      catchError(error => {
        console.error('Error fetching featured products:', error);
        return of([]);
      })
    );
  }

  /**
   * Get products by IDs
   */
  listByIds(ids: string[]): Observable<Product[]> {
    if (ids.length === 0) return of([]);
    
    return this.http.post<BackendProduct[]>(`${this.apiUrl}/products/bulk`, { productIds: ids }).pipe(
      map(products => products.map(bp => this.transformBackendProduct(bp))),
      catchError(error => {
        console.error('Error fetching products by IDs:', error);
        return of([]);
      })
    );
  }

  /**
   * Find a product by ID
   */
  findById(id: string): Observable<Product | null> {
    return this.http.get<BackendProduct>(`${this.apiUrl}/products/${id}`).pipe(
      map(bp => this.transformBackendProduct(bp)),
      catchError(error => {
        console.error('Error fetching product:', error);
        return of(null);
      })
    );
  }

  /**
   * Get product meta information by type
   */
  getMeta(type: string): ProductMeta | undefined {
    return PRODUCT_META_BY_TYPE[type];
  }

  /**
   * Get filter ranges (min/max price and weight)
   */
  getFilterRanges(): Observable<FilterRanges> {
    return this.http.get<FilterRanges>(`${this.apiUrl}/products/filter-ranges`).pipe(
      catchError(error => {
        console.error('Error fetching filter ranges:', error);
        return of({ price: { min: 0, max: 10000 }, weight: { min: 0, max: 100 } });
      })
    );
  }

  /**
   * Search products
   */
  search(query: string, page: number = 1, limit: number = 20): Observable<{ products: Product[]; total: number }> {
    return this.http.get<PaginatedResponse>(`${this.apiUrl}/products/search`, {
      params: { q: query, page: page.toString(), limit: limit.toString() }
    }).pipe(
      map(response => ({
        products: response.data.map(bp => this.transformBackendProduct(bp)),
        total: response.pagination.total
      })),
      catchError(error => {
        console.error('Error searching products:', error);
        return of({ products: [], total: 0 });
      })
    );
  }

  /**
   * Refresh the products cache
   */
  refreshCache(): Observable<Product[]> {
    this.cacheLoaded = false;
    return this.loadProducts();
  }
}
