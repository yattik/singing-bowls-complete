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
from the matching translation (fallback to first), `images`/`audio`/`videos` arrays
sorted by `displayOrder`, `primaryImage`, computed `discount` %, `inStock`, weight in kg.
Queries always filter `isActive = true AND deletedAt IS NULL`.

**Conventions & gotchas:**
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
