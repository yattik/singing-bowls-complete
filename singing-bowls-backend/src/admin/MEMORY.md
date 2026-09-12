# admin — Memory

**Responsibility:** Admin-only API: dashboard statistics, full product CRUD (incl.
translations + media + featured sync), and order administration. Also auto-promotes
configured admin emails on startup.

**Key files:**
- `admin.controller.ts` — `/admin`, guarded by **`JwtAuthGuard` + `AdminGuard`**:
  `GET dashboard`; `GET users` (registered-user list; filter: page/limit/search),
  `GET users/marketing-emails` (all newsletter opt-in addresses for copy-to-clipboard);
  `GET restock-requests` ("notify me when back in stock" demand, grouped by product);
  orders `GET orders` (filter: page/limit/status/search/date),
  `GET orders/:id`, `PATCH orders/:id/status` (delegates to `OrdersService.updateStatus`);
  products `GET products` (includes inactive), `GET products/:id`, `POST products`,
  `PATCH products/:id`, `DELETE products/:id` (soft delete),
  `PATCH products/:id/toggle-featured`, `PATCH products/:id/toggle-active`;
  media `POST media` (multipart `file` → `StorageService.upload` → `{url,key,mediaType}`,
  size cap `STORAGE_MAX_UPLOAD_MB`), `DELETE media` (`{url}` → `StorageService.delete`).
- `admin.service.ts` — dashboard aggregation, `getUsers` (paginated/searchable user list
  that **explicitly selects only non-sensitive columns** — never passwordHash/OTP/reset
  tokens — and exposes `storeCreditBalance` as a number plus consent flags
  `acceptedTerms`/`acceptsMarketing`), admin product list/detail, product
  create/update/delete, featured + active toggles, `transformAdminProduct`,
  `getMarketingEmails` (deduped, lowercase-keyed list of `acceptsMarketing` users'
  emails), `getRestockRequests` (reads the `restock_requests` table, grouped by product →
  `{ totalProducts, totalWaiters, products[{ productId, sku, title, stockQuantity, isActive,
  waiters, totalRequests, latestRequestAt, requests[{ email, userId, requestCount,
  lastNotificationSent, createdAt, updatedAt }] }] }`, most-recent demand first; **read-only —
  the shop never auto-emails customers on restock**, this is a manual-action log). Includes
  inactive products and full `translations`/`media` for editing. Media URLs are
  **resolved for display** via `resolveMediaUrl` (relative `assets/Bowls data/...` seed
  paths → `MEDIA_BASE_URL`/S3), mirroring `ProductsService`, so the admin shows the same
  images as the storefront instead of loading them from the admin app's own origin.
  `getOrderDetail` resolves `items.product.media` URLs the same way.
- `admin-bootstrap.service.ts` — `OnApplicationBootstrap`: promotes every email in
  `ADMIN_EMAILS` to `isAdmin` (must already be registered users).
- `dto/create-product.dto.ts`, `dto/update-product.dto.ts` — product payloads with nested
  translations + media. `categorySlug`/`typeSlug` are validated with `@IsIn` against
  `../products/taxonomy.constants.ts`; `UpdateProductDto` is a `PartialType` of the create DTO,
  so the same allow-list applies to edits.

**Conventions & gotchas:**
- **Taxonomy allow-list (two layers):** the DTO's `@IsIn` checks each slug on its own, which
  would still accept a valid category paired with another category's sub-category
  (`bowls` + `malas`). So `createProduct`/`updateProduct` additionally call
  `assertTaxonomyPair()` (→ `isValidTaxonomyPair` in `../products/taxonomy.constants.ts`) and
  throw `BadRequestException` listing the allowed sub-categories. On update the **merged**
  values are checked (`dto.x ?? product.x`), because a patch may change only one of the two.
  Saving a product that still carries a pre-restructure slug fails by design — retag it first.
  The taxonomy is data, not schema, so a rename needs
  `migrations/retaxonomy-product-categories.sql` on the live DB.
- `GET /admin/products` accepts optional `category` + `type` query params. These are
  **deliberately not** validated against the taxonomy: the admin must be able to list products
  still holding a legacy slug in order to find and retag them.
- **Featured sync:** create/update/toggle keep `products.featured` (boolean) and the
  `featured_products` table (ordered, with `displayOrder`) consistent. Always update both.
- Product update **replaces** translations/media when those arrays are provided (delete +
  re-insert), so send the full set, not a partial. Note: because media URLs are returned
  resolved (absolute), editing+saving a seeded product persists the absolute S3 URL in
  place of the original relative `assets/Bowls data/...` path — harmless, since reads pass
  absolute URLs through unchanged.
- **Media uploads** go through `StorageService` (provider-agnostic). On product update,
  removed media that are **app-managed uploads** (URL under `/uploads/`) and no longer
  referenced by any row are deleted from storage; seeded/curated assets and external URLs
  are never deleted. Soft-delete keeps files (recoverable).
- Delete is a **soft delete** (`deletedAt`) and also removes the featured entry.
- **Re-creating a deleted product's SKU/slug (soft-delete reconciliation):** because delete
  is soft, the row keeps its UNIQUE `sku`/`slug`. `createProduct` therefore checks for an
  existing row **`withDeleted: true`** before inserting: an **active** SKU match throws
  `ConflictException` (clean 409, was previously a raw unique-constraint 500); a **soft-deleted**
  SKU match is **restored and overwritten** (via `restore()` then `updateProduct`, forcing
  `media`/`featured`/`isActive` so the revived row keeps none of its old media/featured
  state); a `slug` held by any *other* row also throws `ConflictException`. Net effect: an
  admin can delete a product and re-add it with the same SKU, and it revives in place.
- `toggleActive` flips `isActive`; inactive products are hidden from the public catalogue
  but visible in admin lists.
- Dashboard "low stock" currently counts products with `stockQuantity == 5` exactly
  (not `<=`) — note if you touch it.
- Order status updates here reuse `OrdersService` (so shipping emails / `deliveredAt` fire).

**Depends on:** `Order`, `Product`, `ProductTranslation`, `ProductMedia`,
`FeaturedProduct`, `User`, `RestockRequest` repos; `OrdersService`; `StorageService`
(uploads); auth guards.
**Used by:** the Angular admin panel (`Singing bowls website/src/app/admin/`).

**Related:** `../products/MEMORY.md`, `../featured-products/MEMORY.md`,
`../orders/MEMORY.md`, steering `backend.md`.
