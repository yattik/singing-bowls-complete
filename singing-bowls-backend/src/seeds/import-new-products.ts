/**
 * Additive importer for a new batch of bowls supplied as an Excel sheet + media folders.
 *
 * WHY THIS EXISTS (and is not part of `seed-products.ts`):
 *   `seed:products` is a full REBUILD — it deletes products, translations, media,
 *   cart_items, order_items and featured_products before inserting. That is fine for
 *   bootstrapping a dev database and catastrophic against the live shop. This script
 *   only ever INSERTs, so it can be run against production to add a batch of new
 *   products without touching the existing catalogue or any order history.
 *
 * It also reads a DIFFERENT sheet layout to `seed-products.ts`. The client's newer
 * workbook dropped the "Type Gravé", diameter-range, ratio and photo-updated columns and
 * added a "Featured Product" column, so columns are resolved BY HEADER NAME rather than
 * by fixed index — reordering or inserting a column can no longer silently shift the data.
 *
 * Safety:
 *   - DRY RUN by default. Pass `--confirm` (or CONFIRM=IMPORT) to actually write.
 *   - Idempotent: a product whose `sku` already exists is skipped, so a re-run after a
 *     partial failure only inserts what is missing.
 *   - One transaction per product: a bad row can never leave a product without its
 *     translations or media.
 *   - Contains no DELETE/UPDATE/TRUNCATE of any kind.
 *
 * Usage (from singing-bowls-backend/):
 *   npm run import:new-products              # dry run, prints the full plan
 *   npm run import:new-products -- --confirm # write to the configured database
 *   npm run import:new-products:prod         # against PRODUCTION via .env.prod-backfill
 */

import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { DataSource } from 'typeorm';
import * as xlsx from 'xlsx';
import * as path from 'path';
import * as fs from 'fs';
import { TYPE_TO_CATEGORY, isValidTaxonomyPair } from '../products/taxonomy.constants';

// ─── INPUT LOCATIONS ────────────────────────────────────────────────────────

const WORKBOOK = path.join(__dirname, '../../../New products/Bowl list go live-3.xlsx');
const PREFERRED_SHEET = 'Upload Yatik 0709';
const MEDIA_ROOT = path.join(__dirname, '../../../Singing bowls website/src/assets/Bowls data');

/** Prefix every stored media URL keeps, so `resolveMediaUrl` can rewrite it to S3. */
const MEDIA_URL_PREFIX = 'assets/Bowls data';

// ─── MAPPINGS ───────────────────────────────────────────────────────────────

/**
 * Musical note -> chakra. Keys are accent-stripped and upper-cased before lookup,
 * so the sheet's "Ré" and "RE" both resolve.
 */
const NOTE_TO_CHAKRA: Record<string, string> = {
  DO: 'root',
  RE: 'sacral',
  MI: 'solar',
  FA: 'heart',
  SOL: 'throat',
  LA: 'third',
  SI: 'crown',
};

const NOTE_FR_LABEL: Record<string, string> = {
  DO: 'Do', RE: 'Ré', MI: 'Mi', FA: 'Fa', SOL: 'Sol', LA: 'La', SI: 'Si',
};

const NOTE_EN_LABEL: Record<string, string> = {
  DO: 'C', RE: 'D', MI: 'E', FA: 'F', SOL: 'G', LA: 'A', SI: 'B',
};

const CHAKRA_EN_LABEL: Record<string, string> = {
  root: 'Root', sacral: 'Sacral', solar: 'Solar Plexus', heart: 'Heart',
  throat: 'Throat', third: 'Third Eye', crown: 'Crown',
};

const CHAKRA_NUMBER: Record<string, number> = {
  root: 1, sacral: 2, solar: 3, heart: 4, throat: 5, third: 6, crown: 7,
};

const EN_ORDINAL: Record<number, string> = {
  1: '1st', 2: '2nd', 3: '3rd', 4: '4th', 5: '5th', 6: '6th', 7: '7th',
};

/**
 * Sheet "Gamme" -> catalogue `typeSlug`. Matched on a normalised (accent-stripped,
 * lower-cased) key, longest pattern first, so "naturel therapeutique" is not
 * swallowed by "naturel".
 *
 * The client's new sheet introduced therapeutic / lingam / large-volume ranges that the
 * original seed did not know about; without these they would all silently fall back to
 * `plain` and land in the wrong storefront category.
 */
