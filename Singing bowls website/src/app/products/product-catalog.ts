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

// ─── Bowl spec-sheet label maps ──────────────────────────────────────────────
// The PDP/list spec bullets (Gamme / Note+Chakra / Fréquence / Poids / Diamètre) are
// derived from the product's consistently-formatted NAME (see `parseBowlName`) plus its
// `product.type` (the finish). These small, fixed enumerations map the parsed codes to
// display text per language directly (mirroring the bowls' bilingual naming) rather than
// via the i18n JSON pipe — only the row LABELS (`PRODUCTS.SPECS.*`) are real i18n keys.

type Lang2 = 'en' | 'fr';

/** Musical note code (solfège key) → display label, per language. */
const NOTE_LABEL: Record<Lang2, Record<string, string>> = {
  fr: { DO: 'Do', RE: 'Ré', MI: 'Mi', FA: 'Fa', SOL: 'Sol', LA: 'La', SI: 'Si' },
  en: { DO: 'C', RE: 'D', MI: 'E', FA: 'F', SOL: 'G', LA: 'A', SI: 'B' }
};

/** English note letter → solfège key, so a name may carry either "Note C" or "Note Do". */
const EN_NOTE_TO_KEY: Record<string, string> = {
  C: 'DO', D: 'RE', E: 'MI', F: 'FA', G: 'SOL', A: 'LA', B: 'SI'
};

/** Fixed 7-note ↔ 7-chakra correspondence: solfège key → chakra. */
const NOTE_TO_CHAKRA: Record<string, ChakraKey> = {
  DO: 'root', RE: 'sacral', MI: 'solar', FA: 'heart', SOL: 'throat', LA: 'third', SI: 'crown'
};

/** Bowl finish (`product.type` sub-category slug) → "Gamme" display label, per language. */
const GAMME_LABEL_BY_TYPE: Record<Lang2, Record<string, string>> = {
  fr: { engraved: 'Gravé', plain: 'Naturel', full_moon: 'Full Moon', lingam: 'Lingam', therapeutic: 'Thérapeutique' },
  en: { engraved: 'Engraved', plain: 'Plain', full_moon: 'Full Moon', lingam: 'Lingam', therapeutic: 'Therapeutic' }
};

/** Fixed accessory line shown for every bowl (client: each bowl ships with a striker + cushion). */
const INCLUDED_ACCESSORY: Record<Lang2, string> = {
  fr: 'Fourni avec un bâton simple et un coussin support',
  en: 'Includes a simple striker and a support cushion'
};

/**
 * Chakra key → chakra NAME only (no note prefix), per language. The `CHAKRAS.*` i18n
 * strings deliberately include the note (e.g. "D – Sacral"), but the Note/Chakra spec
 * line already shows the note before the slash, so here we want just the name to render
 * "D / Sacral". Resolved by `lang` like the other spec maps — the spec `value` is plain
 * text (no translate pipe), so a raw i18n key like "CHAKRAS.SACRAL" would show verbatim.
 */
