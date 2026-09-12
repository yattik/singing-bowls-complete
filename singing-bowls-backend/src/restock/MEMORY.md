# restock — Memory

**Responsibility:** "Notify me when back in stock" requests for out-of-stock products.
Records the request and emails the admin — with a per-(product, email) cooldown so
repeat clicks on the same bowl don't spam the inbox, while requests for *different*
bowls are never throttled.

**Key files:**
- `restock.controller.ts` — `POST /restock/request` (`@HttpCode(200)`), guarded by
  `OptionalJwtAuthGuard`. Body is `RequestRestockDto` (`productId` UUID, optional
  `email`). If the caller is signed in, `req.user.email` is used automatically
  (true one-click restock request); guests must send `email` in the body. 400 if
  neither is available.
- `restock.service.ts` — `RestockService.requestRestock(productId, email, userId?)`:
  1. Loads the product; if `stockQuantity > 0` returns `{ success: true,
     alreadyInStock: true }` (nothing to notify about) without touching the DB.
  2. Looks up the existing `RestockRequest` row for `(productId, email)`. If one
     exists and `updatedAt` is within `RESTOCK_REQUEST_COOLDOWN_HOURS` (default 24),
     bumps `requestCount`/`lastNotificationSent = false` and returns `{ success: true,
     alreadyRequested: true }` — **no email is sent** (the spam guardrail).
  3. Otherwise creates/updates the row (`requestCount`, `updatedAt` bumped either way)
     and calls `EmailService.sendRestockRequestEmail(title, sku, email)`, best-effort
     (failure is logged, not thrown — the request is already recorded).
- `restock.module.ts` — imports `TypeOrmModule.forFeature([RestockRequest, Product])`
  + `EmailModule`.
- `entities/restock-request.entity.ts` — `RestockRequest` (table `restock_requests`):
  `productId` (FK → `products`, cascade delete), `email`, `userId` (FK → `users`,
  nullable, `SET NULL` on delete), `requestCount`, `lastNotificationSent`,
  `createdAt`/`updatedAt`. **Unique index on `(productId, email)`** — one row per pair;
  `updatedAt` doubles as the cooldown clock.
- `dto/request-restock.dto.ts` — `RequestRestockDto`.

**Contracts / data:** `POST /restock/request` → `{ success: boolean, alreadyInStock?:
boolean, alreadyRequested?: boolean }`. The frontend maps these flags to localized
copy — it does **not** display any raw message string from this endpoint.

**Conventions & gotchas:**
- **The cooldown is scoped to `(productId, email)`, not just `email`.** This is the
  guardrail the feature was built for: it stops a shopper from spamming the admin by
  repeatedly clicking restock on the *same* bowl, but a request for a *different* bowl
  is always a different row and always sends — never blocked by unrelated requests.
- No CAPTCHA on this endpoint (unlike `contact`/`newsletter`) — the per-pair cooldown
  plus the global `ThrottlerGuard` (IP-based) were judged sufficient for a low-value,
  low-abuse-incentive action; add `CaptchaModule` here too if abuse is observed.
- Email is best-effort/non-blocking, matching every other transactional send in this
  app — a failed send never surfaces as an API error since the request is already
  durably recorded.
- **Schema change:** `restock_requests` is a new table — see
  `migrations/create-restock-requests-table.sql` (idempotent `CREATE TABLE IF NOT
  EXISTS`). Must be applied to the production DB manually (schema `synchronize` is off
  in prod) — see steering `tech.md` → "The site is LIVE".
  **Applied to production on 2026-09-12** (table + unique index + both FKs verified
  against the entity). Re-running the SQL is a no-op.
- **Deploy skew is the failure mode to check first.** The storefront frontend shipped
  this feature (manual S3/CloudFront deploy) while the Render backend was still built
  from a fork synced *before* commit `747fefb`, so the live API had no `/restock`
  route at all: `POST /api/v1/restock/request` → 404 `Cannot POST`. The frontend's
  `catchError` collapses any HTTP failure into `{ success: false }`, so the shopper
  only ever saw the generic `PRODUCTS.RESTOCK.ERROR` toast. When this feature "gives an
  error" in prod, probe the route first:
  `curl -s -o /dev/null -w '%{http_code}' -X POST "$API/restock/request" -H 'Content-Type: application/json' -d '{}'`
  — expect **400** (route present, validation rejects the empty body); a **404** means
  the backend build predates the module and the deployment fork needs syncing.
- Config: `RESTOCK_REQUEST_COOLDOWN_HOURS` (default 24). `ADMIN_EMAIL` fallback is now
  **`info@aumvibrations.com`** (was `contact@…`, which doesn't receive mail).
- **No automatic customer email on restock.** When a product's stock returns, the shop
  does **not** email the waiting customers — by product-owner decision. The recorded
  demand is instead surfaced in the **admin panel** for manual follow-up. The customer
  only ever gets the on-page "we'll email you" confirmation (i18n `PRODUCTS.RESTOCK.*`,
  now product-agnostic — says "product", not "bowl").
- **Admin visibility:** the `restock_requests` table is read (grouped by product) by
  `AdminService.getRestockRequests()` → `GET /api/v1/admin/restock-requests`, shown on the
  admin panel's "Restock requests" page (`Singing bowls website/src/app/admin/admin-restock-requests/`).
  `AdminModule` registers `RestockRequest` in its own `TypeOrmModule.forFeature`.

**Depends on:** `EmailService` (`../email/`), `Product` entity (`../products/`),
`OptionalJwtAuthGuard` (`../auth/guards/`).
**Used by:** storefront product detail page (out-of-stock CTA); the admin panel
(`GET /admin/restock-requests`, read-only demand view — see `../admin/`).

**Related:** `../email/MEMORY.md`, `../contact/MEMORY.md` (closest sibling pattern),
`../products/MEMORY.md`.
