import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { DataSource } from 'typeorm';
import * as xlsx from 'xlsx';
import * as path from 'path';
import * as fs from 'fs';
import { TYPE_TO_CATEGORY as CANONICAL_TYPE_TO_CATEGORY } from '../products/taxonomy.constants';

// ─── MAPPINGS ───────────────────────────────────────────────────────────────

const NOTE_TO_CHAKRA: Record<string, string> = {
  'DO': 'root',
  'RE': 'sacral',
  'MI': 'solar',
  'FA': 'heart',
  'SOL': 'throat',
  'LA': 'third',
  'SI': 'crown',
};

const NOTE_FR_LABEL: Record<string, string> = {
  'DO': 'Do',
  'RE': 'Ré',
  'MI': 'Mi',
  'FA': 'Fa',
  'SOL': 'Sol',
  'LA': 'La',
  'SI': 'Si',
};

const CHAKRA_FR_LABEL: Record<string, string> = {
  'root': 'Racine',
  'sacral': 'Sacré',
  'solar': 'Plexus Solaire',
  'heart': 'Cœur',
  'throat': 'Gorge',
  'third': 'Troisième Œil',
  'crown': 'Couronne',
};

const CHAKRA_SANSKRIT: Record<string, string> = {
  'root': 'Muladhara',
  'sacral': 'Swadhisthana',
  'solar': 'Manipura',
  'heart': 'Anahata',
  'throat': 'Vishuddha',
  'third': 'Ajna',
  'crown': 'Sahasrara',
};

// ─── ENGLISH (and shared) i18n LABELS ────────────────────────────────────────
// English music-note letters matching the i18n CHAKRAS labels (e.g. "E – Solar plexus")
const NOTE_EN_LABEL: Record<string, string> = {
  'DO': 'C',
  'RE': 'D',
  'MI': 'E',
  'FA': 'F',
  'SOL': 'G',
  'LA': 'A',
  'SI': 'B',
};

const CHAKRA_EN_LABEL: Record<string, string> = {
  'root': 'Root',
  'sacral': 'Sacral',
  'solar': 'Solar Plexus',
  'heart': 'Heart',
  'throat': 'Throat',
  'third': 'Third Eye',
  'crown': 'Crown',
};

const CHAKRA_NUMBER: Record<string, number> = {
  'root': 1,
  'sacral': 2,
  'solar': 3,
  'heart': 4,
  'throat': 5,
  'third': 6,
  'crown': 7,
};

const EN_ORDINAL: Record<number, string> = {
  1: '1st',
  2: '2nd',
  3: '3rd',
  4: '4th',
  5: '5th',
  6: '6th',
  7: '7th',
};

// English labels for the bowl "gamme" (range/type)
const GAMME_EN_LABEL: Record<string, string> = {
  'full_moon': 'Full Moon',
  'engraved': 'Engraved',
  'plain': 'Plain',
};

// English translation of the engraving motif (typeGrave)
const TYPE_GRAVE_EN: Record<string, string> = {
  'Fleur de vie': 'Flower of Life',
  'fleur de vie': 'Flower of Life',
  'Ganesha': 'Ganesha',
  'Chakra': 'Chakra',
  'Aum': 'Aum',
  'Double Dorjee': 'Double Dorje',
  'Buddha': 'Buddha',
  'Déesse': 'Goddess',
  'Shiva': 'Shiva',
  'Kali': 'Kali',
};

const GAMME_TO_TYPE: Record<string, string> = {
  'Full Moon': 'full_moon',
  'full moon': 'full_moon',
  'gravé': 'engraved',
  'grave': 'engraved',
  'Grave': 'engraved',
  'Gravé': 'engraved',
  'naturel': 'plain',
  'Naturel': 'plain',
};

// SKU prefix → gamme for folder-only products
const SKU_PREFIX_TO_GAMME: Record<string, string> = {
  'FM': 'Full Moon',
  'GA': 'gravé',   // Ganesha
  'GR': 'gravé',
  'FL': 'gravé',   // Fleur de vie
  'CH': 'gravé',   // Chakra
  'AU': 'gravé',   // Aum
  'EN': 'gravé',   // Double Dorjee
  'BU': 'gravé',   // Buddha
  'DE': 'gravé',   // Déesse
  'SH': 'gravé',   // Shiva/Shankar
  'PL': 'naturel',
};

// SKU prefix → typeGrave for engraved bowls
const SKU_PREFIX_TO_ENGRAVE: Record<string, string> = {
  'GA': 'Ganesha',
  'FL': 'Fleur de vie',
  'CH': 'Chakra',
  'AU': 'Aum',
  'EN': 'Double Dorjee',
  'BU': 'Buddha',
  'DE': 'Déesse',
  'SH': 'Shiva',
  'GR': '',
};

