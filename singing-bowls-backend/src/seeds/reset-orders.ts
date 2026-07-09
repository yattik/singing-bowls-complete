import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { DataSource } from 'typeorm';

/**
 * Reset (delete) all orders — for wiping test orders so the store starts from zero.
 *
 * Scope of the reset:
 *   - `orders`               -> deleted (this is the goal)
 *   - `order_items`          -> deleted automatically (FK `onDelete: CASCADE`)
 *   - `payments`             -> deleted automatically (FK `onDelete: CASCADE`)
 *   - `discount_code_usages` -> deleted (each row is tied to an order being removed;
 *                               this also resets per-user / global discount usage limits)
 *
 * Intentionally NOT touched (store credit is money, not order data):
 *   - `store_credit_transactions` and `users.storeCreditBalance` are left as-is.
 *     The count of order-linked ledger rows is reported so you know they exist.
 *     If a test order applied store credit, that balance is NOT auto-restored here.
 *
 * Safety:
 *   - DRY RUN by default: it prints the counts and deletes nothing.
 *   - It only deletes when you explicitly confirm with either:
 *         CONFIRM=RESET   (env var)   e.g.  CONFIRM=RESET npm run reset:orders
 *      or the  --confirm  CLI flag    e.g.  npm run reset:orders -- --confirm
 *   - All deletes run inside a single transaction (all-or-nothing).
 *
 * Run against PRODUCTION via the wrapper (uses .env.prod-backfill + NODE_ENV=production):
 *      CONFIRM=RESET npm run reset:orders:prod
 */

const CONFIRMED =
  process.argv.includes('--confirm') || process.env.CONFIRM === 'RESET';

async function countRows(dataSource: DataSource): Promise<{
  orders: number;
  orderItems: number;
  payments: number;
  discountUsages: number;
  storeCreditOrderRows: number;
}> {
  const one = async (sql: string): Promise<number> => {
    const rows = await dataSource.query(sql);
    return Number(rows?.[0]?.count ?? 0);
  };

  return {
    orders: await one(`SELECT COUNT(*)::int AS count FROM orders`),
    orderItems: await one(`SELECT COUNT(*)::int AS count FROM order_items`),
    payments: await one(`SELECT COUNT(*)::int AS count FROM payments`),
    discountUsages: await one(
      `SELECT COUNT(*)::int AS count FROM discount_code_usages`,
    ),
    storeCreditOrderRows: await one(
      `SELECT COUNT(*)::int AS count FROM store_credit_transactions WHERE "orderId" IS NOT NULL`,
    ),
  };
}

async function resetOrders() {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });
  const dataSource = app.get(DataSource);

  console.log('\n🧾 Order reset — current row counts:');
  const before = await countRows(dataSource);
  console.log(`   orders ................ ${before.orders}`);
  console.log(`   order_items ........... ${before.orderItems}  (cascade)`);
  console.log(`   payments .............. ${before.payments}  (cascade)`);
  console.log(`   discount_code_usages .. ${before.discountUsages}  (cleared)`);
  console.log(
    `   store_credit_transactions linked to an order .. ${before.storeCreditOrderRows}  (left untouched)`,
  );

  if (before.orders === 0) {
    console.log('\n✅ No orders in the database — nothing to reset.');
    await app.close();
    return;
  }

  if (!CONFIRMED) {
    console.log(
      '\n🔒 DRY RUN — nothing was deleted.\n' +
        '   To actually delete the rows above, re-run with confirmation:\n' +
        '       CONFIRM=RESET npm run reset:orders          (targets your .env DB)\n' +
        '       CONFIRM=RESET npm run reset:orders:prod     (targets .env.prod-backfill DB)\n',
    );
    await app.close();
    return;
  }

  console.log('\n⚠️  CONFIRM detected — deleting all orders in a transaction...');

  await dataSource.transaction(async (manager) => {
    // Clear discount usages first (no FK to orders; would otherwise dangle and
    // keep discount codes counted as "used").
    await manager.query(`DELETE FROM discount_code_usages`);
    // Deleting orders cascades to order_items and payments via their FKs.
    await manager.query(`DELETE FROM orders`);
  });

  const after = await countRows(dataSource);
  console.log('\n🎉 Reset complete — row counts now:');
  console.log(`   orders ................ ${after.orders}`);
  console.log(`   order_items ........... ${after.orderItems}`);
  console.log(`   payments .............. ${after.payments}`);
  console.log(`   discount_code_usages .. ${after.discountUsages}`);

  if (after.orders !== 0 || after.orderItems !== 0 || after.payments !== 0) {
    throw new Error(
      'Order rows still present after reset — expected 0. Check the output above.',
    );
  }

  if (before.storeCreditOrderRows > 0) {
    console.log(
      `\nℹ️  Note: ${before.storeCreditOrderRows} store-credit ledger row(s) referenced ` +
        'the deleted orders and were left in place. Store-credit balances were NOT changed. ' +
        'Ask if you also want store credit reset.',
    );
  }

  await app.close();
}

resetOrders()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('❌ Order reset failed:', error);
    process.exit(1);
  });
