# Product Seeding Script - Backend Changes

> ⚠️ **HISTORICAL / SUPERSEDED — kept for context, do not rely on as current.**
> This documents an **earlier** version of `seed-products.ts` (French text reused for all
> languages, no media scanning). The current script generates separate `fr`/`en`
> translations (with `de` falling back to `en`) and scans the `Bowls data/` media folders.
> For current behavior see `src/seeds/MEMORY.md`. **The code is the source of truth.**

This document describes the changes made to import product data from an xlsx file into the database.

## Files Created

### 1. `src/seeds/seed-products.ts`

A new database seeding script that imports products from `data/Bowl list.xlsx`.

```typescript
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { DataSource } from 'typeorm';
import * as XLSX from 'xlsx';
import * as path from 'path';

// Note to Chakra mapping (musical notes to chakra energy centers)
const NOTE_TO_CHAKRA: Record<string, string> = {
  'DO': 'root',
  'RE': 'sacral',
  'MI': 'solar',
  'FA': 'heart',
  'SOL': 'throat',
  'LA': 'third',
  'SI': 'crown',
};

// Gamme (product line) to type slug mapping
const GAMME_TO_TYPE: Record<string, string> = {
  'full moon': 'full_moon',
  'gravé': 'engraved',
  'naturel': 'plain',
};

interface ExcelRow {
  'S No': string;
  'Gamme': string;
  'Type Gravé': string;
  'Note': string;
  'Frequency': number;
  'Weight': number;
  'Diameter': number;
  'Price': number;
  'Title': string;
  'Description': string;
  'Diameter Range': string;
  'Ratio': number;
  'Photo Updated': string;
  'Accessories': string;
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // Remove diacritics
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .substring(0, 100);
}

async function seed() {
  console.log('🌱 Starting product seeding...');

  const app = await NestFactory.createApplicationContext(AppModule);
  const dataSource = app.get(DataSource);

  // Read Excel file
  const xlsxPath = path.join(__dirname, '..', '..', 'data', 'Bowl list.xlsx');
  console.log(`📖 Reading Excel file from: ${xlsxPath}`);
  
  const workbook = XLSX.readFile(xlsxPath);
  const sheetName = workbook.SheetNames[0];
  const worksheet = workbook.Sheets[sheetName];
  const rows: ExcelRow[] = XLSX.utils.sheet_to_json(worksheet);

  console.log(`📊 Found ${rows.length} rows in Excel`);

  // Filter rows that have title and description
  const validRows = rows.filter(row => row.Title && row.Description);
  console.log(`✅ Found ${validRows.length} valid products with title and description`);

  // Clear existing products
  console.log('🧹 Clearing existing products...');
  await dataSource.query('DELETE FROM product_media');
  await dataSource.query('DELETE FROM product_translations');
  await dataSource.query('DELETE FROM cart_items');
  await dataSource.query('DELETE FROM order_items');
  await dataSource.query('DELETE FROM products');

  // Insert products
  for (const row of validRows) {
    const sku = row['S No'] || `product-${Date.now()}`;
    const title = row.Title.trim();
    const description = row.Description.trim();
    const price = row.Price || 0;
    const weight = row.Weight || 0;
    const diameter = row.Diameter || null;
    const note = row.Note?.toUpperCase() || '';
    const gamme = row.Gamme?.toLowerCase() || '';
    
    // Map note to chakra
    const chakra = NOTE_TO_CHAKRA[note] || null;
    
    // Map gamme to type
    const typeSlug = GAMME_TO_TYPE[gamme] || 'plain';
    
    // Create slug from title
    const slug = slugify(title);
    
    // Build metadata object with all extra fields
    const metadata = {
      sNo: row['S No'],
      gamme: row.Gamme,
      typeGrave: row['Type Gravé'],
      note: row.Note,
      frequency: row.Frequency || 0,
      diameterRange: row['Diameter Range'],
      ratio: row.Ratio || 0,
      photoUpdated: row['Photo Updated'],
      accessories: row.Accessories,
    };

    console.log(`➕ Adding product: ${sku} - ${title.substring(0, 50)}...`);

    // Insert product
    const productResult = await dataSource.query(`
      INSERT INTO products (
        sku, slug, "categorySlug", "typeSlug", chakra, price,
        "stockQuantity", "weightKg", "diameterCm", metadata,
        featured, "isActive", "createdAt", "updatedAt"
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, NOW(), NOW())
      RETURNING id`,
      [
        sku,
        slug,
        'bowls', // categorySlug - all products are bowls
        typeSlug,
        chakra,
        price,
        1, // default stock quantity
        weight / 1000, // convert grams to kg
        diameter,
        JSON.stringify(metadata),
        false, // featured
        true, // isActive
      ]
    );

    const productId = productResult[0].id;

    // Create short description (first 200 chars)
    const shortDescription = description.substring(0, 200) + (description.length > 200 ? '...' : '');

    // Insert translations for all 3 languages (using French text for now)
    for (const lang of ['fr', 'en', 'de']) {
      await dataSource.query(`
        INSERT INTO product_translations (
          "productId", language, title, description, "shortDescription"
        ) VALUES ($1, $2, $3, $4, $5)`,
        [productId, lang, title, description, shortDescription]
      );
    }

    console.log(`  ✓ Product ${sku} inserted with ID: ${productId}`);
  }

  console.log('\n🎉 Product seeding completed!');
  console.log(`📈 Total products seeded: ${validRows.length}`);

  await app.close();
}

seed().catch(err => {
  console.error('❌ Seeding failed:', err);
  process.exit(1);
});
```