const CHAKRA_NAME_LABEL: Record<Lang2, Record<ChakraKey, string>> = {
  en: {
    root: 'Root',
    sacral: 'Sacral',
    solar: 'Solar plexus',
    heart: 'Heart',
    throat: 'Throat',
    third: 'Third eye',
    crown: 'Crown'
  },
  fr: {
    root: 'Racine',
    sacral: 'Sacré',
    solar: 'Plexus solaire',
    heart: 'Cœur',
    throat: 'Gorge',
    third: 'Troisième œil',
    crown: 'Couronne'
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
  gallery: string[];
  audio?: string;
  videos?: string[];
}

export interface ProductPresentation {
  typeLabel: string;
  /** i18n key for the note/chakra label, or '' when the product has no note. */
  chakraLabel: string;
  descriptionKey: string;
  /**
   * "What's included" lines (plain text, already resolved for the active language).
   * Sourced ONLY from admin-entered `product.metadata.includes`; empty when the admin
   * has set nothing, in which case the section is not rendered (no per-type defaults).
   */
  includesCustom: string[];
  /**
   * Structured spec sheet lines (gamme/motif, note+chakra, frequency), shown as a bullet
   * list under the product title on the PDP. Built from `product.chakra` and the raw
   * seeded `metadata` fields (`gamme`, `typeGrave`, `note`, `frequency`); empty for
   * products with none of this data (e.g. jewellery, wellness items). Weight and
   * diameter are intentionally NOT included — see `buildSpecLines`.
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
  /**
   * i18n key for the label, e.g. `PRODUCTS.SPECS.FREQUENCY`. Optional: a label-less line
   * (e.g. "Fourni avec un bâton simple et un coussin support") renders its `value` alone.
   */
  labelKey?: string;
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

// Per-type presentation defaults for description + media.
// NOTE: "What's included" is intentionally NOT defined here — that list is
// admin-managed per product via `product.metadata.includes` (see buildProductPresentation).
// NOTE: there used to be a per-type `highlightsKeys` list (canned marketing bullets,
// e.g. "Supports mantra meditation" / "Natural Bodhi seed beads" / "Hand-strung with
// intention" for malas) rendered under the description on EVERY product of that type,
// with no admin control. Removed per request — the admin now writes any such detail
// directly into the product's own description instead.
export const PRODUCT_META_BY_TYPE: Record<string, ProductMeta> = {
  engraved: {
    descriptionKey: 'PRODUCTS.DESCRIPTIONS.ENGRAVED',
    gallery: []
  },
  full_moon: {
    descriptionKey: 'PRODUCTS.DESCRIPTIONS.FULL_MOON',
    gallery: []
  },
  plain: {
    descriptionKey: 'PRODUCTS.DESCRIPTIONS.PLAIN',
    gallery: []
  },
  lingam: {
    descriptionKey: 'PRODUCTS.DESCRIPTIONS.LINGAM',
    gallery: []
  },
  therapeutic: {
    descriptionKey: 'PRODUCTS.DESCRIPTIONS.THERAPEUTIC',
    gallery: []
  },
  bowls_other: {
    descriptionKey: 'PRODUCTS.DESCRIPTIONS.BOWLS_OTHER',
    gallery: []
  },
  accessories: {
    descriptionKey: 'PRODUCTS.DESCRIPTIONS.ACCESSORIES',
    gallery: []
  },
  large_volume: {
    descriptionKey: 'PRODUCTS.DESCRIPTIONS.LARGE_VOLUME',
    gallery: []
  },
  malas: {
    descriptionKey: 'PRODUCTS.DESCRIPTIONS.MALA',
    gallery: []
  },
  bracelets: {
    descriptionKey: 'PRODUCTS.DESCRIPTIONS.BRACELET',
    gallery: []
  },
  statues: {
    descriptionKey: 'PRODUCTS.DESCRIPTIONS.STATUES',
    gallery: []
  },
  sacred_other: {
    descriptionKey: 'PRODUCTS.DESCRIPTIONS.SACRED_OTHER',
    gallery: []
  },
  neti_pot: {
    descriptionKey: 'PRODUCTS.DESCRIPTIONS.NETI_POT',
    gallery: []
  },
  tongue_scraper: {
    descriptionKey: 'PRODUCTS.DESCRIPTIONS.TONGUE_SCRAPER',
    gallery: []
  },
  incense: {
    descriptionKey: 'PRODUCTS.DESCRIPTIONS.INCENSE',
    gallery: []
  },
  ayurvedic_oils: {
    descriptionKey: 'PRODUCTS.DESCRIPTIONS.AYURVEDIC_OILS',
    gallery: []
  },
  wellness_other: {
    descriptionKey: 'PRODUCTS.DESCRIPTIONS.WELLNESS_OTHER',
    gallery: []
  },
  gongs: {
    descriptionKey: 'PRODUCTS.DESCRIPTIONS.GONGS',
    gallery: []
  },
  diapasons: {
    descriptionKey: 'PRODUCTS.DESCRIPTIONS.TUNING_FORK',
    gallery: []
  },
  instruments_other: {
    descriptionKey: 'PRODUCTS.DESCRIPTIONS.OTHER',
    gallery: []
  }
};

const DEFAULT_META: ProductMeta = {
  descriptionKey: 'PRODUCTS.DESCRIPTIONS.DEFAULT',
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

export interface RestockRequestResult {
  success: boolean;
  /** The product already has stock — nothing was recorded. */
  alreadyInStock?: boolean;
  /** Same product + email asked again within the cooldown window (no new email sent). */
  alreadyRequested?: boolean;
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

interface ParsedBowlName {
  /** Solfège note key (DO/RE/MI/FA/SOL/LA/SI), or null when the name has no "Note X". */
  noteKey: string | null;
  frequency: number | null;                          // Hz
  weightGrams: number | null;                         // g
  diameter: { value: number; unit: 'mm' | 'cm' } | null;
}

/**
 * Extract the bowl "pointers" from its consistently-formatted name/title, e.g.
 *   "Bol Chantant Gravé Ganesha Note Do 265 Hz 931 gm 172 mm"
 *   → { noteKey: 'DO', frequency: 265, weightGrams: 931, diameter: { 172, 'mm' } }
 * Works on both the French ("… Note Do 265 Hz 931 gm 172 mm") and English
 * ("… – Note C – 265 Hz – 931 g – 172 mm") titles — the numeric/note tokens are the same
 * in both, and it tolerates space- or dash-separated names. Any absent token comes back
 * null (so a partial/non-conforming name simply yields fewer spec lines).
 */
export function parseBowlName(name: string): ParsedBowlName {
  const text = name ?? '';
  const toNum = (s: string) => parseFloat(s.replace(',', '.'));

  const freqM = text.match(/(\d+(?:[.,]\d+)?)\s*Hz\b/i);
  // Weight token: "<n> g" / "<n> gm" / "<n> gr"; a trailing letter would mean another word.
  const weightM = text.match(/(\d+(?:[.,]\d+)?)\s*g(?:m|r|rammes?)?(?![a-zà-ÿ])/i);
  const diamM = text.match(/(\d+(?:[.,]\d+)?)\s*(mm|cm)(?![a-zà-ÿ])/i);
  const noteM = text.match(/\bnote\s+([a-zà-ÿ]+)/i);

  let noteKey: string | null = null;
  if (noteM) {
    const tok = noteM[1].normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
    if (tok === 'UT') noteKey = 'DO';
    else if (NOTE_TO_CHAKRA[tok]) noteKey = tok;         // already a solfège key
    else if (EN_NOTE_TO_KEY[tok]) noteKey = EN_NOTE_TO_KEY[tok];
  }

  return {
    noteKey,
    frequency: freqM ? toNum(freqM[1]) : null,
    weightGrams: weightM ? toNum(weightM[1]) : null,
    diameter: diamM ? { value: toNum(diamM[1]), unit: diamM[2].toLowerCase() as 'mm' | 'cm' } : null
  };
}

/**
 * Build the structured spec-sheet bullets under the product title on the PDP and the
 * list hero: Gamme / Note+Chakra / Fréquence / Poids / Diamètre (see the reference).
 * These are a Tibetan-bowl concept, so the section is empty (hidden) for every other
 * category. The finish (Gamme) comes from `product.type`; the rest are parsed from the
 * bowl's consistently-formatted NAME (`parseBowlName`), falling back to the stored
 * `metadata.frequency` / `product.weight` / `product.diameter` only when the name omits
 * them. Chakra is the parsed note's fixed correspondence (fallback `product.chakra`).
 */
export function buildSpecLines(product: Product, lang: string = 'en'): SpecLine[] {
  if (TYPE_TO_CATEGORY[product.type] !== 'bowls') {
    return [];
  }

  const l2 = toLang2(lang);
  const parsed = parseBowlName(product.title);
  const lines: SpecLine[] = [];

  // Gamme — the bowl's finish (its sub-category slug), linking to more of that range via
  // the same `/products?type=<slug>` pattern as the sub-category tiles and breadcrumbs.
  const gammeLabel = GAMME_LABEL_BY_TYPE[l2][product.type];
  if (gammeLabel) {
    lines.push({
      labelKey: 'PRODUCTS.SPECS.GAMME',
      value: gammeLabel,
      link: ['/products'],
      queryParams: { type: product.type }
    });
  }

  // Note / Chakra — note parsed from the name; chakra is the note's fixed correspondence
  // (fallback to a stored `product.chakra`). Chakra NAME only ("Sacral"), since the note
  // already precedes the slash → "D / Sacral". Links to the chakra-filtered catalogue.
  const noteKey = parsed.noteKey;
  const chakraKey: ChakraKey | null = noteKey ? (NOTE_TO_CHAKRA[noteKey] ?? null) : product.chakra;
  const noteLabel = noteKey ? (NOTE_LABEL[l2][noteKey] ?? '') : '';
  const chakraLabel = chakraKey ? (CHAKRA_NAME_LABEL[l2][chakraKey] ?? '') : '';
  if (noteLabel || chakraLabel) {
    lines.push({
      labelKey: 'PRODUCTS.SPECS.NOTE_CHAKRA',
      value: [noteLabel, chakraLabel].filter(Boolean).join(' / '),
      ...(chakraKey ? { link: ['/products'], queryParams: { chakra: chakraKey } } : {})
    });
  }

  // Fréquence
  const frequency = parsed.frequency ?? (Number(product.metadata?.['frequency']) || null);
  if (frequency && frequency > 0) {
    lines.push({ labelKey: 'PRODUCTS.SPECS.FREQUENCY', value: `${Math.round(frequency)} Hz` });
  }

  // Poids (weight, grams)
  const weightGrams = parsed.weightGrams ?? (product.weight > 0 ? product.weight : null);
  if (weightGrams && weightGrams > 0) {
    lines.push({ labelKey: 'PRODUCTS.SPECS.WEIGHT', value: `${Math.round(weightGrams)} g` });
  }

  // Diamètre — keep the unit as written in the name ("172 mm"); the stored fallback is cm.
  const diameter = parsed.diameter ?? (product.diameter ? { value: product.diameter, unit: 'cm' as const } : null);
  if (diameter && diameter.value > 0) {
    lines.push({ labelKey: 'PRODUCTS.SPECS.DIAMETER', value: `${Math.round(diameter.value)} ${diameter.unit}` });
  }

  // Included accessory — every bowl ships with a simple striker + support cushion (client).
  // Label-less line (a full statement, not a label:value pair — see `SpecLine.labelKey`).
  lines.push({ value: INCLUDED_ACCESSORY[l2] });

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

  /**
   * Ask to be notified when an out-of-stock product is back in stock.
   * `email` is only needed for guests — a signed-in requester's account email
   * is resolved server-side, so omit it when the caller is authenticated.
   * The backend applies a per-(product, email) cooldown (spam guardrail): a
   * repeat request for the SAME product within the window comes back with
   * `alreadyRequested: true` instead of sending another email, but requesting
   * a DIFFERENT product is always a fresh request.
   */
  requestRestock(productId: string, email?: string): Observable<RestockRequestResult> {
    return this.http
      .post<RestockRequestResult>(`${this.apiUrl}/restock/request`, { productId, email })
      .pipe(
        catchError(error => {
          console.error('Error requesting restock notification:', error);
          return of({ success: false });
        })
      );
  }
}
