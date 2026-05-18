-- Migration: Add stockRestored column to orders table
-- This column tracks whether stock has been restored after order cancellation/failure
-- The idempotency check prevents double-restoration from webhook retries

-- Add the column with a default value of false
ALTER TABLE orders ADD COLUMN IF NOT EXISTS "stockRestored" BOOLEAN DEFAULT false;

-- Update existing orders based on their status:
-- - Cancelled orders: assume stock was already restored
-- - Payment failed orders: assume stock was already restored  
-- - Refunded orders: assume stock was already restored
-- - Pending/Paid/Processing/Shipped/Delivered orders: stock should NOT be marked as restored
UPDATE orders 
SET "stockRestored" = true 
WHERE status IN ('cancelled', 'payment_failed', 'refunded');

-- Add NOT NULL constraint after setting defaults
ALTER TABLE orders ALTER COLUMN "stockRestored" SET NOT NULL;
