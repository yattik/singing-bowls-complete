// ============================================================
//  Run the ADDITIVE new-product import against PRODUCTION.
// ============================================================
//
// What it does:
//   - reads your production database connection from `.env.prod-backfill`
//   - forces NODE_ENV=production, so the database SCHEMA is never auto-modified
//   - inserts only products whose SKU is not already present (safe to re-run)
//
// What it does NOT do: no deletes, no updates, no schema changes. The existing
// catalogue, carts and order history are untouched.
//
// DRY RUN BY DEFAULT. Nothing is written unless you pass --confirm:
//   npm run import:new-products:prod              # preview against prod
//   npm run import:new-products:prod -- --confirm # actually insert
//
// Your normal `.env` is left alone: the values loaded here take precedence,
// so this run targets production while everyday commands still use local dev.
const path = require('path');

// 1. Force production mode (quiet logs + no schema auto-sync).
process.env.NODE_ENV = 'production';

// 2. Load the production DB connection BEFORE the app boots, so it wins over .env.
const prodEnvPath = path.join(__dirname, '..', '.env.prod-backfill');
const loaded = require('dotenv').config({ path: prodEnvPath });

if (loaded.error) {
  console.error(
    '\n❌ Could not find singing-bowls-backend/.env.prod-backfill.\n' +
      '   Create it (copy the template) and fill in your production database details.\n',
  );
  process.exit(1);
}

// 3. Refuse to run until the placeholders have actually been replaced.
const required = ['DB_HOST', 'DB_USERNAME', 'DB_PASSWORD', 'DB_NAME'];
const stillBlank = required.filter(
  (key) => !process.env[key] || process.env[key].includes('PASTE_'),
);

if (stillBlank.length > 0) {
  console.error(
    '\n❌ Please fill in these values in singing-bowls-backend/.env.prod-backfill first:\n' +
      `   ${stillBlank.join(', ')}\n` +
      '   (get them from Render -> your backend service -> Environment)\n',
  );
  process.exit(1);
}

const confirmed = process.argv.includes('--confirm') || process.env.CONFIRM === 'IMPORT';

console.log(`\n🔌 Target database host: ${process.env.DB_HOST}`);
console.log('   (production mode, schema changes disabled)');
console.log(`   ${confirmed ? '⚠ WRITE MODE — products will be inserted' : 'DRY RUN — nothing will be written'}\n`);

// 4. Run the import. Forward --confirm through to the script.
if (confirmed && !process.argv.includes('--confirm')) {
  process.argv.push('--confirm');
}

require('ts-node').register({ transpileOnly: true, require: ['tsconfig-paths/register'] });
require(path.join(__dirname, '..', 'src', 'seeds', 'import-new-products.ts'));
