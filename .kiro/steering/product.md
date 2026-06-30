---
inclusion: always
---

# Product — AUMSHOP (Tibetan Singing Bowls E-commerce)

AUMSHOP is a multilingual e-commerce platform that sells Tibetan singing bowls and
related wellness/sound-healing products (gongs, crystal bowls, tuning forks, incense,
malas, statues, etc.). It is a full-stack app: an Angular storefront + admin panel
backed by a NestJS REST API.

## What the platform does

- **Storefront**: browse/search/filter a product catalogue, view product detail
  (images, audio samples, videos), add to cart as a guest or signed-in user, check
  out, and pay with **Stripe** (card) or **PayPal**.
- **Accounts**: email/password registration with **email OTP verification**, Google
  sign-in, password reset via OTP, saved shipping addresses, order history, and a
  **store-credit** balance.
- **Admin panel**: dashboard stats, product CRUD (with multi-language content and
  media), featured-product management, order management (status, tracking, emails),
  discount codes, and issuing store credit (e.g. for returns).

## Core domain concepts (shared vocabulary)

- **Product** — has a `sku`, `slug`, `categorySlug`, `typeSlug`, optional `chakra`,
  pricing, stock, weight/diameter, plus **translations** (per language) and **media**
  (image/audio/video). `featured` + `isActive` flags control visibility.
- **Cart** — belongs to either a signed-in user (`userId`) or a guest (`sessionId`).
  Guest carts **merge** into the user cart on login.
- **Order** — immutable snapshot of purchased items + shipping/billing + pricing
  (subtotal, shipping, discount, store credit, total). Has a lifecycle status:
  `pending → paid → processing → shipped → delivered`, plus `cancelled`, `refunded`,
  `payment_failed`.
- **Payment** — one per order; Stripe or PayPal. Drives the order's paid/failed state.
- **Discount code** — percentage off the product subtotal (max 50%), with usage limits.
- **Store credit** — a per-user money balance with an append-only transaction ledger;
  usable at checkout. **Mutually exclusive with discount codes** on a single order.

## Business rules worth knowing up front

- Prices and balances are in **EUR**.
- **Free shipping** at/above an order threshold (default €200); otherwise shipping is
  charged by total weight (Colissimo-style weight bands).
- A discount code's usage slot is only consumed **after payment succeeds**, so a
  failed/cancelled order never locks a customer out of retrying.
- Store credit is **reserved (debited) at order creation** to prevent double-spend,
  and **returned** if the order fails, is cancelled, or refunded.
- Content is multilingual; **English (`en`) and French (`fr`)** are the active
  storefront languages (backend also recognises `de`).

## Who uses it

- **Customers** (guest or registered) — shop, pay, track orders, manage store credit.
- **Admins** — users whose email is listed in `ADMIN_EMAILS` (auto-promoted on server
  startup) or flagged `isAdmin`. Admin routes/endpoints are guarded.

> This file is always-on context. For how things are built and run, see `tech.md`.
> For where everything lives and how the memory system works, see `structure.md`.
