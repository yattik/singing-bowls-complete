# discount-codes — Memory

**Responsibility:** Percentage discount codes (max 50% off the product subtotal) with
expiry and usage limits, plus admin CRUD. Tracks per-customer/total usage.

**Key files:**
- `discount-codes.controller.ts` — `POST /discount-codes/validate` (JWT — needs the user
  to check per-customer limits) and admin CRUD (`GET`/`GET /:id`/`POST`/`PATCH /:id`/
  `DELETE /:id`, all JWT + Admin guard).
- `discount-codes.service.ts` — `validate`, `recordUsage`, `releaseUsageForOrder`, CRUD.
- `dto/discount-code.dto.ts` — Create/Update/Validate DTOs.
- `entities/discount-code.entity.ts` — `code` (unique, stored UPPERCASE), `percentage`
  (≤50), `partnerName`, `minimumOrderAmount`, `maxTotalUses` (nullable = unlimited),
  `maxUsesPerCustomer` (default 1), `totalUsed`, `expiresAt`, `isActive`.
- `entities/discount-code-usage.entity.ts` — one row per consumed use:
  `discountCodeId`, `userId`, `orderId`, `usedAt`.

**Contracts / data:** `validate(code, subtotal, userId)` →
`{ valid, discountPercent, discountAmount, message? }`. Checks: exists, active, not
expired, under `maxTotalUses`, under `maxUsesPerCustomer` for this user, subtotal ≥
`minimumOrderAmount`. `discountAmount = round(subtotal * percent/100)`.

**Conventions & gotchas:**
- **`recordUsage` runs only AFTER payment succeeds** (called from `payments`/
  `completeFreeOrder`), under a pessimistic lock, idempotent on `(discountCodeId,
  orderId)`. Recording at order creation would burn the slot on failed/cancelled orders.
- `releaseUsageForOrder(orderId)` reverses a recorded usage (decrements `totalUsed`,
  deletes the usage row) when an order is cancelled/failed/refunded — idempotent.
- Codes are matched case-insensitively (compared/stored UPPERCASE).
- A discount and store credit **cannot both** apply to one order (enforced in `orders`).
- Create/update reject `percentage > 50`.

**Depends on:** `DiscountCode`/`DiscountCodeUsage` repos.
**Used by:** `orders` (validate at create), `payments` & `orders.completeFreeOrder`
(record/release usage), admin discount-codes UI.

**Related:** `../orders/MEMORY.md`, `../payments/MEMORY.md`, steering `backend.md`.
