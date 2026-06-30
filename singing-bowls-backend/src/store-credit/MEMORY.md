# store-credit — Memory

**Responsibility:** Per-user store-credit money: the authoritative balance plus an
**append-only transaction ledger**. Customers spend credit at checkout; admins issue it
(e.g. for returns). Designed for concurrency safety so a balance can't be double-spent.

**Key files:**
- `store-credit.controller.ts` — `GET /store-credit/me` (own balance + history, JWT) and
  `POST /store-credit/issue` (admin: credit a customer, reason `return_refund`).
- `store-credit.service.ts` — `getBalanceAndHistory`, `issueCredit`, `reserveForOrder`,
  `releaseForOrder`. `round2()` guards float drift; `MIN_CHARGEABLE_AMOUNT = 0.50`.
- `dto/store-credit.dto.ts` — `IssueStoreCreditDto` (`userId`, `amount`, `orderId?`, `note?`).
- `entities/store-credit-transaction.entity.ts` — ledger row: `type` (credit|debit),
  `amount` (positive magnitude), `reason` (`return_refund`|`admin_adjustment`|
  `order_payment`|`order_release`), `balanceAfter`, `orderId?`, `createdByAdminId?`, `note?`.

**Model:** the **authoritative balance is `User.storeCreditBalance`** (so it can be
read/locked atomically at checkout); this table is the audit trail explaining how it got
there. Every mutation locks the user row (`pessimistic_write`).

**Operations:**
- `issueCredit(...)` — admin grant/return; locks user, increments balance, writes a
  `credit` row.
- `reserveForOrder(em, userId, requested, payableTotal, orderId)` — **debit at order
  creation** (runs in the order's transaction). Clamps to `min(requested, balance,
  total)`; keeps any payable remainder out of the un-chargeable `(0, 0.50)` range (either
  cover the whole order, or hold back enough to keep the remainder ≥ €0.50). Idempotent on
  `orderId`. Returns `{ appliedAmount, remainingTotal }`.
- `releaseForOrder(orderId)` — return reserved credit when an order is cancelled/failed/
  refunded; writes an `order_release` credit row. Idempotent (no-op if nothing reserved or
  already released).

**Conventions & gotchas:**
- Debit at **creation** (not payment) prevents spending the same balance across two
  concurrent checkouts; release covers every non-completion path (see `payments`/`orders`).
- A fully-covered order (remainder 0) is allowed and settled via
  `orders.completeFreeOrder` with no payment provider.
- Store credit and discount codes are **mutually exclusive** on one order (enforced in
  `orders.create`).
- All amounts EUR; always pass through `round2`.

**Depends on:** `User` + `StoreCreditTransaction` repos.
**Used by:** `orders` (reserve), `payments`/`orders` (release), account UI, admin.

**Related:** `../orders/MEMORY.md`, `../payments/MEMORY.md`, `../users/MEMORY.md`.
