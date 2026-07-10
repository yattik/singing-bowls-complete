# featured-products — Memory

**Responsibility:** The curated, ordered "featured" list shown on the homepage, backed by
its own join table (separate from the boolean `products.featured` flag).

**Key files:**
- `featured-products.controller.ts` — `GET /featured-products` (public; language via
  `Accept-Language`).
- `featured-products.service.ts` — `findAll(language)`: active featured entries joined to
  active, non-deleted products, ordered by `displayOrder`, mapped through a
  `transformProduct` matching the `products` API shape.
- `entities/featured-product.entity.ts` — `productId`, `displayOrder`, `isActive`,
  `ManyToOne Product` (**eager**, cascade delete).

**Conventions & gotchas:**
- **Never filter the translations join by language (invariant):** `findAll` loads
  `product.translations` via `leftJoinAndSelect` with **no** `WHERE translation.language`
  clause. Adding one turns the LEFT JOIN into an INNER JOIN and silently drops featured
  products whose product lacks a translation for the requested language (this is exactly
  the bug that hid untranslated products from the homepage for English visitors). Load all
  translations and let `transformProduct` pick the language — fallback order requested →
  `en` → first available. Same invariant as `../products/`.
- Two sources represent "featured": the `featured_products` **table** (ordered curation,
  read here) and the `products.featured` **boolean** (used by the public `/products`
  featured filter). The **admin module keeps both in sync** on create/update/toggle —
  preserve that when changing featured logic.
- Read-only here; writes happen through `../admin/`.
- Output shape mirrors `products.service.transformProduct`, and this service **does** apply
  `MEDIA_BASE_URL` rewriting via `resolveMediaUrl(url, mediaBaseUrl)`.

**Depends on:** `FeaturedProduct` repo (eager `Product` + translations/media).
**Used by:** homepage featured carousel.

**Related:** `../products/MEMORY.md`, `../admin/MEMORY.md`.
