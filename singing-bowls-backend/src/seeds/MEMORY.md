# seeds — Memory

**Responsibility:** One-off database seed scripts, run via npm (each boots a Nest
application context and writes directly through TypeORM/`DataSource`).

**Key files & commands:**
- `seed-products.ts` — `npm run seed:products`. **Destructive reseed**: clears
  `product_media`, `product_translations`, `cart_items`, `order_items`,
  `featured_products`, `products`, then imports from `data/Bowl list.xlsx` **and** scans
  `../../../Singing bowls website/src/assets/Bowls data/` for per-product media folders.
- `backfill-accessory-media.ts` — `npm run backfill:accessory-media`. **Non-destructive**
  update: inserts missing `product_media` rows for `typeSlug='accessories'` products by
  matching each accessory's `sku` to its `Bowls data/<folder>` by exact normalized name.
  Idempotent (matches on `productId`+`url`). Needs the frontend `assets/Bowls data/` folder
  present, so run it from the monorepo checkout — not inside the backend-only container.
  Wrapper `scripts/run-backfill-accessory-media.js` runs it with `NODE_ENV=production`
  (quiet logs + no schema sync) for safe runs against a remote DB.
- `seed-featured-products.ts` — `npm run seed:featured`. Populates the `featured_products`
  table.
- `seed-admin-user.ts` — `npm run seed:admin`. Upserts a **test** admin
  (`admin.test@aumshop.local`, password `AdminTest@12345`) — local/dev only, not for prod.
- `seed-test-user.ts` — `npm run seed:test-user`. Upserts a test customer.
- `reset-orders.ts` — `npm run reset:orders`. **Destructive, order-only reset** for
  wiping test orders so the store starts from zero. Deletes all `orders` (cascades to
  `order_items` + `payments`) and clears `discount_code_usages`. **DRY RUN by default** —
  prints row counts and deletes nothing unless confirmed with `CONFIRM=RESET` (env) or
  `--confirm`; all deletes run in one transaction. Leaves `store_credit_transactions` and
  `users.storeCreditBalance` untouched (only reports the order-linked ledger count).
  Wrapper `scripts/run-reset-orders-prod.js` (`npm run reset:orders:prod`) runs it against
  PRODUCTION using `.env.prod-backfill` + `NODE_ENV=production` (no schema sync).
- Repo-root JS wrappers (`run-seed.js`, `run-seed-featured.js`, `run-seed-test-user.js`)
  exist for convenience.

**How product seeding maps data (seed-products.ts):**
- Musical note → chakra (`DO→root … SI→crown`); `gamme` → `typeSlug`
  (`full_moon`/`engraved`/`plain`). `typeSlug` → `categorySlug` is **imported** from
  `../products/taxonomy.constants.ts` (`TYPE_TO_CATEGORY`), so a taxonomy rename doesn't need a
  seed edit; accessories are still inserted directly as `bowls` / `accessories`.
- Builds **fr/en** translations from structured fields (`de` falls back to `en`); French
  keeps the authentic Excel copy, English is generated.
- Media URLs are stored **relative** as `assets/Bowls data/<folder>/<file>` — at read time
  `products.service.resolveMediaUrl` rewrites them to `MEDIA_BASE_URL` (S3) in prod.
- Folder/SKU matching is fuzzy for **bowls** (handles trailing diameter + code typos);
  **accessories** match their media folder by an **exact** normalized SKU lookup
  (e.g. `Baton simple`, `Coussin anneau 20 cm`) so cushion sizes can't cross-match.
  Both bowls and accessories seed `product_media` from the scanned folders.

**Conventions & gotchas:**
- `seed:products` **wipes** catalogue + cart/order item rows — never run against prod data.
- Requires a configured DB (`.env`) and, for products, the Excel file + the frontend
  `assets/Bowls data/` media folders to be present.
- Seeded media depends on the frontend asset folder path being intact relative to backend.

**Depends on:** `AppModule`/`DataSource`, `xlsx`, bcrypt (admin/test users), filesystem.
**Used by:** developers/CI bootstrapping a database.

**Related:** `../products/MEMORY.md`, `../featured-products/MEMORY.md`,
`SEED_SCRIPT_CHANGES.md`, steering `tech.md`.
