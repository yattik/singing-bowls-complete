-- Migration: create restock_requests table
-- Backs the "notify me when back in stock" feature (src/restock/).
-- One row per (productId, email); repeat requests UPDATE the existing row
-- (bumping updatedAt/requestCount) instead of inserting a new one, so this
-- table is also the per-product/email cooldown ledger the app checks before
-- sending another notification email to the admin.
--
-- Idempotent — safe to re-run.

CREATE TABLE IF NOT EXISTS restock_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    "productId" UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    email VARCHAR(255) NOT NULL,
    "userId" UUID NULL REFERENCES users(id) ON DELETE SET NULL,
    "requestCount" INTEGER NOT NULL DEFAULT 1,
    "lastNotificationSent" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
    "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS "IDX_restock_requests_productId_email"
    ON restock_requests ("productId", email);
