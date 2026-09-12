# app — Memory (routes, features, state model)

**Responsibility:** The application's routes, feature components, route guards, HTTP
interceptor, and shared models. This is the map of "what page does what".

## Routing (`app.routes.ts`)

| Path | Component | Guard |
|------|-----------|-------|
| `/` | `home/` (`Home`) | — |
| `/products` | `products/products.ts` | — |
| `/products/:id` | `products/product-detail/` | — |
| `/about` | `about/` | — |
| `/contact` | `contact/` | — |
| `/info/:page` | `info/info.ts` | — |
| `/cart` | `cart/cart.ts` (`CartComponent`) | — |
| `/checkout` | `checkout/` | `authGuard` |
| `/signin` | `signin/` | — |
| `/account` | `account/` | `authGuard` |
| `/admin` (+ children) | `admin/admin-layout/` | `adminGuard` |

Admin children: `''` dashboard, `products`, `products/new`, `products/:id/edit`,
`discount-codes`, `orders`, `orders/:id`, `users`, `restock-requests`. See `admin/MEMORY.md`.

## Feature components (storefront)

- `home/` — landing page; loads featured products. Section order: hero carousel →
  **brand story** (`.brand-story`: founders' portrait `/assets/images/about-catharina-arpit.webp`
  + mission/commitments/pricing copy, CTAs to `/products?type=bowls` and
  `/info/essayer-bols`; all copy under the `BRAND_STORY.*` i18n keys, split into
  label/text pairs because translations carry no HTML) → collections → featured →
  USP → newsletter.
  - **Hero carousel** — six slides declared in `heroSlides` (`home.ts`), all copy under
    the `HERO.*` i18n keys. Five are `photo` slides: artwork lives in
    `src/assets/images/hero/<name>-{1200,1920}.webp` and is rendered as an `<img>` with
    `srcset` (first slide eager + `fetchpriority=high`, the rest `loading="lazy"`); the
    panoramas are 2.74:1, so each slide sets `align` (which side the copy sits on) and
    `focus` (`object-position` for the mobile crop). The sixth is a `values` slide built
    from **HTML** (four `heroValues` icon columns on `hero-paper.webp`) rather than
    flattened artwork, so it stays translatable and legible on phones. Slide titles are
    `<h2>`; the page's single `<h1>` is visually hidden (`HERO.TITLE`) because six
    rotating titles cannot all be the document heading. A CTA either navigates
    (`routerLink`: `/info/nos-formations`, `/products?type=bowls`) or smooth-scrolls to
    the collections section via `scrollToSection` + `collectionsAnchor` (`id="collections"`)
    — the router has **no** `anchorScrolling`, so fragment links alone would not scroll.
    Autoplay is 6s, browser-only, pauses on hover/focus and is skipped under
    `prefers-reduced-motion`; navigation is dots + arrows (arrows hidden ≤640px, where
    touch swipe takes over).
- `products/` — catalogue list + filters; `products/product-detail/` is the PDP.
  `products/product-catalog.ts` is the **service + taxonomy**, not a component.
  Both the catalogue hero viewer and the PDP viewer show `<app-media-loader>` while the
  selected image/video loads and prefetch the neighbouring images (see
  `shared/MEMORY.md` → media galleries) — their single reused `<img>` would otherwise
  keep showing the previous frame after a prev/next/thumbnail click.
  When a product is out of stock, the PDP shows a "notify me when back in stock" form
  (`ProductCatalogService.requestRestock`): a signed-in shopper just clicks (their
  account email is used automatically); a guest must type an email first. Success/
  already-requested/already-in-stock/error states are separate i18n keys under
  `PRODUCTS.RESTOCK.*` — the raw backend response carries no message to display, only
  boolean flags. A `restockRequested_<productId>` localStorage flag remembers the
  request for this browser (UX only, so the form doesn't reappear on revisit) — the
  backend's own per-(product, email) cooldown is the actual anti-spam guard, and it's
  scoped per product so requesting a different bowl is never blocked by it.
  When the `type` query param names a category or sub-category, the list page renders a
  **category landing** above the grid: `.category-intro` (title + editorial copy from
  `TAXONOMY_CONTENT`) then `.subcategory-tiles` (icon tiles, "View all" first, active one
  highlighted); the same sub-categories also appear as a sidebar filter block. State lives in
  `activeCategory` / `activeSubcategory` / `taxonomyBlock` / `subcategoryTiles`, all derived by
  `updateTaxonomyContext()` from the `type` param — a sub-category's copy takes precedence over
  its parent's. `reset()` deliberately keeps `filters.type` (it comes from the route, not the
  filter panel).