const GAMME_PATTERNS: Array<[RegExp, string]> = [
  [/naturel\s*therapeutique/, 'therapeutic'],
  [/therapeutique/, 'therapeutic'],
  [/full\s*moon/, 'full_moon'],
  [/grands?\s*bol/, 'large_volume'],
  [/lingam/, 'lingam'],
  [/grave/, 'engraved'],
  [/naturel/, 'plain'],
];

/** English label per typeSlug, used to build the English title/description. */
const TYPE_EN_LABEL: Record<string, string> = {
  plain: 'Plain',
  engraved: 'Engraved',
  full_moon: 'Full Moon',
  therapeutic: 'Therapeutic',
  lingam: 'Lingam',
  large_volume: 'Large',
};

/** French engraving motif -> English, applied to the motif lifted from the FR title. */
const MOTIF_EN: Array<[RegExp, string]> = [
  [/fleur\s+de\s+vie/gi, 'Flower of Life'],
  [/bouddha\s+eye/gi, 'Buddha Eyes'],
  [/boudha|bouddha/gi, 'Buddha'],
  [/animaux/gi, 'Animals'],
  [/pieds/gi, 'Foot Bath'],
  [/mantras?/gi, 'Mantras'],
  [/sri\s+yantra/gi, 'Sri Yantra'],
  [/yantra/gi, 'Yantra'],
  [/shiva/gi, 'Shiva'],
  [/chakra/gi, 'Chakra'],
  [/aum/gi, 'Aum'],
];

/**
 * Known corrections to the client's sheet, applied at import time and keyed by SKU.
 *
 * These are recorded here rather than edited into the supplied workbook so the
 * client's file stays the untouched original and every change we make is reviewable,
 * explained, and survives the client re-sending a similar sheet.
 *
 * Only genuinely self-contradictory data is corrected. The `Note` column is treated as
 * the authority for a bowl's note: these bowls are hand-hammered and are NOT tuned to
 * equal temperament (20 of the 50 sit 20-50 cents off the nearest equal-tempered note),
 * and the client's vocabulary has no sharps — so a frequency between D and D# is simply
 * labelled "Ré". Frequency therefore cannot be used to "correct" a note, and we never
 * rewrite a note based on it.
 */
const TITLE_CORRECTIONS: Record<string, { from: string; to: string; why: string }> = {
  'Bol CH231 Re 146 1831 240': {
    from: 'Note Do',
    to: 'Note Ré',
    why: 'Title said "Note Do" while the Note column says Ré. Do (C3=131 Hz / C4=262 Hz) is nowhere near this bowl, so the title word was wrong; the note column stands.',
  },
  'Bol PL297 Sol 198 900 185': {
    from: 'Bol chantant Note Do',
    to: 'Bol chantant naturel Note Sol',
    why: 'Title said "Note Do" while the Note column says Sol; 198 Hz is G3 (196 Hz, +18 cents), confirming Sol. Also restores the missing range word "naturel" (Gamme = naturel).',
  },
  'Bol GR103 Mi 160 1354 215': {
    from: '1354gm 215gm',
    to: '1354gm 215mm',
    why: 'Unit typo — the trailing 215 is the diameter in mm, not grams (the Diametre column says 215).',
  },
  'Bol GR406 Re 152 1396 220': {
    from: 'Bol chantant Sri Yantra',
    to: 'Bol chantant gravé Sri Yantra',
    why: 'Restores the missing range word: Gamme = gravé and Sri Yantra is an engraving motif, so the title read as if it had no range. Matches the other engraved bowls.',
  },
};

/**
 * Apply the recorded title correction for a SKU, if any.
 * Returns the corrected title plus a note for the run report.
 */
function correctTitle(sku: string, titleFr: string): { title: string; applied?: string } {
  const fix = TITLE_CORRECTIONS[sku];
  if (!fix) return { title: titleFr };
  if (!titleFr.includes(fix.from)) {
    // The client has already fixed it upstream — leave the title alone and say so.
    return { title: titleFr, applied: `${sku}: correction no longer needed ("${fix.from}" not present) — sheet appears already fixed` };
  }
  return {
    title: titleFr.replace(fix.from, fix.to),
    applied: `${sku}: title corrected "${fix.from}" -> "${fix.to}" (${fix.why})`,
  };
}

