// ============================================================
//  Reset (delete) ALL orders against PRODUCTION.
// ============================================================
//
// What it does:
//   - reads your production database connection from `.env.prod-backfill`
//     (the same file used by the accessory-media prod backfill)
//   - forces NODE_ENV=production, so the database SCHEMA is never auto-modified
//   - deletes all orders (cascading to order_items + payments) and clears
//     discount_code_usages. Store-credit balances are left untouched.
//
// SAFETY:
//   - This is a DRY RUN unless you confirm. To actually delete, set CONFIRM=RESET:
//         CONFIRM=RESET npm run reset:orders:prod
//   - Your normal `.env` is left alone: the values loaded here take precedence,
//     so this run targets production while everyday commands still use local dev.
//
// THIS PERMANENTLY DELETES PRODUCTION ORDER DATA. There is no undo. Only run it
// when you intend to wipe test orders so the live store starts from zero.
const path = require('path');

// 1. Force production mode (quiet logs + no schema auto-sync).
process.env.NODE_ENV = 'production';

// 2. Load the production DB connection BEFORE the app boots, so it wins over .env.
const prodEnvPath = path.join(__dirname, '..', '.env.prod-backfill');
const loaded = require('dotenv').config({ path: prodEnvPath });

if (loaded.error) {
  console.error(
    '\n❌ Could not find singing-bowls-backend/.env.prod-backfill.\n' +
      '   Create it and fill in your production database details\n' +
      '   (get them from Render -> your backend service -> Environment):\n' +
      '       DB_HOST=...\n' +
      '       DB_PORT=5432\n' +
      '       DB_USERNAME=...\n' +
      '       DB_PASSWORD=...\n' +
      '       DB_NAME=...\n' +
      '       DB_SSL=true\n',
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

console.log(`\n🔌 Target database host: ${process.env.DB_HOST}`);
console.log('   (production mode, schema changes disabled)');
if (process.env.CONFIRM !== 'RESET' && !process.argv.includes('--confirm')) {
  console.log('   No CONFIRM=RESET set — this will be a DRY RUN (no deletes).');
}

// 4. Run the reset.
require('ts-node').register({ transpileOnly: true, require: ['tsconfig-paths/register'] });
require(path.join(__dirname, '..', 'src', 'seeds', 'reset-orders.ts'));
