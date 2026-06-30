# cart — Memory

**Responsibility:** Shopping cart for both **guests** (`sessionId`) and **signed-in
users** (`userId`), including merging a guest cart into the user cart at login.

**Key files:**
- `cart.controller.ts` — `/cart` under `OptionalJwtAuthGuard` (works signed-in or guest):
  `GET /` (`?sessionId`), `POST /` (add), `PATCH /:id` (qty), `DELETE /:id` (remove),
  `DELETE /` (clear), and `POST /merge` (JWT-required: merge guest → user).
- `cart.service.ts` — cart logic + stock checks; `getCart` returns a display-shaped
  payload (`items[]`, `subtotal`, `itemCount`).
- `entities/cart-item.entity.ts` — `userId` **or** `sessionId` (one set), `productId`,
  `quantity`, `priceAtAdd`. Unique constraints `(userId, productId)` and
  `(sessionId, productId)` keep one row per product per owner.

**Contracts / data:** `:id` in PATCH/DELETE is the **cart-item id** (not productId).
`getCart` items expose `{ id, productId, quantity, price, product: { id, title, image,
stockQuantity, weightKg } }` (primary image resolved from media).

**Conventions & gotchas:**
- Ownership is enforced on mutate: a `userId` caller must own by `userId`; a guest must
  match `sessionId` — otherwise `Unauthorized`.
- `addToCart` increments quantity if the product is already in the cart; stock is checked
  against `product.stockQuantity` on add and on quantity update.
- `PATCH` with `quantity === 0` removes the item.
- **Merge** (`mergeGuestCart`): for each guest item, add to the matching user item or
  re-own it (`sessionId → null`); the frontend triggers this right after login.
- Cart stores `priceAtAdd`, but **orders recompute price from the live product** at
  creation — the cart price is display-only, not authoritative for charging.

**Depends on:** `Product` repo, `auth` (optional JWT guard).
**Used by:** storefront cart UI; checkout reads the cart before creating an order.

**Related:** `../orders/MEMORY.md`, `../products/MEMORY.md`,
`Singing bowls website/src/app/services/MEMORY.md` (front-end `CartService`).
