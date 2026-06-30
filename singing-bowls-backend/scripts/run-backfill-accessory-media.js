// Helper to run the accessory-media backfill with NODE_ENV=production.
//
// Using NODE_ENV=production keeps TypeORM logging quiet AND disables schema
// auto-sync (synchronize is only forced on in development), so this is the safe
// way to run the backfill against a remote/production database. The target DB is
// still chosen by your DB_* env vars — point them at the database you want to update.
const path = require('path');

process.env.NODE_ENV = 'production';
require('ts-node').register({ transpileOnly: true, require: ['tsconfig-paths/register'] });
require(path.join(__dirname, '..', 'src', 'seeds', 'backfill-accessory-media.ts'));
