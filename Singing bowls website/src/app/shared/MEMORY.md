# shared — Memory (reusable components + shared utils)

**Responsibility:** Presentational, reusable standalone components used across features
(no business logic / API calls — inputs in, outputs out), plus a small number of pure
shared utilities.

**Utilities:**
- `media-load-tracker.ts` — `MediaLoadTracker` class + `adjacentImageSrcs()` helper shared
  by every media gallery. Tracks which media URLs have settled (`isLoading(src)` /
  `markSettled(src)`) so a gallery can show a loading indicator while the next item
  downloads, and prefetches neighbouring images (`preloadImages`, images only — videos are
  never prefetched; no-ops without a DOM). **Keyed by `src`, not index**, so replacing the
  product object doesn't restart the spinner and revisiting an already-seen image shows
  none. Instantiate one per component (plain state, not a service).
- `shipping.ts` — pure shipping-cost estimator (`calculateShipping`, `getShippingZone`,
  `SHIPPING_MAX_WEIGHT_KG`, `SHIPPING_QUOTE_EMAIL`). Weight tier × destination zone
  (`FR` / `ZONE1` EU+CH / `ZONE2` UK+non-EU Europe / `ZONE3` Rest of World); free shipping
  is mainland-France-only above the threshold; pickup is €0; > 30 kg → `requiresQuote`.
  **This is a mirror of the backend authority** `singing-bowls-backend/src/orders/shipping.util.ts`
  — keep the zones/tiers/rules identical. Used by `CartService` (cart + checkout estimates);
  the backend recomputes and is authoritative at order creation.

**Components:**
- `product-card/` — catalogue product tile (image/title/price/CTA); used on listing pages.
  Shows a discount badge + struck-through `originalPrice` when `discountPercent > 0`.
  When out of stock, the out-of-stock badge is paired with a "notify me" link
  (`PRODUCTS.RESTOCK.NOTIFY_ME`) that just routes to the product detail page (reuses the
  existing `link` getter) — the card stays presentational; the actual restock request
  form/API call lives on `products/product-detail`.
- `featured-product-card/` — homepage featured-product tile variant. Mirrors
  `product-card`'s discount display (badge + struck-through `originalPrice`), so the
  data passed to it **must include `originalPrice`** (see `home.ts` `transformFeatured`).
- `toast/` (`toast.ts`) — renders the global notification stack by subscribing to
  `ToastService.toasts$`. Mounted once in the root `App` shell, not per-feature.
- `confirmation-dialog/` — generic confirm/cancel modal (e.g. delete confirmations).
- `trust-badges/` — reassurance row shown on the PDP under the add-to-cart CTA. Four
  badges, each a **link** to its `/info/*` page: Paiement 100% sécurisé (`/info/payments`),
  Livraison offerte (`/info/shipping`), Politique de retour (`/info/returns`), and
  **Garantie échange illimité** (`/info/guarantee`). Copy lives in i18n under `TRUST.*`
  (keys `SECURE_PAYMENT_*` / `FREE_SHIPPING_*` / `RETURNS_*` / `GUARANTEE_*`; Font Awesome
  solid icons) — edit the JSON to change the claims. **`@Input() isBowl`**: the Garantie
  badge is `bowlOnly` and only renders when `isBowl` is true (per client: guarantee applies
  to bowls, not malas/statues/etc.); the PDP passes `[isBowl]="isBowl"`. Badges lay out in a
  **responsive horizontal grid** (`repeat(auto-fit, minmax(240px, 1fr))`) — ~2 columns in
  the PDP info column, collapsing to a single column on phones.
- `image-lightbox/` — full-screen media overlay (images **and** videos) triggered from a
  product image/expand button. Inputs: `isOpen`, `media` (`LightboxMedia[]`: `type`,
  `src`, `poster?`), `startIndex`, `alt`. Output: `closed`. Supports prev/next navigation
  (buttons + arrow keys) with a counter; dismisses on Escape or backdrop click. Shows
  `<app-media-loader tone="dark">` while the next full-size item loads.
- `media-loader/` (`<app-media-loader>`) — spinner overlay for media galleries, shown
  while the newly selected image/video loads. Inputs: `size`, `tone` (`light` | `dark`).
  Absolutely positioned (needs a `position: relative` parent), `pointer-events: none`,
  `z-index: 1` (nav arrows/badges must sit at `z-index: 2`), decorative (`aria-hidden`) —
  put `aria-busy="true"` on the media container. Its reveal is delayed ~140ms so a cached
  swap never flashes a spinner.
- `skeleton/` (`<app-skeleton>`) — generic shimmer placeholder primitive for building
  loading screens. Inputs: `width`, `height`, `radius`, `circle`, `aspectRatio`. Purely
  decorative (`aria-hidden`) — announce loading on the surrounding container
  (`role="status"` + `aria-busy`). Beige shimmer matches the palette; honours
  `prefers-reduced-motion`. Compose several to shape any layout.
- `product-card-skeleton/` (`<app-product-card-skeleton>`) — card-shaped skeleton
  (media + type + title + meta + price/CTA) built from `<app-skeleton>`. Inputs:
  `aspectRatio`, `radius` (match the real card: catalogue `4 / 3` + `22px`, home featured
  `5 / 3` + `16px`). Used by the home featured grid and products catalogue while data loads.

**Conventions & gotchas:**
- Keep these **dumb/presentational**: pass data via `@Input()`, surface actions via
  `@Output()`. State and HTTP belong in `services/`.
- They're standalone — import the specific component into a feature's `imports: []`.
- The `toast` **component** (rendering) is separate from the `ToastService` (state in
  `../services/`). Trigger toasts via the service; the component just displays them.
- User-facing text should use i18n keys, not hard-coded strings.
- **Loading states:** gate "not found"/empty templates behind `!loading` and show a
  skeleton (or spinner) while fetching, so a page never flashes its empty/error state
  during a normal load. The product detail page (`products/product-detail`) is the
  reference: `*ngIf="loading; else loadedOrMissing"` renders `<app-skeleton>`s, then
  `#loadedOrMissing` shows the product or the not-found template.
- **Media galleries (5 of them: `product-card`, `featured-product-card`,
  `products` hero, `product-detail`, `image-lightbox`)** all rebind `[src]` on one reused
  `<img>`/`<video>`, so the browser keeps painting the **previous** frame until the new one
  decodes and a prev/next click looks ignored. Every gallery therefore pairs a
  `MediaLoadTracker` with `<app-media-loader>`: bind `isMediaLoading` to the loader +
  a `--loading` class (which fades the outgoing frame), call `markSettled(src)` from
  `(load)`/`(loadeddata)` **and** `(error)` — an unhandled error would spin forever — and
  prefetch neighbours after each index change. Videos also need `(loadedmetadata)` and
  `(suspend)`: browsers that decline to preload (iOS) may never fire `loadeddata`.
  Keep new galleries on this pattern.
- Shared presentation is mobile-safe: catalogue/featured cards expose full-width cart
  controls and touch-sized media controls, toast stacks are viewport-bound on phones,
  confirmation dialogs become scrollable bottom sheets, the lightbox uses edge-to-edge
  media with safe-area controls, and trust badges compact below `480px`. Keep these as
  CSS-only responsive adaptations; business state still belongs to the parent/service.

**Depends on:** Angular common/forms, i18n, `ToastService` (toast component only).
**Used by:** storefront + admin feature components.

**Related:** `../services/MEMORY.md` (`ToastService`), `../MEMORY.md`, steering `frontend.md`.
