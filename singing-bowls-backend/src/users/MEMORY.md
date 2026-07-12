# users — Memory

**Responsibility:** Authenticated user profile and the per-user **address book**. Owns
the `User` and `UserAddress` entities (the `User` entity is the central table referenced
by auth, orders, cart, store credit, discounts).

**Key files:**
- `users.controller.ts` — all routes JWT-guarded, under `/users`:
  `GET/PATCH /me`, and `GET/POST/PATCH/DELETE /me/addresses[/:id]`.
- `users.service.ts` — `findOne`, `update`, and address CRUD (single-default enforcement).
- `entities/user.entity.ts` — see fields below.
- `entities/user-address.entity.ts` — `fullName`, address lines, city/state/postal,
  `country` (2-char), `phone`, `isDefault`; `ManyToOne User` (cascade delete).

**Contracts / data (`User`):** `id` (uuid), `email` (unique), `passwordHash`
(`@Exclude`), `firstName`/`lastName`/`displayName`, `profilePhoto`, `authProvider`
(`email`|`google`), `googleId`, email-verification fields (`emailVerified`,
`emailVerificationOtp`, …), password-reset fields (`passwordResetOtp`,
`passwordResetAttempts`, …), `isAdmin`, **consent** (`acceptedTerms`, `termsAcceptedAt`,
`termsVersion`, `acceptsMarketing`, `marketingConsentAt` — captured at sign-up; see
`../auth/MEMORY.md`), **`storeCreditBalance`** (`decimal(10,2)`, authoritative — mutated
only under lock by store-credit), `lastLoginAt`, timestamps, soft-delete `deletedAt`.
Relations: `addresses`, `orders`, `cartItems`.

**Conventions & gotchas:**
- `PATCH /me` **strips privileged/sensitive fields** (`isAdmin`, `passwordHash`,
  `googleId`, `authProvider`, OTP/reset tokens, ids, timestamps) before saving — users
  must never self-promote or change auth identity. Keep that allow-list behaviour.
- Setting an address `isDefault` unsets the previous default for that user.
- Never expose secret/OTP columns in responses (entity `@Exclude` + sanitize).
- `storeCreditBalance` is **read here but written only by the store-credit module**
  (inside pessimistic-locked transactions). Don't mutate it directly elsewhere.

**Depends on:** `auth` (JWT guard populates `req.user`).
**Used by:** `auth`, `orders`, `cart`, `store-credit`, `discount-codes`, `admin`.

**Related:** `../auth/MEMORY.md`, `../store-credit/MEMORY.md`, steering `backend.md`.