// ─── TYPES ──────────────────────────────────────────────────────────────────

interface BowlRow {
  excelRow: number;
  sku: string;
  gamme: string;
  note: string;          // accent-stripped, upper-cased
  frequency: number;     // Hz
  weightGrams: number;
  diameterMm: number;
  price: number;         // EUR
  featured: boolean;
  titleFr: string;
  descriptionFr: string;
}

interface MediaFile {
  mediaType: 'image' | 'audio' | 'video';
  url: string;
  altText: string;
  displayOrder: number;
  isPrimary: boolean;
}

// ─── HELPERS ────────────────────────────────────────────────────────────────

const stripAccents = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const normKey = (s: string) => stripAccents(String(s || '')).toLowerCase().trim().replace(/\s+/g, ' ');

function gammeToTypeSlug(gamme: string): string | null {
  const key = normKey(gamme);
  for (const [pattern, slug] of GAMME_PATTERNS) {
    if (pattern.test(key)) return slug;
  }
  return null;
}

function noteToChakra(note: string): string | null {
  return NOTE_TO_CHAKRA[stripAccents(note).toUpperCase()] || null;
}

function slugify(source: string): string {
  return stripAccents(source)
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

function cleanText(s: string): string {
  return String(s || '')
    .replace(/^["']+|["']+$/g, '')
    .replace(/["]{2,}/g, '"')
    .replace(/\r\n/g, '\n')
    .trim();
}

function shortDescription(description: string): string {
  const clean = cleanText(description);
  return clean.length > 200 ? `${clean.substring(0, 200)}...` : clean;
}

/**
 * Lift the engraving motif out of the French title.
 * "Bol chantant gravé Aum & Mantras Note Sol 195Hz ..." -> "Aum & Mantras"
 * The motif only exists in the title in this workbook (there is no Type Gravé column).
 */
function extractMotifFr(titleFr: string): string {
  let rest = titleFr.replace(/^\s*bol\s+chantant\s*/i, '');
  rest = rest.replace(/^\s*(grav[eé]e?|naturel|full\s*moon|lingam|th[eé]rapeutique)\s*/i, '');
  // Cut at "Note X", or at the first number (frequency/weight/diameter).
  const cut = rest.search(/\s*(note\s|\d)/i);
  if (cut >= 0) rest = rest.slice(0, cut);
  return rest.replace(/[–—-]\s*$/, '').trim();
}

function translateMotif(motifFr: string): string {
  let out = motifFr;
  for (const [pattern, en] of MOTIF_EN) out = out.replace(pattern, en);
  return out.trim();
}

function buildTitleEn(row: BowlRow, typeSlug: string): string {
  const label = TYPE_EN_LABEL[typeSlug] || 'Plain';
  const motif = translateMotif(extractMotifFr(row.titleFr));
  const head = motif ? `${label} Singing Bowl (${motif})` : `${label} Singing Bowl`;
  const noteLabel = NOTE_EN_LABEL[stripAccents(row.note).toUpperCase()] || row.note;

  const parts = [head];
  if (noteLabel) parts.push(`Note ${noteLabel}`);
  if (row.frequency) parts.push(`${row.frequency} Hz`);
  if (row.weightGrams) parts.push(`${Math.round(row.weightGrams)} g`);
  if (row.diameterMm) parts.push(`${Math.round(row.diameterMm)} mm`);
  return parts.join(' – ');
}

/**
 * The client's French copy is one of three boilerplate blocks (two accessory
 * variants plus a special large foot-bath bowl). Rather than machine-translating
 * per product, the English description is rebuilt from the same structured facts
 * plus an English rendering of whichever accessory/intro block applies.
 */
function buildDescriptionEn(row: BowlRow, typeSlug: string): string {
  const fr = normKey(row.descriptionFr);
  const withMallet = fr.includes('une mailloche');
  const isFootBath = fr.includes('bain de pieds') || fr.includes('assise enfant');

  const label = TYPE_EN_LABEL[typeSlug] || 'Plain';
  const motif = translateMotif(extractMotifFr(row.titleFr));
  const noteLabel = NOTE_EN_LABEL[stripAccents(row.note).toUpperCase()] || row.note;
  const chakra = noteToChakra(row.note);
  const chakraLabel = chakra ? CHAKRA_EN_LABEL[chakra] : '';
  const chakraNum = chakra ? CHAKRA_NUMBER[chakra] : 0;

  const lines: string[] = [];

  if (isFootBath) {
    lines.push(
      '🛁 Special foot-bath bowl / child seat',
      'An exceptional format: this large-diameter bowl is made for immersion and whole-body relaxation.',
      'For adults: ideal for resting both feet inside during a treatment or a sound-therapy session through the extremities.',
      'For children: wide enough for a young child to sit directly inside. The sensory experience is unique — the child does not simply hear the sound, they feel it physically and deeply throughout the body through the direct vibrations.',
      '',
    );
  }

  lines.push(
    `Tibetan Singing Bowl — ${label}${motif ? ` (${motif})` : ''}`,
    noteLabel ? `Note ${noteLabel}` : '',
    row.frequency ? `Frequency: ${row.frequency} Hz` : '',
    chakraLabel ? `Chakra ${chakraLabel}${chakraNum ? ` (${EN_ORDINAL[chakraNum]})` : ''}` : '',
    row.weightGrams ? `Weight: ${Math.round(row.weightGrams)} g` : '',
    row.diameterMm ? `Diameter: ${Math.round(row.diameterMm)} mm` : '',
    '',
    '🎁 Included accessories',
    withMallet
      ? 'Free with your bowl: a simple striker, a mallet and a support cushion.'
      : 'Free with your bowl: a simple striker and a support cushion.',
    'Cushion colour may vary depending on availability. If you are looking for a specific colour, send us a message and we will do our best to accommodate you.',
    'The friction strikers are handmade and may show small irregularities. These are a mark of their artisanal making and part of their authenticity and charm.',
    'Other accessories: cushions, large leather strikers, striking mallets and much more in the "Accessories" section.',
    '',
    '🎧 Listening to the sound',
    'For the best listening experience we recommend using headphones.',
    "The sound may vary slightly between the recording and the bowl's real sound. Feel free to call us if you would like to hear the bowl again by phone.",
  );

  return lines.filter((l) => l !== '').join('\n').replace(/\n(🎁|🎧)/g, '\n\n$1');
}

// ─── EXCEL ──────────────────────────────────────────────────────────────────

function readRows(): BowlRow[] {
  if (!fs.existsSync(WORKBOOK)) {
    throw new Error(`Workbook not found: ${WORKBOOK}`);
  }
  const wb = xlsx.readFile(WORKBOOK);
  const sheetName = wb.SheetNames.includes(PREFERRED_SHEET) ? PREFERRED_SHEET : wb.SheetNames[0];
  if (sheetName !== PREFERRED_SHEET) {
    console.warn(`⚠ Sheet "${PREFERRED_SHEET}" not found — falling back to "${sheetName}"`);
  }
  const grid: any[][] = xlsx.utils.sheet_to_json(wb.Sheets[sheetName], { header: 1, blankrows: false });
  if (!grid.length) throw new Error(`Sheet "${sheetName}" is empty`);

  // Resolve columns by header text so a reordered/added column cannot shift the data.
  const header = grid[0].map((h) => normKey(String(h ?? '')));
  const col = (...candidates: string[]) => {
    for (const c of candidates) {
      const i = header.findIndex((h) => h.startsWith(normKey(c)));
      if (i >= 0) return i;
    }
    return -1;
  };
  const C = {
    sku: col('code', 's no ou code'),
    gamme: col('gamme'),
    note: col('note'),
    freq: col('freq', 'frequency'),
    weight: col('weight'),
    diameter: col('diametre', 'diameter'),
    price: col('price'),
    featured: col('featured'),
    title: col('title'),
    description: col('description'),
  };
  const missing = Object.entries(C).filter(([, i]) => i < 0).map(([k]) => k);
  if (missing.length) {
    throw new Error(`Sheet "${sheetName}" is missing expected column(s): ${missing.join(', ')}`);
  }
  console.log(`📖 Sheet "${sheetName}" — resolved columns ${JSON.stringify(C)}`);

  const num = (v: any) => {
    const n = parseFloat(String(v ?? '').replace(',', '.'));
    return Number.isFinite(n) ? n : 0;
  };
  const truthy = (v: any) => {
    const s = normKey(String(v ?? ''));
    return s === '1' || s === 'yes' || s === 'true' || s === 'oui' || s === 'y';
  };

  const rows: BowlRow[] = [];
  for (let i = 1; i < grid.length; i++) {
    const r = grid[i] || [];
    const sku = String(r[C.sku] ?? '').trim().replace(/\s+/g, ' ');
    if (!sku) continue;
    const price = num(r[C.price]);
    const titleFr = cleanText(String(r[C.title] ?? ''));
    // A row without a price or a title is an unfinished draft, not a product.
    if (price <= 0 || !titleFr) {
      console.warn(`  ⚠ skipping incomplete row ${i + 1} (${sku || 'no code'}): price=${price || 'none'} title=${titleFr ? 'yes' : 'none'}`);
      continue;
    }
    rows.push({
      excelRow: i + 1,
      sku,
      gamme: String(r[C.gamme] ?? '').trim(),
      note: String(r[C.note] ?? '').trim(),
      frequency: num(r[C.freq]),
      weightGrams: num(r[C.weight]),
      diameterMm: num(r[C.diameter]),
      price,
      featured: truthy(r[C.featured]),
      titleFr,
      descriptionFr: cleanText(String(r[C.description] ?? '')),
    });
  }
  return rows;
}

// ─── MEDIA ──────────────────────────────────────────────────────────────────

const IMAGE_EXT = ['.jpg', '.jpeg', '.png', '.webp'];
const AUDIO_EXT = ['.mp3', '.wav', '.m4a', '.ogg', '.flac'];
const VIDEO_EXT = ['.mp4', '.webm', '.mov'];

function classify(file: string): 'image' | 'audio' | 'video' | null {
  const ext = path.extname(file).toLowerCase();
  if (IMAGE_EXT.includes(ext)) return 'image';
  if (AUDIO_EXT.includes(ext)) return 'audio';
  if (VIDEO_EXT.includes(ext)) return 'video';
  return null;
}

/** folder-name key -> actual folder name, for matching a SKU to its media folder. */
function scanMediaFolders(): Map<string, string> {
  const map = new Map<string, string>();
  if (!fs.existsSync(MEDIA_ROOT)) {
    console.warn(`⚠ Media folder not found: ${MEDIA_ROOT}`);
    return map;
  }
  for (const d of fs.readdirSync(MEDIA_ROOT, { withFileTypes: true })) {
    if (d.isDirectory()) map.set(normKey(d.name), d.name);
  }
  return map;
}

/**
 * Match a SKU to its media folder: exact normalised name first, then on the
 * "bol <code>" pair (the trailing note/frequency/weight numbers in a folder name do
 * not always match the sheet exactly). Ambiguous code matches are refused rather
 * than guessed, so a product can never pick up another bowl's photos.
 */
function findMediaFolder(sku: string, folders: Map<string, string>): string | null {
  const key = normKey(sku);
  if (folders.has(key)) return folders.get(key)!;

  const parts = key.split(' ');
  if (parts.length < 2) return null;
  const codePair = `${parts[0]} ${parts[1]}`;
  const hits = [...folders.entries()].filter(([k]) => {
    const kp = k.split(' ');
    return kp.length >= 2 && `${kp[0]} ${kp[1]}` === codePair;
  });
  if (hits.length === 1) return hits[0][1];
  if (hits.length > 1) {
    console.warn(`  ⚠ ${sku}: ${hits.length} folders match code "${codePair}" — skipping media to avoid a wrong match`);
  }
  return null;
}

async function slugTaken(ds: DataSource, slug: string): Promise<boolean> {
  const hit = await ds.query('SELECT 1 FROM products WHERE slug = $1 LIMIT 1', [slug]);
  return hit.length > 0;
}

function buildMedia(folder: string, titleFr: string): MediaFile[] {
  const dir = path.join(MEDIA_ROOT, folder);
  const files = fs.readdirSync(dir).filter((f) => !f.startsWith('.')).sort((a, b) => {
    // "photo 2" must sort before "photo 10"; plain names sort first.
    const na = (a.match(/photo\s*(\d+)/i) || [])[1];
    const nb = (b.match(/photo\s*(\d+)/i) || [])[1];
    if (na && nb) return +na - +nb;
    if (na && !nb) return 1;
    if (!na && nb) return -1;
    return a.localeCompare(b);
  });

  const out: MediaFile[] = [];
  const order: Record<string, number> = { image: 0, audio: 0, video: 0 };
  for (const file of files) {
    const mediaType = classify(file);
    if (!mediaType) continue;
    const displayOrder = ++order[mediaType];
    out.push({
      mediaType,
      url: `${MEDIA_URL_PREFIX}/${folder}/${file}`,
      altText: `${titleFr} - ${mediaType} ${displayOrder}`.slice(0, 500),
      displayOrder,
      isPrimary: mediaType === 'image' && displayOrder === 1,
    });
  }
  return out;
}

// ─── MAIN ───────────────────────────────────────────────────────────────────

async function main() {
  const confirmed = process.argv.includes('--confirm') || process.env.CONFIRM === 'IMPORT';

  console.log('\n📦 Additive product import');
  console.log(`   mode: ${confirmed ? '⚠ WRITE' : 'DRY RUN (nothing will be written)'}\n`);

  const rows = readRows();
  console.log(`✅ ${rows.length} importable rows\n`);

  const folders = scanMediaFolders();
  console.log(`📂 ${folders.size} media folders found\n`);

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: confirmed ? ['error', 'warn', 'log'] : ['error', 'warn'],
  });
  const ds = app.get(DataSource);

  let inserted = 0;
  let skipped = 0;
  let failed = 0;
  let mediaRows = 0;
  let noMedia = 0;
  const problems: string[] = [];
  /** Corrections actually applied this run, reported at the end for auditability. */
  const corrections: string[] = [];
  /** Slugs claimed by this run, so two rows in the batch can't collide. */
  const usedSlugs = new Set<string>();

  for (const row of rows) {
    const typeSlug = gammeToTypeSlug(row.gamme);
    if (!typeSlug) {
      problems.push(`${row.sku}: unrecognised Gamme "${row.gamme}" — row skipped`);
      failed++;
      continue;
    }
    const categorySlug = TYPE_TO_CATEGORY[typeSlug];
    if (!categorySlug || !isValidTaxonomyPair(categorySlug, typeSlug)) {
      problems.push(`${row.sku}: invalid taxonomy ${categorySlug}/${typeSlug} — row skipped`);
      failed++;
      continue;
    }

    // Check for an existing SKU up front so a re-run reports a clean "skipped"
    // instead of emitting misleading slug-collision notes for rows it will not touch.
    if (confirmed) {
      const already = await ds.query('SELECT 1 FROM products WHERE sku = $1 LIMIT 1', [row.sku]);
      if (already.length) {
        skipped++;
        console.log(`  ↷ ${row.sku} already exists — skipped`);
        continue;
      }
    }

    const chakra = noteToChakra(row.note);
    if (!chakra) problems.push(`${row.sku}: note "${row.note}" has no chakra mapping (stored as null)`);

    const { title: titleFr, applied: titleFix } = correctTitle(row.sku, row.titleFr);
    if (titleFix) corrections.push(titleFix);
    // The English copy is generated from the corrected French title, so the motif and
    // note stay consistent across both languages.
    const titleEn = buildTitleEn({ ...row, titleFr }, typeSlug);
    const descFr = row.descriptionFr;
    const descEn = buildDescriptionEn({ ...row, titleFr }, typeSlug);

    // `slug` is UNIQUE. Prefer a clean title-derived slug for SEO, and only fall
    // back to appending the SKU if that slug is already taken (either earlier in
    // this batch or by an existing product).
    let slug = slugify(titleFr).slice(0, 255);
    if (!slug || usedSlugs.has(slug) || (await slugTaken(ds, slug))) {
      slug = slugify(`${titleFr} ${row.sku}`).slice(0, 255);
      problems.push(`${row.sku}: title slug already in use, using "${slug}"`);
    }
    usedSlugs.add(slug);

    const folder = findMediaFolder(row.sku, folders);
    const media = folder ? buildMedia(folder, titleFr) : [];
    if (!folder) {
      problems.push(`${row.sku}: no media folder matched`);
      noMedia++;
    } else if (!media.length) {
      problems.push(`${row.sku}: folder "${folder}" contains no usable media`);
      noMedia++;
    }

    const metadata = {
      sNo: row.sku,
      gamme: row.gamme,
      note: stripAccents(row.note).toUpperCase(),
      frequency: row.frequency,
      importedBatch: 'go-live-3',
    };

    if (!confirmed) {
      const counts = media.reduce(
        (a, m) => ((a[m.mediaType] = (a[m.mediaType] || 0) + 1), a),
        {} as Record<string, number>,
      );
      console.log(
        `  ${row.sku.padEnd(30)} ${categorySlug}/${typeSlug.padEnd(13)} ${String(chakra ?? 'null').padEnd(7)} ` +
          `€${String(row.price).padEnd(6)} ${(row.weightGrams / 1000).toFixed(2)}kg ${(row.diameterMm / 10).toFixed(1)}cm ` +
          `media[img=${counts.image || 0} aud=${counts.audio || 0} vid=${counts.video || 0}]`,
      );
      mediaRows += media.length;
      inserted++;
      continue;
    }

    try {
      await ds.transaction(async (mgr) => {
        const existing = await mgr.query('SELECT id FROM products WHERE sku = $1', [row.sku]);
        if (existing.length) {
          skipped++;
          console.log(`  ↷ ${row.sku} already exists — skipped`);
          return;
        }

        const res = await mgr.query(
          `INSERT INTO products (
             sku, slug, "categorySlug", "typeSlug", chakra, price,
             "stockQuantity", "weightKg", "diameterCm", metadata,
             featured, "isActive", "createdAt", "updatedAt"
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,NOW(),NOW())
           RETURNING id`,
          [
            row.sku,
            slug,
            categorySlug,
            typeSlug,
            chakra,
            row.price,
            1, // each bowl is a unique piece
            row.weightGrams ? row.weightGrams / 1000 : null,
            row.diameterMm ? row.diameterMm / 10 : null,
            JSON.stringify(metadata),
            row.featured,
            true,
          ],
        );
        const productId = res[0].id;

        const translations: Array<[string, string, string]> = [
          ['fr', titleFr, descFr],
          ['en', titleEn, descEn],
          ['de', titleEn, descEn], // German falls back to English, as elsewhere
        ];
        for (const [language, title, description] of translations) {
          await mgr.query(
            `INSERT INTO product_translations ("productId", language, title, description, "shortDescription")
             VALUES ($1,$2,$3,$4,$5)`,
            [productId, language, title.slice(0, 500), description, shortDescription(description)],
          );
        }

        for (const m of media) {
          await mgr.query(
            `INSERT INTO product_media ("productId", "mediaType", url, "altText", "displayOrder", "isPrimary")
             VALUES ($1,$2,$3,$4,$5,$6)`,
            [productId, m.mediaType, m.url, m.altText, m.displayOrder, m.isPrimary],
          );
        }

        inserted++;
        mediaRows += media.length;
        console.log(`  ✓ ${row.sku.padEnd(30)} ${categorySlug}/${typeSlug} + 3 translations + ${media.length} media`);
      });
    } catch (err: any) {
      failed++;
      problems.push(`${row.sku}: INSERT failed — ${err.message}`);
      console.error(`  ✗ ${row.sku}: ${err.message}`);
    }
  }

  console.log('\n─────────────────────────────────────────────');
  console.log(confirmed ? '✅ Import complete' : '🔎 Dry run complete');
  console.log(`   products ${confirmed ? 'inserted' : 'to insert'} : ${inserted}`);
  console.log(`   already present, skipped  : ${skipped}`);
  console.log(`   failed                    : ${failed}`);
  console.log(`   media rows                : ${mediaRows}`);
  console.log(`   products without media    : ${noMedia}`);

  if (corrections.length) {
    console.log(`\n✎ ${corrections.length} sheet correction(s) applied:`);
    corrections.forEach((c) => console.log(`   - ${c}`));
  }
  if (problems.length) {
    console.log(`\n⚠ ${problems.length} note(s):`);
    problems.forEach((p) => console.log(`   - ${p}`));
  }
  if (!confirmed) {
    console.log('\nNothing was written. Re-run with --confirm to apply.');
  }

  await app.close();
  if (failed) process.exitCode = 1;
}

main().catch((err) => {
  console.error('❌ Import failed:', err);
  process.exit(1);
});