// Sub-category → category. Sourced from the canonical taxonomy so a renamed slug only
// has to change in one place (src/products/taxonomy.constants.ts).
const TYPE_TO_CATEGORY: Record<string, string> = CANONICAL_TYPE_TO_CATEGORY;

// ─── INTERFACES ─────────────────────────────────────────────────────────────

interface ProductEntry {
  sNo: string;
  gamme: string;
  typeGrave: string;
  note: string;
  frequency: number;
  weight: number;       // grams
  diameter: number;     // cm (converted from mm in Excel)
  diameterRange: string;
  price: number;        // EUR
  ratio: number;
  photoUpdated: string;
  title: string;
  description: string;
  accessories: string;
  isAccessory: boolean;
}

// ─── HELPERS ────────────────────────────────────────────────────────────────

function parseExcelRow(row: any[]): ProductEntry | null {
  if (!row[0]) return null;
  const sNo = row[0]?.toString().trim() || '';
  const note = row[3]?.toString().trim().toUpperCase() || '';
  const gamme = row[1]?.toString().trim() || '';
  const isBowl = sNo.toLowerCase().startsWith('bol ');
  const isAccessory = !isBowl;

  return {
    sNo,
    gamme,
    typeGrave: row[2]?.toString().trim() || '',
    note,
    frequency: parseFloat(row[4]) || 0,
    weight: parseFloat(row[5]) || 0,
    diameter: (parseFloat(row[6]) || 0) / 10, // Excel stores mm, convert to cm
    diameterRange: row[7]?.toString().trim() || '',
    price: parseFloat(row[8]) || 0,
    ratio: parseFloat(row[9]) || 0,
    photoUpdated: row[10]?.toString().trim() || '',
    title: row[11]?.toString().trim() || '',
    description: row[12]?.toString().trim() || '',
    accessories: row[13]?.toString().trim() || '',
    isAccessory,
  };
}

function estimateDiameter(weight: number): number | null {
  if (!weight) return null;
  if (weight < 500) return 14;
  if (weight < 800) return 16;
  if (weight < 1200) return 18;
  if (weight < 1500) return 20;
  if (weight < 2000) return 22;
  if (weight < 2500) return 26;
  if (weight < 3500) return 28;
  return 32;
}

