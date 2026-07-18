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
`discount-codes`, `orders`, `orders/:id`, `users`. See `admin/MEMORY.md`.

## Feature components (storefront)

- `home/` — landing page; loads featured products.
- `products/` — catalogue list + filters; `products/product-detail/` is the PDP.
  `products/product-catalog.ts` is the **service + label maps**, not a component.
- `cart/cart.ts` — `CartComponent` (UI) **and** `CartService` (cart state) in one file.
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

## Cross-cutting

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
- **Toast** — `ToastService.toasts$` (rendered by `shared/toast`).
- **Products** — `ProductCatalogService` caches the catalogue; also exposes label maps
  (`CHAKRA_MAP`, `TYPE_MAP`, `CATEGORY_GROUPS`) and `buildProductPresentation(product, lang)`.
  - **Note/chakra:** `Product.chakra` is `ChakraKey | null`; there is **no default note**
    (a product with no backend `chakra` shows none). `chakraLabel` is `''` in that case and
    every template guards the note with `*ngIf`. Don't reintroduce a `|| 'heart'` fallback.
  - **"What's included":** admin-editable per-language list stored **only** in
    `product.metadata.includes = { en: [], fr: [] }` and resolved by
    `resolveIncludesFromMetadata(metadata, lang)` → `ProductPresentation.includesCustom`
    (plain text). There are **no per-type defaults** — when the admin sets nothing the
    list is empty and the section is hidden (`PRODUCT_META_BY_TYPE` no longer carries
    `includesKeys`). Callers must pass the active language (`translate.currentLang`) to
    `buildProductPresentation`.
  - **PDP layout:** on `product-detail`, the audio player sits directly below the price
    (above add-to-cart); the SKU/"Référence" line is intentionally not rendered.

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
