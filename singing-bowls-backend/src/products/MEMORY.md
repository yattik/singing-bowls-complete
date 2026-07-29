# products — Memory

**Responsibility:** Public product catalogue: list/filter/paginate, search, featured,
bulk-by-IDs, and single product by id or slug. Owns the `Product`, `ProductTranslation`,
and `ProductMedia` entities (admin module writes them; this module reads).

**Key files:**
- `products.controller.ts` — `/products`: `GET /` (filters+pagination),
  `GET /filter-ranges`, `GET /featured`, `GET /search`, `POST /bulk`, `GET /:id`
  (id **or** slug **or** sku). Language from `Accept-Language` (`en`/`fr`/`de`, default `en`).
- `products.service.ts` — TypeORM query builders + `transformProduct()` (the API shape)
  and `resolveMediaUrl()`.
- `taxonomy.constants.ts` — **canonical taxonomy** (server side): `CATEGORY_SLUGS`
  (`bowls`, `jewelry_statues`, `wellness`, `sound_instruments`), `CATEGORY_GROUPS`
  (category → allowed `typeSlug`s), the flattened `TYPE_SLUGS`, derived `TYPE_TO_CATEGORY`,
  `isValidTaxonomyPair()`, and `CATEGORY_LISTING_EXCLUDED_TYPES` (sub-categories hidden
  from "all in category" listings — currently `bowls` → `accessories`). Mirrors
  `Singing bowls website/src/app/products/product-catalog.ts` (which additionally owns the
  labels/icons/copy) — **keep both in sync**. Consumed by `../admin/dto/create-product.dto.ts`
  (`@IsIn`) and `../seeds/seed-products.ts`.
- `dto/get-products.dto.ts` — `GetProductsDto` (page, limit, category, type, chakra,
  min/maxPrice, min/maxWeight, inStock, featured, hasDiscount, search, sort, order) and
  `SearchProductsDto`.
- `entities/product.entity.ts` — `sku`/`slug` (unique), `categorySlug`, `typeSlug`,
  `chakra` (enum root|sacral|solar|heart|throat|third|crown), `price`/`originalPrice`,
  `stockQuantity`, `weightKg`, `diameterCm`, `metadata` (jsonb), `featured`, `isActive`,
  soft delete. Relations: `translations`, `media`, `cartItems`, `orderItems`.
- `entities/product-translation.entity.ts` — unique `(productId, language)`; `title`,
  `description`, `shortDescription`.
- `entities/product-media.entity.ts` — `mediaType` (image|audio|video), `url`,
  `altText`, `displayOrder`, `isPrimary`.

**Contracts / data:** `transformProduct()` returns a flat object: `title`/`description`
from the requested language's translation (**fallback order: requested language → `en`
→ first available**), `images`/`audio`/`videos` arrays sorted by `displayOrder`,
`primaryImage`, computed `discount` %, `inStock`, weight in kg.
Queries always filter `isActive = true AND deletedAt IS NULL`.

**Conventions & gotchas:**
- **Taxonomy is data, not schema:** `categorySlug`/`typeSlug` stay plain `varchar(100)`, so
  the allowed values live in `taxonomy.constants.ts` and are enforced only at the admin DTO
  boundary. Renaming/moving a slug therefore needs a **data** migration on the live DB —
  `migrations/retaxonomy-product-categories.sql` (idempotent; renames the type slugs, then
  re-derives `categorySlug` from the new `typeSlug`, then reports any row still outside the
  taxonomy). Read filters (`GetProductsDto.category` / `.type`) stay unvalidated on purpose so
  an unknown slug returns an empty list instead of a 400.
- **Category listings hide some sub-categories:** in `findAll`, when `category` is given
  **without** `type`, the types listed in `CATEGORY_LISTING_EXCLUDED_TYPES` are excluded
  (`typeSlug NOT IN (...)`). Today that means the storefront "All" tile on the bowls
  category page (`/products?type=bowls` → `category=bowls`) omits bowl accessories;
  `?type=accessories` still lists them, and totals/pagination reflect the exclusion.
  Admin listings use `../admin/` queries and are unaffected.
- **Language join — never drop products (invariant):** list queries (`findAll`,
  `findFeatured`, `search`, `findByIds`) must **not** filter the translations join by
  `WHERE translation.language = :lang`. Doing so on a `leftJoinAndSelect` silently turns
  it into an INNER JOIN, so any product lacking that language's translation row vanishes
  from the listing (this caused English/`en` visitors to see fewer products than
  French/`fr` visitors, who mapped 1:1 via the frontend's `Accept-Language`). Instead:
  resolve the page/ids first (a language-specific translation is **LEFT JOINed in the ON
  clause** — `leftJoin(rel, alias, 'alias.language = :lang')` — only so `findAll` can sort
  by localized title), then hydrate the full graph with **all** translations via
  `loadProductsWithRelations()` and let `transformProduct` pick the language (with
  fallback). `findAll`/`search` use this two-step (resolve ids → hydrate) to keep counts
  correct and dodge TypeORM collection-join pagination pitfalls. Products still missing an
  `en` translation now show with their fallback (e.g. `fr`) title — a *data* gap to fix in
  admin, not a reason to hide them.
- **Search spans all languages:** the `search` filter (both `findAll`'s `search` param —
  what the storefront search box actually calls — and the `GET /search` endpoint) matches
  the SKU or the title/description in **any** language via a correlated
  `EXISTS (SELECT 1 FROM product_translations pt WHERE pt.productId = product.id AND …)`.
  EXISTS is used (instead of joining the to-many translations) so each product yields a
  single row and pagination/totals stay correct. So a French-only product still surfaces
  for an English search and vice-versa.
- `findFeatured` uses `.take(limit)` (not `.limit()`) so the cap applies per product, not
  per joined row.
- **Media URL resolution:** `resolveMediaUrl()` returns absolute URLs as-is; rewrites the
  seeded prefix `assets/Bowls data/` to `MEDIA_BASE_URL` (S3) when configured; otherwise
  returns the relative path (served by the Angular dev server). Admin-uploaded files are
  already absolute S3 URLs.
- `findOne` accepts UUID, slug, or sku; UUIDs are cast to text to avoid type mismatch.
- This is read-only; **product writes live in `../admin/`** (keeps `products.featured` and
  the `featured_products` table in sync). The public `featured` filter reads
  `products.featured`.

**Depends on:** `ConfigService` (`MEDIA_BASE_URL`).
**Used by:** storefront; `cart`/`orders` read `Product` for price/stock; `admin` &
`featured-products` reuse the same transform shape.

**Related:** `../admin/MEMORY.md`, `../featured-products/MEMORY.md`, steering `backend.md`.
