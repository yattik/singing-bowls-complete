# Backend (singing-bowls-backend) — Memory

**Responsibility:** NestJS + TypeORM + PostgreSQL REST API for AUMSHOP. Owns auth,
catalogue, cart, orders, payments (Stripe/PayPal), discounts, store credit, email,
media, and the admin API. All routes are under the global prefix **`/api/v1`**.

## Bootstrap & wiring

- `src/main.ts` — creates the app with `rawBody: true` (Stripe webhooks), sets global
  prefix `api/v1`, applies `helmet`, CORS (allow-list from `FRONTEND_URL` +
  `localhost:4200` + `*.trycloudflare.com`), a global `ValidationPipe`
  (`whitelist`, `forbidNonWhitelisted`, `transform`), a global `AllExceptionsFilter`,
  and Swagger at `/api/docs`. Listens on `PORT` (default 3000).
- `src/app.module.ts` — `ConfigModule` (global, `.env`), `TypeOrmModule.forRootAsync`
  (Postgres; `synchronize` ON in dev or when `DB_SYNCHRONIZE=true`; `ssl` when
  `DB_SSL=true`; entities auto-loaded via glob), `ThrottlerModule` (+ global
  `ThrottlerGuard`), then imports every feature module.

## Module index (each has its own MEMORY.md in `src/<module>/`)

| Module | Route base | What it owns |
|--------|-----------|--------------|
| `auth` | `/auth` | register/OTP-verify, login, Google, refresh, password reset; JWT guards/strategy |
| `users` | `/users` | profile (`/me`) + address book; all routes JWT-guarded |
| `products` | `/products` | public catalogue: list/filter/search/featured/bulk/detail, i18n + media |
| `cart` | `/cart` | guest (sessionId) + user cart; merge on login |
| `orders` | `/orders` | order creation (tx), lifecycle, stock deduct/restore, shipping calc |
| `payments` | `/payments` | Stripe intent + webhook + verify; PayPal create/capture; refunds |
| `discount-codes` | `/discount-codes` | validate (cart) + admin CRUD; usage limits |
| `store-credit` | `/store-credit` | per-user balance + ledger; admin issue |
| `featured-products` | `/featured-products` | public featured list (separate table) |
| `admin` | `/admin` | dashboard stats, product CRUD, order admin (JWT + Admin guard) |
| `contact` | `/contact` | contact form → email |
| `restock` | `/restock` | "notify me when back in stock" requests → email, with a per-product/email cooldown |
| `health` | `/health` | lightweight liveness check (no DB); `@SkipThrottle`; used by uptime pingers |
| `email` | (no controller) | Brevo SMTP + Handlebars templates; injected by others |
| `media` | (service only) | AWS S3 upload/delete |
| `common` | — | global exception filter |
| `seeds` | (scripts) | DB seed scripts run via npm |

## Data model (TypeORM entities = schema)

Core tables: `users`, `user_addresses`, `pending_registrations`, `products`,
`product_translations` (unique `productId+language`), `product_media`, `cart_items`,
`orders`, `order_items`, `payments` (1-1 with order), `discount_codes`,
`discount_code_usages`, `store_credit_transactions`, `featured_products`,
`restock_requests` (unique `productId+email`).
Money is `decimal(10,2)` in **EUR**. `users`/`products`/`orders` use soft delete /
status flags. See each module's `entities/` + MEMORY.md for fields.

## Cross-cutting flows (read before touching money/stock/auth)

**Auth:** `POST /auth/register` (reCAPTCHA-checked) stores a `PendingRegistration` +
6-digit OTP (10 min) — **no `User` row yet**. `POST /auth/verify-email` (OTP) creates the
real `User`. Google login verifies the ID token and links/creates a user. Password reset
is OTP-based. OTP brute force is capped at `MAX_OTP_ATTEMPTS = 5`. Tokens: short-lived
access (`JWT_SECRET`/`JWT_EXPIRATION`) + refresh (`JWT_REFRESH_SECRET`).

**Checkout → payment → fulfilment** (the critical path):
1. `POST /orders` validates stock, computes shipping via `orders/shipping.util.ts`
   (weight tier × destination zone: FR / EU+CH / UK+non-EU Europe / Rest of World; free
   only for mainland France ≥ `FREE_SHIPPING_THRESHOLD`; pickup free; > 30 kg → 400 asking
   for a custom quote), applies a discount **or** store
   credit (mutually exclusive), and — in **one transaction** — creates the order +
   reserves (debits) store credit. Order starts `pending`. Stock is **not** deducted yet.
2. Payment: Stripe `create-intent` / PayPal `create-order`, then the client pays.
3. On confirmed payment (Stripe webhook **or** `verify-intent` fallback; PayPal capture):
   **deduct stock** (idempotent, locked). If stock deduction fails → **automatic refund**
   and the order goes `payment_failed`/`refunded`. On success → order `paid`, **record**
   discount-code usage (only now), send confirmation email.
4. Cancel/fail/refund paths **release** the discount usage and **return** reserved store
   credit. Every step is idempotent so duplicated webhooks/retries are safe. The old
   scheduled sweep (`OrdersCleanupService` `@Cron`) that auto-cancelled stale `pending`
   orders was **removed** — it kept the serverless DB (Neon) awake by querying every 15
   min around the clock. `OrdersService.expireStalePendingOrders(minutes)` still exists
   and can be triggered manually, but nothing runs it automatically now.
5. `POST /orders/:id/complete-free` settles a €0 (fully store-credit-covered) order with
   no payment provider.

**Invariants to preserve:** order-money mutations run in DB transactions with
`pessimistic_write` locks; stock and store-credit/discount changes are idempotent
(guarded by `stockDeducted`/`stockRestored` flags and ledger/usage lookups); object
access is ownership-checked to prevent IDOR (`assertOrderAccess`,
`findOneForRequester`).

## Conventions & gotchas

- Add new modules to `app.module.ts`. Keep the `*.module/controller/service + dto/ +
  entities/` layout. Decorate endpoints with Swagger `@ApiTags`/`@ApiOperation`.
- Language is resolved from the `Accept-Language` header (`en`/`fr`/`de`, default `en`).
- The `featured` flag is mirrored in **two** places (`products.featured` and the
  `featured_products` table) — admin code keeps them in sync; do the same.
- `synchronize` can alter/drop columns — never leave `DB_SYNCHRONIZE=true` on in prod.
- **Do not read or edit the real `.env` file** (agents): it holds live secrets. Use
  `.env.example` for the documented key list, refer to config keys by name, and read
  values at runtime via `ConfigService`. If a config value must change, ask the owner to
  edit `.env` themselves.

## Related
- Steering: `.kiro/steering/backend.md`, `tech.md`, `product.md`.
- Frontend counterpart: `Singing bowls website/MEMORY.md`.
- Supporting dirs: `migrations/`, `sql/`, `scripts/`, `data/`, `docs/` (some docs stale).
  `migrations/retaxonomy-product-categories.sql` re-tags products onto the 4-category
  taxonomy (`src/products/taxonomy.constants.ts`) — a **data** migration, must be run on the
  live DB after deploying the taxonomy change.

## Hosting / uptime

- **Render free tier** spins down the service after ~15 min of inactivity. **UptimeRobot**
  (uptimerobot.com) pings `https://singing-bowls-complete-deploy.onrender.com/api/v1/health`
  every **5 minutes** to keep it awake, ensuring customer requests aren't delayed by cold
  starts. (cron-job.org was used previously but consistently returned 429 from Render's
  edge rate limiter — UptimeRobot's distributed IPs resolve this.)
