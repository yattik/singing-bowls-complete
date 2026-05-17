import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { DataSource } from 'typeorm';

/**
 * Seeds the featured_products table with 8 random products
 * from the main products table.
 */
async function seedFeaturedProducts() {
  console.log('🌟 Starting featured products seeding...');

  const app = await NestFactory.createApplicationContext(AppModule);
  const dataSource = app.get(DataSource);

  // Clear existing featured products
  console.log('🧹 Clearing existing featured products...');
  await dataSource.query('DELETE FROM featured_products');

  // Pick 8 random active products
  const randomProducts = await dataSource.query(`
    SELECT id FROM products
    WHERE "isActive" = true AND "deletedAt" IS NULL
    ORDER BY RANDOM()
    LIMIT 8
  `);

  if (randomProducts.length === 0) {
    console.log('⚠️  No products found in the database. Run the main product seed first.');
    await app.close();
    return;
  }

  console.log(`📦 Found ${randomProducts.length} random products to feature`);

  for (let i = 0; i < randomProducts.length; i++) {
    const product = randomProducts[i];
    await dataSource.query(
      `INSERT INTO featured_products ("productId", "displayOrder", "isActive", "createdAt")
       VALUES ($1, $2, true, NOW())`,
      [product.id, i + 1],
    );
    console.log(`  ✓ Featured product #${i + 1}: ${product.id}`);
  }

  console.log(`\n🎉 Featured products seeding completed! (${randomProducts.length} products)`);
  await app.close();
}

seedFeaturedProducts()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('❌ Featured products seeding failed:', error);
    process.exit(1);
  });
