// Helper script to run seed with NODE_ENV=production to avoid verbose TypeORM logging
const path = require('path');

process.env.NODE_ENV = 'production';
require('ts-node').register({ transpileOnly: true, require: ['tsconfig-paths/register'] });
require(path.join(__dirname, '..', 'src', 'seeds', 'seed-products.ts'));