function generateSlug(title: string, sNo: string): string {
  const source = title || sNo;
  return source
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

function cleanDescription(desc: string): string {
  if (!desc) return '';
  return desc
    .replace(/^["']+|["']+$/g, '')
    .replace(/["]{2,}/g, '"')
    .replace(/\r\n/g, '\n')
    .trim();
}

function generateTitle(p: ProductEntry): string {
  if (p.title) return p.title;
  if (p.isAccessory) return p.sNo;

  const typeSlug = GAMME_TO_TYPE[p.gamme] || 'plain';
  let gammeLabel = '';
  if (typeSlug === 'full_moon') gammeLabel = 'Full Moon';
  else if (typeSlug === 'engraved') gammeLabel = 'Gravé' + (p.typeGrave ? ' ' + p.typeGrave : '');
  else gammeLabel = 'Naturel';

  const noteLabel = NOTE_FR_LABEL[p.note] || p.note;
  const chakra = NOTE_TO_CHAKRA[p.note];
  const chakraLabel = chakra ? CHAKRA_FR_LABEL[chakra] || '' : '';

  let title = `Bol Chantant ${gammeLabel} Note ${noteLabel}`;
  if (chakraLabel) title += ` Chakra ${chakraLabel}`;
  title += ` ${Math.round(p.weight)} gm`;
  if (p.diameter) title += ` ${Math.round(p.diameter)} cm`;

  return title;
}

function generateDescription(p: ProductEntry): string {
  if (p.description) return cleanDescription(p.description);
  if (p.isAccessory) {
    return p.title || p.sNo;
  }

  const typeSlug = GAMME_TO_TYPE[p.gamme] || 'plain';
  let gammeLabel = '';
  if (typeSlug === 'full_moon') gammeLabel = 'Full Moon';
  else if (typeSlug === 'engraved') gammeLabel = 'Gravé';
  else gammeLabel = 'Naturel';

  const noteLabel = NOTE_FR_LABEL[p.note] || p.note;
  const chakra = NOTE_TO_CHAKRA[p.note];
  const chakraLabel = chakra ? CHAKRA_FR_LABEL[chakra] || '' : '';
  const chakraSanskrit = chakra ? CHAKRA_SANSKRIT[chakra] || '' : '';
  const chakraNum = chakra
    ? { root: 1, sacral: 2, solar: 3, heart: 4, throat: 5, third: 6, crown: 7 }[chakra]
    : '';

  const cushionSize = p.diameter && p.diameter >= 26 ? '21' : p.diameter && p.diameter >= 20 ? '19' : '15';
  const needsMailloche = (p.diameter || 0) >= 20;

  let typeDesc = '';
  if (typeSlug === 'full_moon') {
    typeDesc = 'Full Moon: Les bols full moon sont fabriqués le jour de pleine lune et leurs vibrations sont particulièrement puissantes.';
  } else if (typeSlug === 'engraved' && p.typeGrave) {
    typeDesc = `Gravé: ${p.typeGrave}`;
  }

  const lines = [
    `Accessoire fourni : un bâton simple en cuir`,
    `Accessoire recommandé : un coussin ${cushionSize} cm${needsMailloche ? ' et une mailloche' : ''}`,
    `⚠ Coussin non fourni ! ⚠`,
    `Bol Chantant ${gammeLabel}`,
    p.typeGrave ? `Gravé: ${p.typeGrave}` : '',
    `Note ${noteLabel}`,
    chakraLabel ? `Chakra ${chakraLabel}` : '',
    `${Math.round(p.weight)} gm`,
    p.diameter ? `${Math.round(p.diameter)} cm` : '',
    '',
    `Tous nos bols chantants tibétains bénéficient de la garantie échange illimité dans le temps. N'hésitez pas à consulter notre guide conçu dans le but de vous aider à choisir votre bol tibétain.`,
    '',
    `Déscription:`,
    typeDesc,
    chakraNum ? `Note ${noteLabel} correspond au chakra ${chakraNum} qui se nomme Chakra ${chakraLabel}, ${chakraSanskrit}.` : '',
    '',
    `Nos bols sont martelés et entièrement faits à la main par notre partenaire en Inde et au Népal avec une fabrication entièrement artisanale, et nous les certifions 7 métaux (cuivre, zinc, or/argent/fer/étain/platine).`,
    `Les bâtons de frottement sont fabriqués artisanalement et peuvent comporter des aspérités, ce qui fait leur authenticité et leur charme.`,
    `Actuellement, il existe 4 grandes régions de production des bols chantants : le Népal / le Bengale / l'Orissa / L'Assam.`,
    '',
    `Les accessoires : des coussins, gros bâton cuir, mailloche de frappe et bien plus à la rubrique "Accessoire".`,
    '',
    `Pour obtenir le son de basse d'un bol, il est nécessaire d'utiliser un bâton en cuir. Pour les bols de plus de 20cm, il est fortement conseillé de prendre un gros bâton en cuir de manière à utiliser au maximum le potentiel du bol pour les vibrations les plus graves.`,
    '',
    `Il est conseillé de mettre un casque audio pour une meilleure écoute du son.`,
    '',
    `Le son varie légèrement entre l'enregistrement et le vrai son du bol (n'hésitez pas à nous appeler si vous souhaitez ré-écouter le son par téléphone).`,
  ];

  return lines.filter((l) => l !== undefined).join('\n');
}

// ─── LOCALIZED CONTENT (per-language title / description) ────────────────────

export interface LocalizedContent {
  title: string;
  description: string;
  shortDescription: string;
}

type Lang = 'fr' | 'en' | 'de';

function buildShortDescription(description: string): string {
  const clean = cleanDescription(description);
  return clean.substring(0, 200) + (clean.length > 200 ? '...' : '');
}

/**
 * Generate an English title for a bowl from its structured fields.
 * Mirrors the French title structure, e.g.
 *   "Engraved Singing Bowl – Note E – 154 Hz – 1806 g – 239 mm"
 */
function generateBowlTitleEn(p: ProductEntry): string {
  const typeSlug = GAMME_TO_TYPE[p.gamme] || 'plain';
  const gammeLabel = GAMME_EN_LABEL[typeSlug] || 'Plain';
  const motif =
    typeSlug === 'engraved' && p.typeGrave
      ? ` (${TYPE_GRAVE_EN[p.typeGrave] || p.typeGrave})`
      : '';
  const noteLabel = NOTE_EN_LABEL[p.note] || p.note;

  const parts = [`${gammeLabel} Singing Bowl${motif}`];
  if (noteLabel) parts.push(`Note ${noteLabel}`);
  if (p.frequency) parts.push(`${p.frequency} Hz`);
  if (p.weight) parts.push(`${Math.round(p.weight)} g`);
  if (p.diameter) parts.push(`${Math.round(p.diameter)} cm`);

  return parts.join(' – ');
}

/**
 * Generate an English description for a bowl. This is a faithful translation
 * of the French boilerplate shown to French users, rebuilt from structured
 * fields so the two languages stay in sync.
 */
function generateBowlDescriptionEn(p: ProductEntry): string {
  const typeSlug = GAMME_TO_TYPE[p.gamme] || 'plain';
  const gammeLabel = GAMME_EN_LABEL[typeSlug] || 'Plain';
  const motif =
    typeSlug === 'engraved' && p.typeGrave
      ? ` ${TYPE_GRAVE_EN[p.typeGrave] || p.typeGrave}`
      : '';
  const noteLabel = NOTE_EN_LABEL[p.note] || p.note;
  const chakra = NOTE_TO_CHAKRA[p.note];
  const chakraLabel = chakra ? CHAKRA_EN_LABEL[chakra] || '' : '';
  const chakraNum = chakra ? CHAKRA_NUMBER[chakra] : 0;
  const chakraOrdinal = chakraNum ? EN_ORDINAL[chakraNum] : '';

  const lines = [
    `Tibetan Singing Bowl ${gammeLabel}${motif}`,
    noteLabel ? `Note ${noteLabel}` : '',
    p.frequency ? `Frequency: ${p.frequency} Hz` : '',
    chakraLabel ? `Chakra ${chakraLabel}${chakraOrdinal ? ` (${chakraOrdinal})` : ''}` : '',
    p.weight ? `Weight ${Math.round(p.weight)} g` : '',
    p.diameter ? `Diameter ${Math.round(p.diameter)} cm` : '',
    '',
    `Included accessory: a simple leather striker and a ring cushion`,
    '',
    `All our Tibetan singing bowls come with our lifetime unlimited exchange guarantee. Feel free to consult our guide, designed to help you choose your Tibetan bowl.`,
    '',
    `Our bowls are hammered and entirely handmade by our partner in India and Nepal through a fully artisanal process, and we certify them as 7 metals (copper, zinc, gold/silver/iron/tin/platinum).`,
    `The friction strikers are handcrafted and may have small irregularities, which gives them their authenticity and charm.`,
    '',
    `Other accessories: cushions, large leather striker, striking mallet and much more in the "Accessories" section.`,
    '',
    `To obtain a bowl's deep bass sound, you need to use a leather striker. For bowls larger than 20 cm, we strongly recommend using a large leather striker to make the most of the bowl's potential for the deepest vibrations.`,
    '',
    `We recommend using headphones for a better listening experience.`,
    '',
    `The sound varies slightly between the recording and the bowl's real sound (feel free to call us if you would like to listen to the sound again by phone).`,
  ];

  return lines.join('\n');
}

/**
 * Build the per-language content for a bowl.
 * - French keeps the authentic copy from the Excel sheet (falling back to the
 *   generated French template when the sheet has no text).
 * - English is a clean translation generated from the structured fields.
 * - German falls back to English (the storefront language switcher only exposes
 *   fr/en today; de is reserved for future use).
 */
function buildBowlTranslations(p: ProductEntry): Record<Lang, LocalizedContent> {
  const frTitle = generateTitle(p);
  const frDescription = cleanDescription(generateDescription(p));
  const fr: LocalizedContent = {
    title: frTitle,
    description: frDescription,
    shortDescription: buildShortDescription(frDescription),
  };

  const enTitle = generateBowlTitleEn(p);
  const enDescription = generateBowlDescriptionEn(p);
  const en: LocalizedContent = {
    title: enTitle,
    description: enDescription,
    shortDescription: buildShortDescription(enDescription),
  };

  return { fr, en, de: en };
}

// English translations for accessories, keyed by normalized (lower-cased) SKU.
const ACCESSORY_EN: Record<string, { title: string; description: string }> = {
  'mailloche moyen': {
    title: 'Medium Mallet',
    description: 'Medium Nepalese mallet\nLength 23 cm\nDiameter 6 cm',
  },
  'mailloche grande': {
    title: 'Large Mallet',
    description: 'Large Nepalese mallet\nLength 28 cm\nDiameter 7 cm',
  },
  'baton simple': {
    title: 'Simple Leather Striker',
    description: 'A simple leather striker\nLength 18 cm\nDiameter 4.5 cm',
  },
  'baton moyen': {
    title: 'Medium Leather Striker',
    description: 'A medium leather striker\nLength 18 cm\nDiameter 6 cm',
  },
  'baton grande': {
    title: 'Large Leather Striker',
    description: 'A large leather striker\nLength 18 cm\nDiameter 2.5 cm',
  },
  'coussin anneau 15 cm': {
    title: 'Ring Cushion 15 cm',
    description:
      'Ring support cushion for Tibetan singing bowl\n15 cm\nLooking for a stand for your Tibetan bowl? This ring cushion offers ideal stability for your Tibetan singing bowl, clearly superior to a flat cushion.',
  },
  'coussin anneau 18 cm': {
    title: 'Ring Cushion 18 cm',
    description:
      'Ring support cushion for Tibetan singing bowl\n18 cm\nLooking for a stand for your Tibetan bowl? This ring cushion offers ideal stability for your Tibetan singing bowl, clearly superior to a flat cushion.',
  },
  'coussin anneau 20 cm': {
    title: 'Ring Cushion 20 cm',
    description:
      'Ring support cushion for Tibetan singing bowl\n20 cm\nLooking for a stand for your Tibetan bowl? This ring cushion offers ideal stability for your Tibetan singing bowl, clearly superior to a flat cushion.',
  },
  'coussin anneau 22 cm': {
    title: 'Ring Cushion 22 cm',
    description:
      'Ring support cushion for Tibetan singing bowl\n22 cm\nThis flat cushion is an ideal stand to enjoy all the vibrations of your Tibetan singing bowl. It restores the vibrations even better than the ring support cushion, prolonging the sound duration of your singing bowl.',
  },
};

/**
 * Build the per-language content for an accessory.
 * French uses the authentic Excel copy; English uses the curated map above
 * (falling back to the French text if an accessory is not yet translated).
 */
function buildAccessoryTranslations(acc: ProductEntry): Record<Lang, LocalizedContent> {
  const frTitle = acc.title || acc.sNo;
  const frDescription = cleanDescription(acc.description || frTitle);
  const fr: LocalizedContent = {
    title: frTitle,
    description: frDescription,
    shortDescription: buildShortDescription(frDescription),
  };

  const key = acc.sNo.toLowerCase().trim();
  const enEntry = ACCESSORY_EN[key];
  const enTitle = enEntry?.title || frTitle;
  const enDescription = enEntry ? enEntry.description : frDescription;
  const en: LocalizedContent = {
    title: enTitle,
    description: enDescription,
    shortDescription: buildShortDescription(enDescription),
  };

  return { fr, en, de: en };
}

/**
 * Parse a Bowls data folder name into product data.
 * Folder names like "bol fm123 mi 1730" or "Bol GA323 RE 3537"
 */
function parseFolderName(folderName: string): ProductEntry | null {
  const lower = folderName.toLowerCase().trim();
  if (!lower.startsWith('bol ')) return null;

  // Pattern: bol <code><number> <note> <weight> [diameter]
  // e.g. "bol fm123 mi 1730", "bol pl302 do 2407"
  const match = lower.match(/^bol\s+([a-z]{2})(\d+)\s+([a-z]+)\s+(\d+)/i);
  if (!match) return null;

  const prefix = match[1].toUpperCase();
  const codeNum = match[2];
  const note = match[3].toUpperCase();
  const weight = parseInt(match[4], 10);

  const gamme = SKU_PREFIX_TO_GAMME[prefix] || 'naturel';
  const typeGrave = SKU_PREFIX_TO_ENGRAVE[prefix] || '';

  // Estimate price based on type
  let pricePerGram = 0.14;
  const typeSlug = GAMME_TO_TYPE[gamme] || 'plain';
  if (typeSlug === 'full_moon') pricePerGram = 0.16;
  else if (typeSlug === 'plain') pricePerGram = 0.12;
  const estimatedPrice = Math.round(weight * pricePerGram / 10) * 10;

  const sNo = `Bol ${prefix}${codeNum} ${note.charAt(0) + note.slice(1).toLowerCase()} ${weight}`;

  return {
    sNo,
    gamme,
    typeGrave,
    note,
    frequency: 0,
    weight,
    diameter: estimateDiameter(weight) || 0,
    diameterRange: '',
    price: estimatedPrice,
    ratio: 0,
    photoUpdated: '',
    title: '',
    description: '',
    accessories: '',
    isAccessory: false,
  };
}

/**
 * Scan the Bowls data folder and return media file info per product folder.
 */
function scanMediaFolders(bowlsDataPath: string): Map<string, { folder: string; files: string[] }> {
  const mediaMap = new Map<string, { folder: string; files: string[] }>();
  if (!fs.existsSync(bowlsDataPath)) {
    console.warn(`⚠ Bowls data folder not found: ${bowlsDataPath}`);
    return mediaMap;
  }

  const folders = fs.readdirSync(bowlsDataPath, { withFileTypes: true })
    .filter((d) => d.isDirectory());

  for (const dir of folders) {
    const dirPath = path.join(bowlsDataPath, dir.name);
    const files = fs.readdirSync(dirPath)
      .filter((f) => {
        const ext = path.extname(f).toLowerCase();
        return ['.jpg', '.jpeg', '.png', '.webp', '.mp3', '.mp4', '.wav'].includes(ext);
      })
      .sort();

    // Normalize folder name to lower-case SKU prefix for matching
    const normalizedKey = dir.name.toLowerCase().trim();
    mediaMap.set(normalizedKey, { folder: dir.name, files });
  }

  return mediaMap;
}

/**
 * Match a product SKU to a media folder.
 *
 * Matching order:
 * 1. Direct (full) match
 * 2. First-4-tokens match (ignores trailing diameter in SKU)
 * 3. Code-prefix match (first two tokens, e.g. "bol fm025")
 * 4. Fuzzy fallback: same prefix letter-pair, same note & weight tokens
 *    (handles typos like ga223 vs ga323 where remaining tokens match)
 */
function findMediaFolder(
  sku: string,
  mediaMap: Map<string, { folder: string; files: string[] }>,
): { folder: string; files: string[] } | null {
  const normalizedSku = sku.toLowerCase().trim();

  // Direct match
  if (mediaMap.has(normalizedSku)) return mediaMap.get(normalizedSku)!;

  // Try matching by removing trailing diameter from SKU
  // e.g., "Bol FM025 Do 769 16" → "bol fm025 do 769"
  const parts = normalizedSku.split(/\s+/);
  if (parts.length >= 4) {
    const withoutLast = parts.slice(0, 4).join(' ');
    if (mediaMap.has(withoutLast)) return mediaMap.get(withoutLast)!;
  }

  // Search all keys for code-prefix match
  for (const [key, value] of mediaMap.entries()) {
    // Extract the code part: "bol fm123" → check if SKU starts similarly
    const keyParts = key.split(/\s+/);
    const skuParts = normalizedSku.split(/\s+/);
    if (keyParts.length >= 2 && skuParts.length >= 2 &&
        keyParts[0] === skuParts[0] && keyParts[1] === skuParts[1]) {
      return value;
    }
  }

  // Fuzzy fallback: same letter prefix (e.g. "ga") and matching note + weight
  // This handles folder typos like "ga223" vs "ga323" when the rest matches.
  if (parts.length >= 5) {
    const skuPrefix = parts[1]?.replace(/\d+/g, ''); // e.g. "ga323" → "ga"
    const skuNote = parts[2];   // e.g. "la"
    const skuWeight = parts[4]; // e.g. "3537"

    for (const [key, value] of mediaMap.entries()) {
      const keyParts = key.split(/\s+/);
      if (keyParts.length < 5) continue;
      const keyPrefix = keyParts[1]?.replace(/\d+/g, '');
      const keyNote = keyParts[2];
      const keyWeight = keyParts[4];

      if (keyParts[0] === parts[0] && keyPrefix === skuPrefix &&
          keyNote === skuNote && keyWeight === skuWeight) {
        console.log(`  ⚠ Fuzzy matched SKU "${sku}" → folder "${value.folder}" (code mismatch: ${parts[1]} vs ${keyParts[1]})`);
        return value;
      }
    }
  }

  return null;
}

function classifyMediaFile(filename: string): 'image' | 'audio' | 'video' {
  const ext = path.extname(filename).toLowerCase();
  if (['.mp3', '.wav', '.ogg', '.flac'].includes(ext)) return 'audio';
  if (['.mp4', '.webm', '.mov', '.avi'].includes(ext)) return 'video';
  return 'image';
}

// ─── MAIN SEED FUNCTION ─────────────────────────────────────────────────────

async function seedProducts() {
  console.log('🌱 Starting product seeding...');

  const app = await NestFactory.createApplicationContext(AppModule);
  const dataSource = app.get(DataSource);

  // ── Read Excel ────────────────────────────────────────────────────────
  const xlsxPath = path.join(__dirname, '../../data/Bowl list.xlsx');
  console.log(`📖 Reading Excel file from: ${xlsxPath}`);

  const workbook = xlsx.readFile(xlsxPath);
  const sheetName = workbook.SheetNames[0];
  const worksheet = workbook.Sheets[sheetName];
  const data: any[][] = xlsx.utils.sheet_to_json(worksheet, { header: 1 });
  console.log(`📊 Found ${data.length} rows in Excel`);

  // Parse ALL rows (bowls AND accessories)
  const excelProducts: ProductEntry[] = [];
  for (let i = 1; i < data.length; i++) {
    const row = parseExcelRow(data[i]);
    if (row && row.sNo && row.price > 0) {
      excelProducts.push(row);
    }
  }
  console.log(`✅ Found ${excelProducts.length} products in Excel (bowls + accessories)`);

  // ── Scan Bowls data media folders ─────────────────────────────────────
  const bowlsDataPath = path.join(__dirname, '../../../Singing bowls website/src/assets/Bowls data');
  console.log(`📂 Scanning media folders from: ${bowlsDataPath}`);
  const mediaMap = scanMediaFolders(bowlsDataPath);
  console.log(`📸 Found ${mediaMap.size} media folders`);

  // ── Find folder-only products (in folders but not in Excel) ───────────
  const excelSkusLower = new Set(excelProducts.map((p) => p.sNo.toLowerCase()));
  const folderOnlyProducts: ProductEntry[] = [];

  for (const [normalizedKey] of mediaMap.entries()) {
    const parsed = parseFolderName(normalizedKey);
    if (!parsed) continue;
    // Check if it's already in Excel by SKU prefix match
    const matchInExcel = excelProducts.some((ep) => {
      const eParts = ep.sNo.toLowerCase().split(/\s+/);
      const pParts = parsed.sNo.toLowerCase().split(/\s+/);
      return eParts.length >= 2 && pParts.length >= 2 && eParts[1] === pParts[1];
    });
    if (!matchInExcel) {
      folderOnlyProducts.push(parsed);
      console.log(`  📁 Folder-only product found: ${parsed.sNo}`);
    }
  }

  const allProducts = [...excelProducts, ...folderOnlyProducts];
  const bowls = allProducts.filter((p) => !p.isAccessory);
  const accessories = allProducts.filter((p) => p.isAccessory);

  console.log(`🥣 Bowls: ${bowls.length}, 🎋 Accessories: ${accessories.length}`);

  // ── Clear existing data ───────────────────────────────────────────────
  console.log('🧹 Clearing existing products...');
  await dataSource.query('DELETE FROM product_media');
  await dataSource.query('DELETE FROM product_translations');
  await dataSource.query('DELETE FROM cart_items');
  await dataSource.query('DELETE FROM order_items');
  await dataSource.query('DELETE FROM featured_products');
  await dataSource.query('DELETE FROM products');

  let seededCount = 0;

  // ── Insert bowls ──────────────────────────────────────────────────────
  for (const product of bowls) {
    const typeSlug = GAMME_TO_TYPE[product.gamme] || 'plain';
    const categorySlug = TYPE_TO_CATEGORY[typeSlug] || 'bowls';
    const chakra = NOTE_TO_CHAKRA[product.note] || null;
    const title = generateTitle(product);
    const slug = generateSlug(title, product.sNo);
    const diameter = product.diameter || estimateDiameter(product.weight);

    const metadata = {
      sNo: product.sNo,
      gamme: product.gamme,
      typeGrave: product.typeGrave,
      note: product.note,
      frequency: product.frequency,
      diameterRange: product.diameterRange,
      ratio: product.ratio,
      photoUpdated: product.photoUpdated,
      accessories: product.accessories,
    };

    try {
      const productResult = await dataSource.query(
        `INSERT INTO products (
          sku, slug, "categorySlug", "typeSlug", chakra, price,
          "stockQuantity", "weightKg", "diameterCm", metadata,
          featured, "isActive", "createdAt", "updatedAt"
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, NOW(), NOW())
        RETURNING id`,
        [
          product.sNo,
          slug,
          categorySlug,
          typeSlug,
          chakra,
          product.price,
          1,
          product.weight / 1000,
          diameter || null,
          JSON.stringify(metadata),
          false,
          true,
        ],
      );

      const productId = productResult[0].id;

      // Insert per-language translations (fr = authentic copy, en = translation, de = en fallback)
      const translations = buildBowlTranslations(product);
      for (const lang of ['fr', 'en', 'de'] as const) {
        const t = translations[lang];
        await dataSource.query(
          `INSERT INTO product_translations (
            "productId", language, title, description, "shortDescription"
          ) VALUES ($1, $2, $3, $4, $5)`,
          [productId, lang, t.title, t.description, t.shortDescription],
        );
      }

      // Seed media from Bowls data folder
      const mediaFolder = findMediaFolder(product.sNo, mediaMap);
      if (mediaFolder) {
        let imageOrder = 1;
        let audioOrder = 1;
        let videoOrder = 1;

        for (const file of mediaFolder.files) {
          const mediaType = classifyMediaFile(file);
          const url = `assets/Bowls data/${mediaFolder.folder}/${file}`;
          let displayOrder: number;
          let isPrimary = false;

          if (mediaType === 'image') {
            isPrimary = imageOrder === 1;
            displayOrder = imageOrder++;
          } else if (mediaType === 'audio') {
            displayOrder = audioOrder++;
          } else {
            displayOrder = videoOrder++;
          }

          await dataSource.query(
            `INSERT INTO product_media (
              "productId", "mediaType", url, "altText", "displayOrder", "isPrimary"
            ) VALUES ($1, $2, $3, $4, $5, $6)`,
            [
              productId,
              mediaType,
              url,
              `${title} - ${mediaType} ${displayOrder}`,
              displayOrder,
              isPrimary,
            ],
          );
        }
        console.log(`  ✓ Bowl ${product.sNo} seeded with ${mediaFolder.files.length} media files`);
      } else {
        console.log(`  ✓ Bowl ${product.sNo} seeded (no media folder found)`);
      }

      seededCount++;
    } catch (error) {
      console.error(`  ✗ Error inserting bowl ${product.sNo}:`, error.message);
    }
  }

  // ── Insert accessories ────────────────────────────────────────────────
  for (const acc of accessories) {
    const title = acc.title || acc.sNo;
    const slug = generateSlug(title, acc.sNo);

    const metadata = {
      sNo: acc.sNo,
      photoUpdated: acc.photoUpdated,
    };

    try {
      const productResult = await dataSource.query(
        `INSERT INTO products (
          sku, slug, "categorySlug", "typeSlug", chakra, price,
          "stockQuantity", "weightKg", "diameterCm", metadata,
          featured, "isActive", "createdAt", "updatedAt"
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, NOW(), NOW())
        RETURNING id`,
        [
          acc.sNo,
          slug,
          'bowls',
          'accessories',
          null,
          acc.price,
          10,     // accessories have more stock
          null,
          null,
          JSON.stringify(metadata),
          false,
          true,
        ],
      );

      const productId = productResult[0].id;

      // Insert per-language translations (fr = authentic copy, en = translation, de = en fallback)
      const translations = buildAccessoryTranslations(acc);
      for (const lang of ['fr', 'en', 'de'] as const) {
        const t = translations[lang];
        await dataSource.query(
          `INSERT INTO product_translations (
            "productId", language, title, description, "shortDescription"
          ) VALUES ($1, $2, $3, $4, $5)`,
          [productId, lang, t.title, t.description, t.shortDescription],
        );
      }

      // Seed media from the matching accessory folder (e.g. "Baton simple").
      // Accessory folder names match the SKU exactly, so use a direct lookup —
      // the bowl fuzzy matcher could otherwise confuse cushion sizes
      // (e.g. "Coussin anneau 15 cm" vs "Coussin anneau 22 cm").
      const accMediaFolder = mediaMap.get(acc.sNo.toLowerCase().trim()) || null;
      if (accMediaFolder) {
        let imageOrder = 1;
        let audioOrder = 1;
        let videoOrder = 1;

        for (const file of accMediaFolder.files) {
          const mediaType = classifyMediaFile(file);
          const url = `assets/Bowls data/${accMediaFolder.folder}/${file}`;
          let displayOrder: number;
          let isPrimary = false;

          if (mediaType === 'image') {
            isPrimary = imageOrder === 1;
            displayOrder = imageOrder++;
          } else if (mediaType === 'audio') {
            displayOrder = audioOrder++;
          } else {
            displayOrder = videoOrder++;
          }

          await dataSource.query(
            `INSERT INTO product_media (
              "productId", "mediaType", url, "altText", "displayOrder", "isPrimary"
            ) VALUES ($1, $2, $3, $4, $5, $6)`,
            [
              productId,
              mediaType,
              url,
              `${title} - ${mediaType} ${displayOrder}`,
              displayOrder,
              isPrimary,
            ],
          );
        }
        console.log(
          `  ✓ Accessory ${acc.sNo} seeded with ${accMediaFolder.files.length} media files (€${acc.price})`,
        );
      } else {
        console.log(`  ✓ Accessory ${acc.sNo} seeded (no media folder found) (€${acc.price})`);
      }
      seededCount++;
    } catch (error) {
      console.error(`  ✗ Error inserting accessory ${acc.sNo}:`, error.message);
    }
  }

  console.log(`\n🎉 Product seeding completed!`);
  console.log(`📈 Total products seeded: ${seededCount} (${bowls.length} bowls + ${accessories.length} accessories)`);

  await app.close();
}

// Allow this module to be imported (e.g. for verification/tests) without
// triggering the full DB seed. Set SEED_DRY_IMPORT=1 to skip auto-execution.
if (!process.env.SEED_DRY_IMPORT) {
  seedProducts()
    .then(() => process.exit(0))
    .catch((error) => {
      console.error('❌ Seeding failed:', error);
      process.exit(1);
    });
}

export {
  parseExcelRow,
  buildBowlTranslations,
  buildAccessoryTranslations,
  generateBowlTitleEn,
  generateBowlDescriptionEn,
};