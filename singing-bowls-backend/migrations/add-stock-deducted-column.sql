-- Track whether an order is currently consuming product stock.
-- New checkout flow only deducts stock after payment succeeds.
ALTER TABLE orders
ADD COLUMN IF NOT EXISTS "stockDeducted" boolean NOT NULL DEFAULT false;

-- Old pending/failed/cancelled/refunded orders may have deducted stock during order creation.
-- Return that stock once so unpaid orders do not keep bowls marked out of stock.
UPDATE products p
SET "stockQuantity" = p."stockQuantity" + restored.quantity
FROM (
  SELECT oi."productId", SUM(oi.quantity)::int AS quantity
  FROM order_items oi
  INNER JOIN orders o ON o.id = oi."orderId"
  WHERE o.status IN ('pending', 'payment_failed', 'cancelled', 'refunded')
    AND COALESCE(o."stockRestored", false) = false
  GROUP BY oi."productId"
) restored
WHERE p.id = restored."productId";

UPDATE orders
SET "stockRestored" = true,
    "stockDeducted" = false
WHERE status IN ('pending', 'payment_failed', 'cancelled', 'refunded')
  AND COALESCE("stockRestored", false) = false;

-- Paid/fulfillment orders created before this migration already consumed stock.
UPDATE orders
SET "stockDeducted" = true
WHERE status IN ('paid', 'processing', 'shipped', 'delivered')
  AND COALESCE("stockRestored", false) = false;