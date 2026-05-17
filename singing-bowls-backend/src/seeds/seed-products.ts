import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { DataSource } from 'typeorm';
import * as xlsx from 'xlsx';
import * as path from 'path';
import * as fs from 'fs';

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

const GAMME_TO_TYPE: Record<string, string> = {
  'Full Moon': 'full_moon',
  'full moon': 'full_moon',
  'gravé': 'engraved',
  'grave': 'engraved',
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

const TYPE_TO_CATEGORY: Record<string, string> = {
  'full_moon': 'bowls',
  'engraved': 'bowls',
  'plain': 'bowls',
  'antique': 'bowls',
  'large_volume': 'bowls',
  'accessories': 'bowls',
};

// ─── INTERFACES ─────────────────────────────────────────────────────────────

interface ProductEntry {
  sNo: string;
  gamme: string;
  typeGrave: string;
  note: string;
  frequency: number;
  weight: number;       // grams
  diameter: number;     // cm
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
    diameter: parseFloat(row[6]) || 0,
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

  // Search all keys for substring match
  for (const [key, value] of mediaMap.entries()) {
    // Extract the code part: "bol fm123" → check if SKU starts similarly
    const keyParts = key.split(/\s+/);
    const skuParts = normalizedSku.split(/\s+/);
    if (keyParts.length >= 2 && skuParts.length >= 2 &&
        keyParts[0] === skuParts[0] && keyParts[1] === skuParts[1]) {
      return value;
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
    const description = generateDescription(product);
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

      // Insert translations (fr, en, de)
      const cleanedDesc = cleanDescription(description);
      const shortDesc = cleanedDesc.substring(0, 200) + (cleanedDesc.length > 200 ? '...' : '');

      for (const lang of ['fr', 'en', 'de']) {
        await dataSource.query(
          `INSERT INTO product_translations (
            "productId", language, title, description, "shortDescription"
          ) VALUES ($1, $2, $3, $4, $5)`,
          [productId, lang, title, cleanedDesc, shortDesc],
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
    const description = acc.description || title;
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
      const cleanedDesc = cleanDescription(description);
      const shortDesc = cleanedDesc.substring(0, 200) + (cleanedDesc.length > 200 ? '...' : '');

      for (const lang of ['fr', 'en', 'de']) {
        await dataSource.query(
          `INSERT INTO product_translations (
            "productId", language, title, description, "shortDescription"
          ) VALUES ($1, $2, $3, $4, $5)`,
          [productId, lang, title, cleanedDesc, shortDesc],
        );
      }

      console.log(`  ✓ Accessory ${acc.sNo} seeded (€${acc.price})`);
      seededCount++;
    } catch (error) {
      console.error(`  ✗ Error inserting accessory ${acc.sNo}:`, error.message);
    }
  }

  console.log(`\n🎉 Product seeding completed!`);
  console.log(`📈 Total products seeded: ${seededCount} (${bowls.length} bowls + ${accessories.length} accessories)`);

  await app.close();
}

seedProducts()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('❌ Seeding failed:', error);
    process.exit(1);
  });