## Files Modified

### 2. `package.json`

Added new npm script in the `"scripts"` section:

```json
"seed:products": "ts-node -r tsconfig-paths/register src/seeds/seed-products.ts"
```

## Dependencies Required

The script uses the `xlsx` package. If not installed:

```bash
npm install xlsx
```

## Database Schema Requirements

### Products Table

The script expects these columns in the `products` table:

| Column | Type | Notes |
|--------|------|-------|
| id | UUID | Auto-generated |
| sku | VARCHAR | Product SKU from xlsx "S No" |
| slug | VARCHAR | URL-friendly slug from title |
| categorySlug | VARCHAR | Always "bowls" |
| typeSlug | VARCHAR | full_moon, engraved, or plain |
| chakra | ENUM | root, sacral, solar, heart, throat, third, crown (nullable) |
| price | DECIMAL | From xlsx Price column |
| stockQuantity | INTEGER | Default 1 |
| weightKg | DECIMAL | From xlsx Weight (converted g→kg) |
| diameterCm | DECIMAL | From xlsx Diameter |
| metadata | JSONB | Contains: sNo, gamme, typeGrave, note, frequency, diameterRange, ratio, photoUpdated, accessories |
| featured | BOOLEAN | Default false |
| isActive | BOOLEAN | Default true |
| createdAt | TIMESTAMP | Auto-set |
| updatedAt | TIMESTAMP | Auto-set |

### Product Translations Table

| Column | Type | Notes |
|--------|------|-------|
| productId | UUID | Foreign key to products |
| language | VARCHAR | 'fr', 'en', or 'de' |
| title | VARCHAR | Product title |
| description | TEXT | Full description |
| shortDescription | TEXT | First 200 chars of description |

## Data Mappings

### Note → Chakra
- DO → root
- RE → sacral  
- MI → solar
- FA → heart
- SOL → throat
- LA → third
- SI → crown

### Gamme → Type Slug
- Full Moon → full_moon
- gravé → engraved
- naturel → plain

## Running the Script

```bash
npm run seed:products
```

## What the Script Does

1. Connects to the database using NestJS AppModule
2. Reads `data/Bowl list.xlsx` from the backend data directory
3. Filters to only rows with both Title and Description
4. Clears existing data from: product_media, product_translations, cart_items, order_items, products
5. For each valid row:
   - Creates a product record with mapped chakra and type
   - Creates 3 translation records (fr, en, de) with the French text
   - Stores all xlsx columns in metadata JSONB field
6. Reports success/failure

## Troubleshooting

### Common Issues

1. **xlsx not found**: Run `npm install xlsx`

2. **File not found**: Ensure `data/Bowl list.xlsx` is in the backend data directory

3. **Column mismatch**: The product entity may have different column names. Check the entity definition in `src/products/entities/product.entity.ts`

4. **Enum values**: If chakra enum doesn't have the expected values, update the Product entity or the NOTE_TO_CHAKRA mapping

5. **Foreign key constraints**: The script clears related tables first to avoid constraint violations
