# shared — Memory (reusable components)

**Responsibility:** Presentational, reusable standalone components used across features.
No business logic / API calls — they take inputs and emit outputs.

**Components:**
- `product-card/` — catalogue product tile (image/title/price/CTA); used on listing pages.
  Shows a discount badge + struck-through `originalPrice` when `discountPercent > 0`.
- `featured-product-card/` — homepage featured-product tile variant. Mirrors
  `product-card`'s discount display (badge + struck-through `originalPrice`), so the
  data passed to it **must include `originalPrice`** (see `home.ts` `transformFeatured`).
- `toast/` (`toast.ts`) — renders the global notification stack by subscribing to
  `ToastService.toasts$`. Mounted once in the root `App` shell, not per-feature.
- `confirmation-dialog/` — generic confirm/cancel modal (e.g. delete confirmations).
- `trust-badges/` — static reassurance row (secure payment / fast shipping / easy returns)
  shown on the product detail page under the add-to-cart CTA. No inputs; copy lives in
  i18n under `TRUST.*` (Font Awesome solid icons). Edit the JSON to change the claims.
- `image-lightbox/` — full-screen media overlay (images **and** videos) triggered from a
  product image/expand button. Inputs: `isOpen`, `media` (`LightboxMedia[]`: `type`,
  `src`, `poster?`), `startIndex`, `alt`. Output: `closed`. Supports prev/next navigation
  (buttons + arrow keys) with a counter; dismisses on Escape or backdrop click.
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
- Shared presentation is mobile-safe: catalogue/featured cards expose full-width cart
  controls and touch-sized media controls, toast stacks are viewport-bound on phones,
  confirmation dialogs become scrollable bottom sheets, the lightbox uses edge-to-edge
  media with safe-area controls, and trust badges compact below `480px`. Keep these as
  CSS-only responsive adaptations; business state still belongs to the parent/service.

**Depends on:** Angular common/forms, i18n, `ToastService` (toast component only).
**Used by:** storefront + admin feature components.

**Related:** `../services/MEMORY.md` (`ToastService`), `../MEMORY.md`, steering `frontend.md`.
