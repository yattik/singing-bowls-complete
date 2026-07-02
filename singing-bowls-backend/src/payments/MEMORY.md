# payments — Memory

**Responsibility:** Payment processing via **Stripe** (cards) and **PayPal**. Confirms
payment, drives the order to `paid`/`failed`/`refunded`, deducts stock on success,
auto-refunds when stock can't be honoured, and releases discount/store-credit on failure.

**Key files:**
- `payments.controller.ts` — `/payments`: `POST create-intent`, `POST verify-intent`
  (local-dev fallback when webhooks can't reach localhost), `POST webhook` (Stripe, raw
  body + signature), `POST paypal/create-order`, `POST paypal/capture-order`. Payment
  actions use `OptionalJwtAuthGuard` + ownership checks.
- `payments.service.ts` — Stripe + PayPal clients and all logic (below).
- `entities/payment.entity.ts` — 1-1 with `Order`; `paymentProvider` (stripe|paypal),
  `stripePaymentIntentId`, `paypalOrderId`, `status`
  (`pending|succeeded|failed|refunded|partially_refunded`), `amount`, `amountRefunded`,
  `currency`, `paymentMethod`, `failureReason`, `metadata` (jsonb).

**Flows:**
- **Stripe:** `create-intent` creates a PaymentIntent (`amount = order.total*100`) + a
  `pending` payment row. Confirmation arrives via the **webhook** (`payment_intent.
  succeeded` / `.payment_failed` / `charge.refunded`) or, in local dev, via
  `verify-intent` (retrieves the intent and runs the same handler).
- **PayPal:** `create-order` builds an amount breakdown (itemTotal+shipping(+tax)−discount
  must equal total, else PayPal rejects with `PAYMENT_AMOUNT_NOT_PATTERN_MATCHING_ITEM_AMOUNT`)
  and reuses an existing pending PayPal payment (idempotent); `capture-order` captures after
  approval. **Store credit is folded into the breakdown's single `discount` bucket**
  (`discountTotal = discount + storeCreditApplied`) — store credit already reduced
  `order.total`, so without this an order paid partly with store credit fails creation.
  Discount codes and store credit are mutually exclusive, so the one bucket is unambiguous.
- **On confirmed success:** `deductStockForOrder` → if it throws (sold out), **automatic
  refund** (Stripe refund / PayPal refundCapturedPayment) and order →
  `refunded`/`payment_failed`. Otherwise `markPaymentSucceeded` (atomic guarded update) →
  order `paid` → **record discount-code usage** (only now) → confirmation email.
- **On failure/refund:** mark payment failed/refunded → order `payment_failed`/`refunded`
  → restore stock → release discount usage → return reserved store credit.

**Conventions & gotchas:**
- `assertOrderAccess` blocks IDOR: a registered-user order can only be paid/captured by
  its owner; guest orders are keyed by id. Always call it before provider calls.
- **Idempotency everywhere:** `markPaymentSucceeded` uses a conditional UPDATE excluding
  terminal statuses; success/fail/refund handlers no-op if already in a terminal state —
  webhook + verify-intent can both fire safely.
- Discount usage is recorded **only after a confirmed paid state** (single source of truth
  so failed/cancelled orders never consume a slot). Releases are defensive + idempotent.
- Webhook needs the **raw body** (`rawBody: true` in `main.ts`) and `STRIPE_WEBHOOK_SECRET`.
- Currency/amount: Stripe is in minor units (`*100`); EUR throughout.
- **PayPal sandbox vs live is chosen by `NODE_ENV`** (`production` → `Environment.Production`,
  else `Environment.Sandbox`) — there is no separate `PAYPAL_MODE` flag. The
  `PAYPAL_CLIENT_ID`/`PAYPAL_CLIENT_SECRET` must match that environment, and the backend
  client id must be the same PayPal app as the frontend `paypalClientId`. There is **no
  PayPal webhook** — capture is confirmed synchronously in `capture-order`.

**Tests:** `payments.service.spec.ts` covers the PayPal flow end-to-end with the PayPal SDK
mocked: breakdown reconciliation (plain / discount / store-credit), idempotent reuse, IDOR
guards, capture success → paid, stock-failure auto-refund, non-COMPLETED failure, and
terminal-state idempotency. Run with `npm test`.

**Depends on:** `Payment`/`Order`/`Product` repos, `OrdersService` (stock),
`DiscountCodesService`, `StoreCreditService`, `EmailService`, Stripe + PayPal SDKs,
config (`STRIPE_*`, `PAYPAL_CLIENT_ID/SECRET`, `NODE_ENV` → PayPal sandbox vs prod).
**Used by:** checkout/payment UI.

**Related:** `../orders/MEMORY.md`, `../discount-codes/MEMORY.md`,
`../store-credit/MEMORY.md`, steering `backend.md`.
