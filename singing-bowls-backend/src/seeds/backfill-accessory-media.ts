import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { DataSource } from 'typeorm';
import * as path from 'path';
import * as fs from 'fs';

/**
 * Non-destructive backfill of accessory product media.
 *
 * The original product seed only seeded `product_media` for bowls, so accessories
 * (batons, coussins, mailloches) ended up with no images. `npm run seed:products`
 * now fixes this too, but it is DESTRUCTIVE (it wipes the catalogue plus cart/order/
 * featured rows). This script instead updates an EXISTING catalogue in place:
 *
 *   - it only touches products with `typeSlug = 'accessories'`,
 *   - it matches each accessory to its media folder by an exact (normalized) SKU,
 *   - it inserts media rows that are missing (matched by productId + url),
 *   - it is idempotent: re-running it inserts nothing new.
 *
 * Media URLs are stored exactly like the seed (`assets/Bowls data/<folder>/<file>`),
 * so `ProductsService.resolveMediaUrl` rewrites them to `MEDIA_BASE_URL` in prod when
 * that is configured, and serves them from the frontend assets otherwise.
 */

const MEDIA_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp', '.mp3', '.mp4', '.wav'];

function classifyMediaFile(filename: string): 'image' | 'audio' | 'video' {
  const ext = path.extname(filename).toLowerCase();
  if (['.mp3', '.wav', '.ogg', '.flac'].includes(ext)) return 'audio';
  if (['.mp4', '.webm', '.mov', '.avi'].includes(ext)) return 'video';
  return 'image';
}

/**
 * Scan the frontend `Bowls data` folder, returning only the ACCESSORY folders
 * (everything that is not a `bol ...` bowl folder), keyed by normalized folder name.
 */
function scanAccessoryFolders(
  bowlsDataPath: string,
): Map<string, { folder: string; files: string[] }> {
  const map = new Map<string, { folder: string; files: string[] }>();
  if (!fs.existsSync(bowlsDataPath)) {
    console.warn(`⚠ Bowls data folder not found: ${bowlsDataPath}`);
    return map;
  }

  const dirs = fs
    .readdirSync(bowlsDataPath, { withFileTypes: true })
    .filter((d) => d.isDirectory());

  for (const dir of dirs) {
    const normalized = dir.name.toLowerCase().trim();
    if (normalized.startsWith('bol ')) continue; // bowls are handled by seed:products
    const files = fs
      .readdirSync(path.join(bowlsDataPath, dir.name))
      .filter((f) => MEDIA_EXTENSIONS.includes(path.extname(f).toLowerCase()))
      .sort();
    if (files.length > 0) {
      map.set(normalized, { folder: dir.name, files });
    }
  }

  return map;
}

async function backfillAccessoryMedia() {
  console.log('🌱 Backfilling accessory media (non-destructive)...');

  const app = await NestFactory.createApplicationContext(AppModule);
  const dataSource = app.get(DataSource);

  const bowlsDataPath = path.join(
    __dirname,
    '../../../Singing bowls website/src/assets/Bowls data',
  );
  const folderMap = scanAccessoryFolders(bowlsDataPath);
  console.log(`📂 Found ${folderMap.size} accessory media folders`);

  const accessories: Array<{ id: string; sku: string }> = await dataSource.query(
    `SELECT id, sku FROM products
     WHERE "typeSlug" = 'accessories' AND "deletedAt" IS NULL`,
  );
  console.log(`🎋 Found ${accessories.length} accessory products in DB`);

  let insertedRows = 0;
  let skippedExisting = 0;
  let withoutFolder = 0;

  for (const acc of accessories) {
    const key = (acc.sku || '').toLowerCase().trim();
    const folder = folderMap.get(key);
    if (!folder) {
      console.log(`  – No media folder for "${acc.sku}" (skipped)`);
      withoutFolder++;
      continue;
    }

    // Count existing images: only assign a primary if the product has none yet,
    // and start new image display orders after any already present.
    const existingImageRows = await dataSource.query(
      `SELECT COUNT(*)::int AS count FROM product_media
       WHERE "productId" = $1 AND "mediaType" = 'image'`,
      [acc.id],
    );
    const existingImageCount = Number(existingImageRows[0]?.count ?? 0);
    let imageOrder = existingImageCount + 1;
    let hasPrimary = existingImageCount > 0;
    let audioOrder = 1;
    let videoOrder = 1;

    let insertedForProduct = 0;
    for (const file of folder.files) {
      const url = `assets/Bowls data/${folder.folder}/${file}`;

      // Idempotency: skip a file we have already recorded for this product.
      const existingUrlRows = await dataSource.query(
        `SELECT COUNT(*)::int AS count FROM product_media
         WHERE "productId" = $1 AND url = $2`,
        [acc.id, url],
      );
      if (Number(existingUrlRows[0]?.count ?? 0) > 0) {
        skippedExisting++;
        continue;
      }

      const mediaType = classifyMediaFile(file);
      let displayOrder: number;
      let isPrimary = false;
      if (mediaType === 'image') {
        isPrimary = !hasPrimary;
        if (isPrimary) hasPrimary = true;
        displayOrder = imageOrder++;
      } else if (mediaType === 'audio') {
        displayOrder = audioOrder++;
      } else {
        displayOrder = videoOrder++;
      }

      await dataSource.query(
        `INSERT INTO product_media
           ("productId", "mediaType", url, "altText", "displayOrder", "isPrimary")
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          acc.id,
          mediaType,
          url,
          `${acc.sku} - ${mediaType} ${displayOrder}`,
          displayOrder,
          isPrimary,
        ],
      );
      insertedRows++;
      insertedForProduct++;
    }

    if (insertedForProduct > 0) {
      console.log(`  ✓ ${acc.sku}: +${insertedForProduct} media from "${folder.folder}"`);
    } else {
      console.log(`  = ${acc.sku}: already up to date`);
    }
  }

  console.log(
    `\n🎉 Backfill complete. Inserted ${insertedRows} media row(s), ` +
      `skipped ${skippedExisting} existing, ${withoutFolder} accessory(ies) without a folder.`,
  );

  await app.close();
}

backfillAccessoryMedia()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('❌ Accessory media backfill failed:', error);
    process.exit(1);
  });
