# orders — Memory

**Responsibility:** Order creation and lifecycle. Validates stock, computes shipping,
applies discount **or** store credit, persists an immutable item snapshot, and owns the
**idempotent stock deduct/restore** used by the payment flow.

**Key files:**
- `orders.controller.ts` — `POST /orders` (OptionalJwt: guest or user), `GET /orders`
  (user's own), `GET /orders/:id` (ownership-checked), `PATCH /orders/:id/cancel`,
  `POST /orders/:id/complete-free` (settle a €0 store-credit-covered order).
- `orders.service.ts` — `create`, `findOneForRequester`, `updateStatus`, `cancelOrder`,
  `deductStockForOrder`, `restoreStockForOrder`, `completeFreeOrder`,
  `expireStalePendingOrders` (+ private `releaseOrderReservations` shared by cancel paths).
- `dto/order.dto.ts` — `CreateOrderDto` (items + optional `deliveryMethod`
  (`delivery`|`pickup`, default `delivery`) + shipping/billing + `discountCode`,
  `storeCreditAmount`, `customerNotes`) and `UpdateOrderStatusDto`. The shipping
  address fields are `@ValidateIf(deliveryMethod !== 'pickup')` — required for delivery,
  optional for pickup (the service fills the store address).
- `entities/order.entity.ts` — `orderNumber` (`AUM-YYYYMMDD-XXXXXX`), `status` enum
  (`pending|paid|processing|shipped|delivered|cancelled|refunded|payment_failed`),
  **`deliveryMethod`** (`varchar(20)`, default `delivery`; `pickup` = collect in store,
  no postage), shipping+billing address fields, pricing (`subtotal`, `shippingCost`, `tax`,
  `discount`, `discountCode`, `storeCreditApplied`, `total`), `currency` (EUR), tracking
  (`trackingNumber`, `carrier`, `shippedAt`, `deliveredAt`), notes, and the
  **`stockDeducted` / `stockRestored`** idempotency flags. Relations: `user`, `items`,
  `payment` (1-1).
- `entities/order-item.entity.ts` — snapshot: `productSku`, `productTitle`, `quantity`,
  `unitPrice`, `subtotal`, `productImageUrl`.

**Create flow (single DB transaction):**
1. Validate each product exists and has enough stock (aggregates duplicate productIds).
2. Recompute `subtotal` and total weight from **live product prices** (not cart prices).
3. Shipping: **`deliveryMethod==='pickup'` forces `shippingCost=0`** and snapshots the
   store pickup address (`STORE_PICKUP_ADDRESS` const: 800 Avenue de la Libération, Cucq,
   62780, FR) onto the shipping fields while keeping the customer's name/email/phone.
   Otherwise (delivery): free if `subtotal ≥ FREE_SHIPPING_THRESHOLD` (default 200), else
   weight bands — `<1kg=7`, `1–3kg=12`, `3–5kg=15`, `>5kg=25` €.
4. Discount applies to **subtotal only** (not shipping); re-validated here — invalid code
   throws (no silent full-price charge). **Discount + store credit are mutually exclusive.**
5. Save order (`pending`) + items. If `storeCreditAmount`, call
   `storeCreditService.reserveForOrder(...)` **in the same transaction** (debits balance,
   sets `storeCreditApplied`, lowers `total`).
   Stock is **NOT** deducted at creation — only on payment success.

**Stock (idempotent, `pessimistic_write` locked):** `deductStockForOrder` sets
`stockDeducted=true` once (guarded SQL `stockQuantity >= qty`); `restoreStockForOrder`
reverses it once. Driven by the payment module.

**Cancel / complete-free:** `cancelOrder` (owner only, `pending`/`paid`) → status
`cancelled`, then `releaseOrderReservations` (release discount usage + reserved store
credit, restore stock — all idempotent). `completeFreeOrder` settles
`total === 0 && storeCreditApplied > 0` orders (deduct stock → `paid` → record discount
usage → confirmation email) with no provider.

**Stale-order sweep (manual only — cron removed):** orders are created `pending` *before*
payment, so an abandoned checkout (e.g. customer cancels PayPal then closes the tab) can
linger as `pending`. `expireStalePendingOrders(minutes)` cancels pending orders older than
a cutoff — it **skips orders whose payment succeeded** and uses an atomic guarded
`UPDATE ... WHERE status='pending'` (so it can't race a concurrent payment to `paid`), then
`releaseOrderReservations`. **This method is no longer run on a schedule:** the old
`OrdersCleanupService` `@Cron` (every 15 min) was removed because, with the serverless
Postgres (Neon) + a keep-alive-warmed Render app, it queried the DB every 15 min around
the clock and prevented the compute from ever suspending. The method remains callable
(e.g. from a future admin action) but nothing invokes it automatically now. The frontend
still cancels on explicit PayPal cancel/error/close, so only the tab-closed case is left
uncovered.

**Conventions & gotchas:**
- Access control: `findOneForRequester` — admins see all; a registered-user order is only
  visible to its owner; guest orders (no `userId`) are accessed by id (IDOR-safe).
- `updateStatus` (called by admin) sends a shipping email when status→`shipped` with a
  tracking number; sets `deliveredAt` on `delivered`.
- Discount-code usage is recorded by **payments** after `paid`, never at create time.

**Depends on:** `Product` repo, `EmailService`, `DiscountCodesService`, `StoreCreditService`,
`ConfigService`. (No longer uses `@nestjs/schedule` — the cron sweep was removed.)
**Used by:** `payments` (deduct/restore stock, status), `admin` (status updates).

**Related:** `../payments/MEMORY.md`, `../store-credit/MEMORY.md`,
`../discount-codes/MEMORY.md`, steering `backend.md`.
