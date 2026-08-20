# services — Memory (API clients + app state)

**Responsibility:** Singleton (`providedIn: 'root'`) services that wrap the backend API
and hold shared client state in RxJS `BehaviorSubject`s. All HTTP uses
`environment.apiUrl`; the `AuthInterceptor` adds auth + language headers.

**Files:**
- `auth.service.ts` — **auth + session state**. Exposes `currentUser$` / `isAuthenticated$`.
  `register`, `verifyOtp`, `resendOtp`, `login`, `googleLogin`, `forgotPassword`,
  `resetPassword`, `refreshToken`, `logout`. `register` sends consent
  (`acceptedTerms` required, optional `acceptsMarketing` + `language`); `googleLogin`
  takes an optional consent arg forwarded for Google sign-UP. Persists
  `accessToken`/`refreshToken`/`currentUser` in `localStorage`; `initializeAuthState()`
  (run by `APP_INITIALIZER`) restores the cached user and verifies in the background.
  Defines the `User` interface (incl. `acceptsMarketing`) reused across the app. NOTE:
  backend returns auth responses **directly** (not wrapped).
- `order.service.ts` — `createOrder`, `getOrders`, `getOrderById`, `cancelOrder`,
  `completeFreeOrder`, `verifyPayment` (calls `/payments/verify-intent`). Defines
  `CreateOrderData` (items + optional `deliveryMethod` (`delivery`|`pickup`) +
  shipping/billing + `discountCode` + `storeCreditAmount`; shipping address fields are
  optional since pickup omits them) and the `Order` response type (incl. `deliveryMethod`).
- `payment.service.ts` — loads Stripe.js (`loadStripe(environment.stripePublishableKey)`),
  `createPaymentIntent(orderId)`, `getStripe()`. ⚠ `createPaymentIntent` maps
  `response.data` — confirm the backend's actual shape when touching it.
- `product-api.service.ts` — product fetching (`getProducts`, `getProduct`,
  `getFeaturedProducts`, `searchProducts`, `getProductsByIds`); transforms backend →
  `FrontendProduct` and generates a chakra/type background gradient. (Overlaps with
  `products/product-catalog.ts`; that one is the cached catalogue + label maps.)
- `product-transform.service.ts` — pure mapper from a (translations+media) backend product
  to the legacy frontend shape; kg→grams, primary-image pick, language fallback.
- `store-credit.service.ts` — `getMine()` (balance + ledger), `issueCredit()` (admin).
- `user.service.ts` — `/users/me` profile + address-book CRUD.
- `toast.service.ts` — global notifications (`success`/`error`/`warning`/`info`),
  `toasts$` stream rendered by `shared/toast`.
- `mock-database.service.ts` — **LEGACY**. localStorage mock with hard-coded users/orders.
  Not used by real auth/orders. Don't build on it; candidate for removal.

**Conventions & gotchas:**
- Keep services thin HTTP wrappers + state; no UI logic. Add error handling with
  `catchError` and surface user-facing errors via `ToastService`.
- Multiple product abstractions exist (`product-api.service`, `product-transform.service`,
  `products/product-catalog.ts`). Prefer `ProductCatalogService` for catalogue/PDP needs;
  check which one a component already uses before adding a new path.
- `ProductCatalogService.requestRestock(productId, email?)` — "notify me when back in
  stock" (`POST /restock/request`). `email` is only needed for guests; omit it for a
  signed-in caller (the backend resolves the account email from the JWT). Returns
  `RestockRequestResult` (`{ success, alreadyInStock?, alreadyRequested? }`) — callers
  map these flags to i18n copy themselves, there's no server-provided message to display.
  The backend applies a per-(product, email) cooldown, not a per-email one, so asking
  about a different product is never throttled by an unrelated request.
- Don't duplicate auth/lang header logic — the interceptor owns it.

**Depends on:** `@angular/common/http`, `environment`, `@stripe/stripe-js`, RxJS.
**Used by:** feature components, guards, the root shell.

**Related:** `../MEMORY.md` (state model), `../../MEMORY.md`, steering `frontend.md`;
backend counterparts under `../../../../singing-bowls-backend/src/*/MEMORY.md`.
