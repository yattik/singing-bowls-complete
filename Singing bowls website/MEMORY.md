# Frontend (Singing bowls website) — Memory

**Responsibility:** Angular 20 single-page app — the AUMSHOP **storefront + admin panel**.
Talks to the NestJS API at `environment.apiUrl` (`/api/v1`). Note: this directory name
**contains spaces** — quote it in shell commands.

## Bootstrap & wiring

- `src/main.ts` — `bootstrapApplication(App, appConfig)`.
- `src/app/app.config.ts` — DI providers: `provideRouter(routes, scroll-to-top)`,
  `provideHttpClient(withFetch(), withInterceptorsFromDi())`, the `AuthInterceptor`
  (`HTTP_INTERCEPTORS`), an **`APP_INITIALIZER`** that runs `AuthService.initializeAuthState()`
  before the app starts, Google social-login config (`SOCIAL_AUTH_CONFIG`), and
  `provideTranslateService` (i18n loader → `./assets/i18n/*.json`).
- `src/app/app.ts` — root `App` shell: language switch (`en`/`fr`), live cart count, and
  the user menu (subscribes to `CartService` + `AuthService` observables).
- `src/environments/environment.ts` (dev) / `environment.prod.ts` (prod). Hold `apiUrl`,
  `mediaBaseUrl` (public S3 media bucket root — same bucket the API resolves product media
  from; used for static site media such as the buying-guide video under `site/`), and
  **client-side public keys** (Stripe publishable, Google client id, PayPal client id,
  reCAPTCHA site key). Reference these by name; don't copy literals into docs.

## Architecture conventions

- **Standalone components only** (no NgModules). Each component imports its own deps.
  File naming is lowercase triplets: `feature.ts` / `feature.html` / `feature.css`
  (specs are `*.spec.ts`).
- **Singleton services** use `@Injectable({ providedIn: 'root' })`.
- **State** lives in RxJS `BehaviorSubject`s inside services, exposed as `*$` observables
  (e.g. `AuthService.currentUser$`, `CartService.cartItems$`). Components subscribe.
- **All HTTP** goes through services using `environment.apiUrl`. The `AuthInterceptor`
  injects `Authorization: Bearer` + `Accept-Language` and transparently refreshes the
  access token on 401 — never attach tokens by hand.
- **Auth tokens** live in `localStorage` (`accessToken`, `refreshToken`, `currentUser`).
- **i18n**: user-facing strings are translation keys in `src/assets/i18n/{en,fr}.json`;
  use the translate pipe, don't hard-code copy.
- **Page width**: `styles.css` `:root` exposes **`--page-max: 1440px`** — the shared shell
  every centred section uses (`max-width: var(--page-max); margin: 0 auto`). Home's brand
  story, collection grid, featured grid and USP cards all use it, so the sections stay
  aligned instead of some going edge-to-edge on ultra-wide / zoomed-out viewports (browser
  zoom below 100% inflates the CSS viewport). Prefer the token over new hard-coded caps.
- **Responsive storefront**: desktop layout rules remain authoritative above `920px`.
  The root shell adds an off-canvas navigation at `<=920px`, while customer-facing
  components layer compact layouts at `<=720px` / `<=600px` and narrow-phone fixes near
  `480px`. Keep responsive changes in max-width media queries so desktop presentation
  does not regress.

## Where things are (see the nested MEMORY.md files)

- `src/app/MEMORY.md` — route table + feature-component map + the app state model.
- `src/app/services/MEMORY.md` — API clients + state services (auth, products, order,
  payment, store-credit, user, toast) and the **legacy** `mock-database.service`.
- `src/app/admin/MEMORY.md` — admin UI + `admin/services/admin.service.ts`.
- `src/app/shared/MEMORY.md` — reusable components (product cards, toast, dialog).
- `src/app/cart/cart.ts` hosts both `CartService` (state) and `CartComponent`.
- `src/app/products/product-catalog.ts` hosts `ProductCatalogService`, the **single source
  of truth for the product taxonomy** (4 categories + sub-categories, labels, icon paths and
  the `TAXONOMY_CONTENT` category copy), the chakra map, and `buildProductPresentation`.
  Category/sub-category artwork: `public/category-icons/<slug>.webp` — one file per slug.
  It is mirrored server-side by `singing-bowls-backend/src/products/taxonomy.constants.ts`.

## Commands & verification

```bash
npm install
npm start         # ng serve -> http://localhost:4200  (run in a real terminal, it blocks)
npm run build     # verify changes this way from an automated shell
npm test          # Karma/Jasmine
```

The production build's initial-bundle budget warns at `1.1MB` and errors at `1.2MB`;
component-style budgets remain at their existing limits.

## Deployment (prod)

The production frontend is **not connected to git** — there is no automatic deploy. It's
hosted on **AWS S3 + CloudFront** (`d3i96686m4gcw1.cloudfront.net`) and updated **only by a
manual AWS deploy**: `npm run build` → upload `dist/` to the S3 bucket → invalidate the
CloudFront cache (the owner does this; an agent can't from here). Editing/committing
`environment.prod.ts` (e.g. `apiUrl`, Stripe publishable key) changes only the repo source
— the change is **not live** until that manual AWS step runs. A git push never deploys the
frontend. (The backend deploys separately via Render — see steering `tech.md`.)

## Gotchas

- `services/mock-database.service.ts` is **legacy** (localStorage mock + hard-coded test
  users). Real auth/orders use the backend — don't wire new features to it.
- Some backend endpoints return data **directly** while a couple of older frontend calls
  still expect a `{ data: ... }` wrapper (see `PaymentService.createPaymentIntent` vs
  `AuthService`). Check the actual response shape when integrating.
- The frontend duplicates the backend's shipping math (free ≥ €200, then weight bands) in
  `CartService` for display — keep the two in sync if the rule changes.

## Related
- Steering: `.kiro/steering/frontend.md`, `tech.md`, `product.md`, `structure.md`.
- Backend counterpart: `../singing-bowls-backend/MEMORY.md`.
