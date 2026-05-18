// Helper script to run featured products seed with NODE_ENV=production
const path = require('path');

process.env.NODE_ENV = 'production';
require('ts-node').register({ transpileOnly: true, require: ['tsconfig-paths/register'] });
require(path.join(__dirname, '..', 'src', 'seeds', 'seed-featured-products.ts'));
