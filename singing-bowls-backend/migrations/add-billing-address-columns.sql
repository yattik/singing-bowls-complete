-- Migration: Add billing address columns to orders table
-- Run this against your database to add billing address support

ALTER TABLE orders ADD COLUMN IF NOT EXISTS "billingFullName" VARCHAR(200);
ALTER TABLE orders ADD COLUMN IF NOT EXISTS "billingEmail" VARCHAR(255);
ALTER TABLE orders ADD COLUMN IF NOT EXISTS "billingPhone" VARCHAR(20);
ALTER TABLE orders ADD COLUMN IF NOT EXISTS "billingAddressLine1" VARCHAR(500);
ALTER TABLE orders ADD COLUMN IF NOT EXISTS "billingAddressLine2" VARCHAR(500);
ALTER TABLE orders ADD COLUMN IF NOT EXISTS "billingCity" VARCHAR(100);
ALTER TABLE orders ADD COLUMN IF NOT EXISTS "billingState" VARCHAR(100);
ALTER TABLE orders ADD COLUMN IF NOT EXISTS "billingPostalCode" VARCHAR(20);
ALTER TABLE orders ADD COLUMN IF NOT EXISTS "billingCountry" VARCHAR(2);
