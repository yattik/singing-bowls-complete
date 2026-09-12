# admin — Memory (admin panel UI)

**Responsibility:** The admin section of the SPA (mounted at `/admin`, protected by
`adminGuard`). Talks to the backend `/admin` API. Lets staff manage products, orders, and
discount codes, and view dashboard stats.

**Layout & components:**
- `admin-layout/` — shell (nav/sidebar) hosting the child routes via `<router-outlet>`.
- `admin-dashboard/` — stats cards (orders, revenue, products incl. low-stock, users).
- `admin-products/` — product list (search/paginate; includes inactive); **category +
  sub-category filters** (`categoryFilter`/`typeFilter` → the `category`/`type` query params
  of `GET /admin/products`; the sub-category select is driven by
  `CATEGORY_GROUPS[categoryFilter]` and disabled until a category is chosen, and it resets
  when the category changes); toggle featured/active; delete.
- `product-form/` — create (`/admin/products/new`) and edit (`/admin/products/:id/edit`)
  with translations + media; reused for both. Each translation block also edits a
  per-language **"What's included"** list; on save these are merged into
  `metadata.includes = { en: [], fr: [] }` (existing metadata keys such as the seeded
  `sNo`/`note` are preserved — see `buildMetadata()`). Leave the note (`chakra`) as
  **None** for products without a musical note; the storefront no longer defaults it.
- `admin-orders/` — order list with filters (status, search, date range).
- `admin-order-detail/` — single order: items, addresses, payment, status update,
  tracking/carrier, admin notes.
- `admin-users/` — registered-user list (`/admin/users`): search + pagination; shows
  name, **email**, sign-up method (email/Google), email-verified, newsletter/marketing
  opt-in, store credit, join date. The dashboard "Total Users" card links here. A
  **"Copy newsletter emails"** header button pulls *all* opt-in addresses (via
  `getMarketingEmails`, not just the current page) and copies them comma-separated to the
  clipboard (clipboard API + execCommand fallback) for pasting into a mail client.
- `admin-discount-codes/` — discount-code CRUD.
- `admin-restock-requests/` — "Restock requests" page (`/admin/restock-requests`): the
  "notify me when back in stock" demand grouped by product (stock badge, waiters count,
  total clicks, latest date) with each product's waiter emails and a per-product **Copy
  emails** button. Customers are **not** emailed automatically when stock returns — this
  page is the manual-action log so the admin can copy the addresses and reach out.

**API client:**
- `services/admin.service.ts` — `AdminService` (base `${apiUrl}/admin`):
  `getDashboard`, products (`getProducts(page, limit, search?, category?, type?)`/
  `getProduct`/`createProduct`/`updateProduct`/
  `deleteProduct`/`toggleFeatured`/`toggleActive`), orders (`getOrders`/`getOrder`/
  `updateOrderStatus`), users (`getUsers` → `AdminUsersResponse`, `getMarketingEmails` →
  `{ count, emails }`), `getRestockRequests` → `RestockRequestsResponse` (demand grouped by
  product). Defines admin DTOs (`AdminProduct`, `AdminOrder`, `AdminUser`, `DashboardStats`,
  `CreateProductPayload`, `RestockRequestGroup`, …).

**Contracts / data:** `AdminProduct` carries the **editable** shape (raw `translations[]`
and `media[]`, plus `metadata`) — `product-form` sends the full arrays back (backend
**replaces** them). `featured` reflects the `featured_products` table state. The
per-language "What's included" list is stored inside `metadata.includes`, not in a
dedicated column (no schema change).

**Conventions & gotchas:**
- **Category/type pickers come from the taxonomy**, not from free text: `product-form`
  populates the category select from `CATEGORY_ORDER` and the type select from
  `CATEGORY_GROUPS[categorySlug]` (`../products/product-catalog.ts`), and both screens label
  slugs with `taxonomyLabelKey(slug) | translate`. All four categories are selectable here,
  including `wellness` / `sound_instruments` sub-categories that the storefront does not show
  as filters. Loading a product saved under the **previous** taxonomy calls
  `onCategoryChange(true)`, which appends the stale `typeSlug` to the options instead of
  silently retagging it — the backend rejects it on save (`@IsIn`), so retag it deliberately.
- All admin calls require a JWT for an `isAdmin` user; the backend enforces it
  (`JwtAuthGuard + AdminGuard`) — the `adminGuard` only gates the UI.
- When editing products, send the **complete** translations/media set (replace semantics),
  not a partial.
- This is a distinct admin `AdminService` from any storefront product service — don't
  confuse them.

**Depends on:** `services/admin.service.ts`, `adminGuard`, shared components, i18n.
**Used by:** admin users only.

**Related:** backend `../../../../singing-bowls-backend/src/admin/MEMORY.md`,
`../MEMORY.md` (routes), steering `frontend.md`.
