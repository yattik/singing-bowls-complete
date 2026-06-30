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
`discount-codes`, `orders`, `orders/:id`. See `admin/MEMORY.md`.

## Feature components (storefront)

- `home/` — landing page; loads featured products.
- `products/` — catalogue list + filters; `products/product-detail/` is the PDP.
  `products/product-catalog.ts` is the **service + label maps**, not a component.
- `cart/cart.ts` — `CartComponent` (UI) **and** `CartService` (cart state) in one file.
- `checkout/` — shipping/billing form, discount + store-credit, Stripe/PayPal payment.
  Creates the order (`POST /orders`) **once** per checkout; retrying payment reuses
  `pendingOrderId` instead of creating duplicate pending orders, and navigating back to
  edit (`prevStep`/`goToStep` backward) discards it via `PATCH /orders/:id/cancel`.
- `signin/` — multi-step: login, register → OTP, forgot-password → OTP → reset.
- `otp-verification/` — reusable 6-digit OTP entry (register + reset flows).
- `account/` — profile, addresses, order history, store-credit balance.
- `about/`, `contact/`, `info/` — static/marketing + contact form.

## Cross-cutting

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
  (`CHAKRA_MAP`, `TYPE_MAP`, `CATEGORY_GROUPS`) and `buildProductPresentation`.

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

## Related
- `services/MEMORY.md`, `admin/MEMORY.md`, `shared/MEMORY.md`, steering `frontend.md`.
