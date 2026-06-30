// ============================================================
//  Run the accessory-photo backfill against PRODUCTION.
// ============================================================
//
// What it does:
//   - reads your production database connection from `.env.prod-backfill`
//   - forces NODE_ENV=production, so the database SCHEMA is never auto-modified
//   - adds the missing accessory photo links (safe to run more than once)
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

console.log(`\n🔌 Target database host: ${process.env.DB_HOST}`);
console.log('   (production mode, schema changes disabled)\n');

// 4. Run the backfill.
require('ts-node').register({ transpileOnly: true, require: ['tsconfig-paths/register'] });
require(path.join(__dirname, '..', 'src', 'seeds', 'backfill-accessory-media.ts'));