- `cart/cart.ts` — `CartComponent` (UI) **and** `CartService` (cart state) in one file.
  For signed-in users, `addToCart` optimistically inserts a placeholder item with
  `id: pending_<timestamp>` and swaps it for the real backend id from the `POST /cart`
  response (`response.id` — the API returns the `CartItem` **directly**, no `{data}`
  envelope). `updateQuantity`/`removeItem` both skip the network call while an item's id
  is still `pending_*` (the add is still in flight) to avoid PATCHing/DELETEing a
  non-UUID path param, which the backend can't parse. `updateQuantity`'s PATCH error
  handler inspects the backend message: a stock-limit rejection (`BadRequestException`
  `'Insufficient stock'`) shows `CART.INSUFFICIENT_STOCK` ("that's all we have in
  stock"); anything else falls back to `CART.UPDATE_ERROR`. Both, plus `CART.ADD_ERROR`,
  are real i18n keys (`en.json`/`fr.json`) with an English hardcoded fallback via
  `translateOrFallback()` in case a key is ever missing.
- `checkout/` — delivery-method choice (home **delivery** vs in-store **pickup**),
  shipping/billing form, discount + store-credit, Stripe/PayPal payment. **Pickup**
  (`deliveryMethod='pickup'`) collects only contact details (name/email/phone), hides the
  address fields, shows the Cucq store address + by-appointment (RDV) note, and forces the
  displayed postage to €0 (component `shippingCost`/`totalBeforeCredit` getters are
  pickup-aware; the backend is authoritative). `submitOrder` omits the shipping address for
  pickup (the backend snapshots the store address). Creates the order (`POST /orders`)
  **once** per checkout; retrying payment reuses
  `pendingOrderId` instead of creating duplicate pending orders. `discardPendingOrder()`
  cancels it via `PATCH /orders/:id/cancel` (releasing store credit + restoring stock) and
  resets to the "Place Order" state; it's called when navigating back to edit
  (`prevStep`/`goToStep` backward) **and** when a PayPal payment is cancelled/errored/closed
  (`onCancel`/`onError`/`closePaymentModal`) so abandoned PayPal orders don't linger as
  `pending` in the admin dashboard. Stripe form-close is left to the webhook/verify flow
  (don't cancel — the charge may be completing). Cancellation feedback uses a toast because
  `paymentError` only renders inside the payment panels.
- `signin/` — multi-step: login, register → OTP, forgot-password → OTP → reset. The
  signup step has two consent checkboxes (GDPR / French law): a **mandatory** Terms +
  Privacy acceptance (links to `/info/terms` + `/info/privacy`) and an **optional**
  marketing/newsletter opt-in. `onSignUp` blocks until terms are accepted and sends
  `acceptedTerms`/`acceptsMarketing`/`language` to `/auth/register`; the Google button is
  likewise gated on terms in signup mode.
- `otp-verification/` — reusable 6-digit OTP entry (register + reset flows). The resend
  cooldown is **timestamp-based** (remaining seconds are computed from an end time each
  tick, plus a `visibilitychange` listener) so it doesn't stall when the tab is
  backgrounded and the browser throttles/pauses `setInterval`. The component is
  flow-agnostic: it just emits `(resendOtp)` and the host decides which endpoint to call.
- `account/` — profile, addresses, order history, store-credit balance.
- `about/`, `contact/`, `info/` — static/marketing + contact form.
  - `info/info.ts` holds every static page as an HTML string in the `INFO_PAGES`
    `{ en, fr }` map keyed by the `:page` route param (`payments`, `shipping`, `returns`,
    `terms`, `privacy`, `legal-notice`, `guarantee`, `nos-conseils`, `nos-formations`,
    `qui-nous-sommes`, `essayer-bols`). Copy lives **in this file**, not in the i18n JSON;
    add a key to **both** language maps or the page falls back to "Page not found".
  - The body is rendered with `[innerHTML]`, so component styles must pierce
    encapsulation: all content rules are written `:host ::ng-deep .info-content …`
    (plain `.info-content x` selectors get an `_ngcontent` attribute and silently never
    match injected markup). Reusable content classes: `.lead`, `.note` (callout),
    `ol.steps`, `ul.checks`, `ul.highlights`, `ul.outcomes`, `.address-card`,
    `.contact-cards`.
  - Angular's sanitizer also strips `<iframe>` from `[innerHTML]`, so page videos are
    declared in the component instead. `nos-conseils` renders a native `<video>` below
    the copy, **self-hosted** on our own S3 media bucket
    (`GUIDE_VIDEO_SRC`/`GUIDE_VIDEO_POSTER` = `environment.mediaBaseUrl` + `/site/…`).
    Deliberately not a Google Drive/YouTube embed: a same-party `<video>` sets no
    third-party cookies, so the page needs no extra consent. If the object is missing the
    `(error)` handler hides the whole block, so the page never shows a broken player.
    `GUIDE_VIDEO_ORIENTATION` picks the frame shape (`portrait` → 9:16 capped at 340px,
    otherwise 16:9); the current clip is vertical. Swapping the clip = overwrite the same
    two S3 keys (24h cache) and update that constant if the aspect changes.

## Cross-cutting

- **Header menu** — both the desktop menubar and the mobile drawer are generated from
  `App.navCategories` (`buildNavCategories()`), so adding a category/sub-category is a
  taxonomy edit, not a template edit. Order: the 4 categories, then `Blog & Conseils`
  (`/info/nos-conseils`), `Formations` (`/info/nos-formations`), About, Contact. A category
  only gets a dropdown when it has public sub-categories. Eight top-level items need the
  tighter spacing added at `<=1180px` in `app.css`.
- **Responsive shell and storefront** — `app.html` keeps the existing desktop dropdown
  navigation and adds a translated off-canvas menu at `<=920px`. The drawer behaves as
  a modal interaction: opening moves focus inside, Tab is trapped, background content and
  scrolling are isolated, Escape/backdrop closes it, focus returns to the trigger, and
  route or desktop-breakpoint transitions clear its state. Opening it first closes any
  catalogue filter so only one mobile overlay can be active. The page shell detects admin
  routes so the existing compact admin sidebar remains above the storefront header.
  Mobile-only CSS then compacts the top bar/footer and customer routes without changing
  desktop layouts.
  Catalogue filters remain a fixed drawer above the mobile shell; the listing body stays
  one column at `<=920px`; cart items switch from five columns to named grid areas on phones; checkout
  keeps the form before the order summary below `900px`; auth/OTP/account/info pages use
  narrower padding, wrapping, touch-sized controls, and horizontally scrollable info
  tables where needed. Prefer additive `max-width` overrides at `720px`, `600px`, and
  `480px` when extending this behavior.
- `guards/auth.guard.ts` (`authGuard`) — requires a token + resolved auth state, else
  redirects to `/signin` (saving `redirectUrl`).
- `guards/admin.guard.ts` (`adminGuard`) — waits for the API-validated user and requires
  `isAdmin === true`, else redirects.
- `interceptors/auth.interceptor.ts` — adds `Bearer` + `Accept-Language`; on 401 (non-auth
  URLs) runs a **single** refresh and queues concurrent requests (`REFRESH_FAILED`
  sentinel unblocks waiters on failure → redirect to `/signin`).
- `models/order.model.ts`, `models/user.model.ts` — shared TS interfaces. (Note: some
  components import richer interfaces straight from their service, e.g. `User` from
  `services/auth.service.ts`.)

## State model (the mental model)

Singleton services hold state in `BehaviorSubject`s; components subscribe to `*$`:
- **Auth** — `AuthService.currentUser$` / `isAuthenticated$`; tokens + cached user in
  `localStorage`; restored on startup via `APP_INITIALIZER`.
- **Cart** — `CartService.cartItems$`; dual-mode (guest `localStorage` + `guestSessionId`
  vs. authenticated backend); merges guest→user on login.
  Shipping is estimated client-side via `shared/shipping.ts` (`calculateShipping`), the
  **mirror** of the backend authority `singing-bowls-backend/src/orders/shipping.util.ts`
  — keep both in sync. `getShippingCost(country?, isPickup?)` / `getShippingEstimate(...)`
  return a **weight tier × destination zone** rate: zones are `FR` / `ZONE1` (EU+CH) /
  `ZONE2` (UK+non-EU Europe) / `ZONE3` (Rest of World); free shipping (≥ `FREE_SHIPPING_THRESHOLD`,
  200) is **mainland-France only**; pickup is always €0. The cart page has no address yet
  so it assumes France; `checkout.ts` passes the selected `shipping.country`. Carts over
  30 kg (`SHIPPING_MAX_WEIGHT_KG`) → `requiresShippingQuote()` true: home-delivery checkout
  is blocked (both cart and checkout show a "contact us for a quote" note; pickup is exempt),
  and the backend re-enforces it. The backend order-create call is always authoritative.
- **Toast** — `ToastService.toasts$` (rendered by `shared/toast`).
- **Products** — `ProductCatalogService` caches the catalogue; `products/product-catalog.ts`
  is also the **single source of truth for the taxonomy** and exposes
  `buildProductPresentation(product, lang)`.
  - **Taxonomy (4 categories):** `CATEGORY_ORDER` = `bowls`, `jewelry_statues`, `wellness`,
    `sound_instruments`; `CATEGORY_GROUPS` maps each to its sub-categories; `TYPE_MAP` gives
    the i18n label for every category **and** sub-category slug; `TYPE_TO_CATEGORY` is derived.
    `CATEGORIES_WITH_PUBLIC_SUBCATEGORIES` = `['bowls', 'jewelry_statues']` — only those two
    surface sub-categories to shoppers (`publicSubcategories(category)`); `wellness` and
    `sound_instruments` still tag products by sub-category for the admin but list the whole
    category in one page. Mirrored server-side in
    `singing-bowls-backend/src/products/taxonomy.constants.ts` — **keep both in sync**.
    Renaming a slug is a **data** migration on the live DB, not a schema change
    (`migrations/retaxonomy-product-categories.sql`).
  - **Category copy:** `TAXONOMY_CONTENT` (a `TaxonomyBlock` per category/sub-category) drives
    the listing page's landing header — title, hook line, lead paragraphs, bullets and
    pointer notes. Copy lives in the i18n files under `TAXONOMY.*`; the structure is in code
    so inline links stay real `routerLink`s instead of raw HTML. The bowls reassurance block
    (`BOWL_BULLETS` / `BOWL_NOTES` → `TAXONOMY.BOWLS_COMMON.*`) is **shared by reference**
    across all bowl sub-categories rather than duplicated per sub-category.
  - **Icons (invariant):** `taxonomyIcon(slug)` returns `/category-icons/<slug>.webp`. The
    artwork lives in `public/category-icons/` (256x256 transparent WebP, copied to the build
    root by the `public` asset glob), so **every category and sub-category slug must have a
    file named exactly after it** — adding a sub-category without adding the artwork renders a
    broken image, and there is no fallback glyph. Only the "View all" tile still uses a Font
    Awesome glyph, since it maps to no slug.
    Don't hand-place generated icons: drop the raw originals in `icon-sources/` (git-ignored,
    outside the build) and run `python3 scripts/build-category-icons.py`. The generator emits
    2048px **fully opaque** PNGs that *paint a fake checkerboard* around the art and sit it on
    a beige disc; the script separates art from that painted background (neutral grey/white vs
    warm beige), rebuilds a real alpha channel from the strokes, drops the disc, and writes the
    optimised WebP. It fails if any slug has no source. Shipping the raws instead would mean
    ~4.5 MB per icon and a visible grey box behind every one.
  - `buildNavCategories()` feeds the header + mobile drawer, `buildCollectionCards()` the
    homepage collection cards, and `taxonomyLabelKey(slug)` the admin badges/dropdowns
    (unknown slugs fall back to a prettified slug that the translate pipe passes through).
  - **Note/chakra:** `Product.chakra` is `ChakraKey | null`; there is **no default note**
    (a product with no backend `chakra` shows none). `chakraLabel` is `''` in that case and
    every template guards the note with `*ngIf`. Don't reintroduce a `|| 'heart'` fallback.
  - **"What's included":** admin-editable per-language list stored **only** in
    `product.metadata.includes = { en: [], fr: [] }` and resolved by
    `resolveIncludesFromMetadata(metadata, lang)` → `ProductPresentation.includesCustom`
    (plain text). There are **no per-type defaults** — when the admin sets nothing the
    list is empty and the section is hidden (`PRODUCT_META_BY_TYPE` no longer carries
    `includesKeys`). Callers must pass the active language (`translate.currentLang`) to
    `buildProductPresentation`. Rendered for **all** product types, including Tibetan bowl
    sub-types (`plain`, `engraved`, `full_moon`, `lingam`, `therapeutic`, `large_volume`,
    `bowls_other`) — the previous `BOWL_TYPES_WITHOUT_INCLUDES` exclusion in
    `product-catalog.ts` was removed; whatever the admin enters in `metadata.includes` now
    shows on the PDP/list hero regardless of product type.
  - **PDP layout:** `.detail-hero` is a two-column grid at `≥900px`
    (`grid-template-columns: 1fr 1fr`, single column below): `.detail-media` (images) on the
    left, `.detail-info` (buy-box) on the right. The left column also carries a **bowl-only**
    bold craft note under the thumbnails (`.detail-craft`, `PRODUCTS.CRAFT_NOTE`: "Bols
    martelés à la main — Alliage certifié 7 métaux"). The right **info column** order is title →
    audio player → price/stock → spec bullets → "What's included" → **bowl-only** guide prompt
    (`.detail-guide`, `PRODUCTS.GUIDE_PROMPT_PREFIX`/`_LINK`/`_SUFFIX` — "Comment choisir ?
    Consultez notre guide d'achat complet.", the link → `/info/nos-conseils`) → add-to-cart/qty → trust badges
    (four linked badges from `shared/trust-badges`; the 4th, Garantie échange illimité, is
    bowl-only) → labelled **Description** section (`PRODUCTS.DESCRIPTION_TITLE` heading over
    `.detail-description__body`, separated by a top border) → shipping note → back-links.
    The bowl-only pieces (craft note, guide prompt, guarantee badge) are gated by
    `ProductDetailComponent.isBowl` (`typeToCategory[type] === 'bowls'`), passed to the badges
    as `[isBowl]`. (The description briefly lived under the images / as a full-width float
    wrap; it was moved back into the right info column per request.) The category label
    (`.detail-category`, e.g.
    "ENGRAVED BOWLS") above the title and the chakra label (`.detail-meta`, e.g.
    "D – Sacral") below the trust badges were both removed per request — the `<h1>` title
    now sits at the top. Their CSS (`.detail-category` / `.detail-meta`) remains but is
    unused, and the chakra is still shown as the Note/Chakra spec bullet. The
    SKU/"Référence" line is intentionally not rendered.
  - **Weight/diameter (Poids/Diamètre) ARE shown again** as spec bullets on bowls, but
    **parsed from the name** (`parseBowlName`), not from `product.weight`/`product.diameter`
    directly — those DB values are only the fallback when the name omits the token (see the
    spec-sheet note below). Parsing the name is what preserves the "172 mm" display (the DB
    `diameterCm` would show "17.2 cm"). The admin form still labels the diameter field
    **"Diameter / Width (cm)"** so it doubles as a width for non-round products (e.g.
    statues); the DB column / DTO / `Product.diameter` names are unchanged (`diameterCm`) —
    display-label only, **not** a schema change.
  - **No canned "highlights" bullets** (removed per request): there used to be a
    `ProductMeta.highlightsKeys` per product **type** (e.g. malas always showed "Supports
    mantra meditation" / "Natural Bodhi seed beads" / "Hand-strung with intention",
    identical on every mala regardless of admin input) rendered as a bullet list right
    under the description on the PDP and listing hero. This whole mechanism (interface
    field, `PRODUCT_META_BY_TYPE`/`DEFAULT_META` entries, the i18n `PRODUCTS.HIGHLIGHTS.*`
    block, and the `.detail-highlights`/`.product-hero__highlights` template blocks +
    CSS) was deleted. The admin's own `product.description` (or `metadata.includes`) is
    now the only source of that kind of detail — nothing generic is auto-appended.
  - **Spec sheet bullets (parsed from the bowl NAME):** `ProductPresentation.specs:
    SpecLine[]` (via `buildSpecLines`) renders a bullet list right under the title on both
    the PDP (`.detail-specs`) and the list page's inline hero (`.product-hero__specs`):
    **Gamme / Note+Chakra / Fréquence / Poids / Diamètre** (matching the live-site
    reference; no engraving-motif suffix and no "Fabrication"/"Fourni avec" lines). These
    are a **Tibetan-bowl** concept — `buildSpecLines` returns `[]` for any product whose
    `TYPE_TO_CATEGORY[product.type] !== 'bowls'`, so the list is hidden for jewellery/
    wellness/instruments. Sources (deliberately name-first so the admin only needs to type
    a correctly-formatted name):
    - **Gamme** ← `product.type` (the finish sub-category), via `GAMME_LABEL_BY_TYPE`;
      links to `/products?type=<slug>`.
    - **Note** ← parsed from the name's "Note X" token by **`parseBowlName`** (handles both
      the FR "Note Do …" and EN "Note C …" titles, and space- or dash-separated names).
    - **Chakra** ← the note's fixed 7-note↔7-chakra correspondence (`NOTE_TO_CHAKRA`),
      falling back to the stored `product.chakra`; shown as the **name only**
      (`CHAKRA_NAME_LABEL`, e.g. "Sacral") → value reads "D / Sacral"; links `?chakra=<key>`.
    - **Fréquence / Poids / Diamètre** ← parsed from the name's `… Hz` / `… g[m]` / `… mm|cm`
      tokens (fallbacks: `metadata.frequency`, `product.weight` grams, `product.diameter`
      cm). Diamètre keeps the unit written in the name ("172 mm").
    - **Fourni avec…** ← a final **label-less** line (`{ value: INCLUDED_ACCESSORY[l2] }`,
      "Fourni avec un bâton simple et un coussin support") added for every bowl. `SpecLine.labelKey`
      is **optional**; a line with no `labelKey` renders its value alone (both spec templates
      guard `<strong *ngIf="spec.labelKey">`). Client: bâton + coussin ship with all bowls.
    Display lookups (`NOTE_LABEL`, `CHAKRA_NAME_LABEL`, `GAMME_LABEL_BY_TYPE`,
    `INCLUDED_ACCESSORY`) resolve by `lang` (`en`/`fr`), so specs render in the current
    language even if the parsed name is in the other; only the row labels (`PRODUCTS.SPECS.*`,
    incl. `WEIGHT`/`DIAMETER`) are i18n keys. Note the value is plain text (no translate pipe)
    — that's why the chakra uses the name map, not `CHAKRA_MAP` (whose `CHAKRAS.*` keys would
    render verbatim).

## Conventions & gotchas
- Add new routes here and guard them appropriately. New top-level features get their own
  lowercase folder with the `feature.ts/html/css` triplet.
- Don't fetch in `app.config`/guards beyond what's there; data fetching belongs in services.
- `signin/` renders its steps (login / signup / OTP / forgot / reset) via `*ngIf` on
  `mode`, so the signup form — including the `<div id="signup-recaptcha">` reCAPTCHA host —
  is destroyed and recreated whenever `mode` changes. `renderRecaptcha()` therefore keys
  off whether that host element is empty (not a cached widget id) and is re-invoked after
  returning to signup (`switchMode`, `onCancelOtp`); otherwise the widget fails to render
  on a recreated host (e.g. cancelling OTP back to signup).
- **OTP resend is routed by the host, per flow.** Registration resend → `onResendOtp()`
  (`/auth/resend-verification-otp`); **password-reset** resend → `onResendResetOtp()`
  (`/auth/forgot-password`, which regenerates the account's `passwordResetOtp`). Don't wire
  reset resend to the registration endpoint: that sends a verification code bound to the
  pending-registration table, which never matches the reset OTP `reset-password` validates.

## Related
- `services/MEMORY.md`, `admin/MEMORY.md`, `shared/MEMORY.md`, steering `frontend.md`.
