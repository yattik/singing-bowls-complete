# Security Fixes — Critical Issues

This document records the critical security fixes applied to the backend, and the
manual follow-up actions that still need to be completed by a maintainer.

> **Status:** Code changes applied and type-checked. Two manual follow-ups
> (credential rotation + DB migration) are **still required** — see the bottom
> of this file.

---

## Summary of changes

| # | Severity | Issue | Status |
|---|----------|-------|--------|
| 1 | Critical | Live email (Brevo) credentials committed to git | ✅ Code fixed · ⚠️ Manual rotation required |
| 2 | Critical | Payment endpoints had no authentication / ownership check | ✅ Fixed |
| 3 | Critical | `GET /orders/:id` IDOR — any order's PII readable by id | ✅ Fixed |
| 4 | Critical | OTP brute-force → account takeover | ✅ Code fixed · ⚠️ DB migration required |

---

### 1. Leaked live credentials

**Problem:** `.env.example` (tracked in git) contained the **real, working Brevo
SMTP key and user** — byte-for-byte identical to the production `.env`. Anyone who
ever cloned the repo could send email as the shop (phishing, reset spoofing).

**Fix:** Replaced the real values in `.env.example` with placeholders and added a
"never commit real values" note.

- `.env.example`

---

### 2. Unauthenticated payment endpoints

**Problem:** Every endpoint in `payments.controller.ts`
(`create-intent`, `verify-intent`, `paypal/create-order`, `paypal/capture-order`)
was open. Any anonymous caller who knew an `orderId` could drive another
customer's payment lifecycle or harvest Stripe `clientSecret`s.

**Fix:**
- All four endpoints now run under `OptionalJwtAuthGuard` and pass the caller's
  id into the service.
- Added `assertOrderAccess()` in the service: an order owned by a registered user
  (`userId` set) can only be acted on by that user.
- `capturePayPalOrder()` and `verifyPaymentIntent()` now resolve and authorize the
  order **before** calling PayPal/Stripe, so nobody can settle or probe someone
  else's payment.
- Guest orders (no `userId`) keep working — the order id acts as the access secret,
  consistent with the existing guest-checkout flow.

- `src/payments/payments.controller.ts`
- `src/payments/payments.service.ts`

---

### 3. IDOR on `GET /orders/:id`

**Problem:** The endpoint had no guard and no ownership check. Given an order
UUID, anyone could read full name, shipping address, email, phone, line items,
and payment record (PII / GDPR exposure).

**Fix:** Added `findOneForRequester()` which enforces:
- Admins may view any order.
- An order owned by a registered user is only visible to that user.
- Guest orders (no `userId`) are gated by the order id.

The internal `findOne()` is untouched, so cancel / complete-free / payment flows
keep working.

- `src/orders/orders.controller.ts`
- `src/orders/orders.service.ts`

---

### 4. OTP brute-force → account takeover

**Problem:** `verify-email` and `reset-password` (the OTP-consuming endpoints) had
**no rate limit and no attempt counter**. A 6-digit OTP (1,000,000 combinations)
valid for 10 minutes could be brute-forced by anyone who knew the victim's email.

**Fix (defense in depth):**
- Added `@Throttle({ default: { limit: 5, ttl: 300 } })` to both endpoints.
- Added per-OTP attempt counters (`passwordResetAttempts` on `User`,
  `otpAttempts` on `PendingRegistration`). After 5 wrong guesses the code is
  invalidated — this stops a distributed / IP-rotating attacker that a per-IP
  limiter alone wouldn't. Counters reset whenever a fresh code is issued.

- `src/auth/auth.controller.ts`
- `src/auth/auth.service.ts`
- `src/users/entities/user.entity.ts` (new column `passwordResetAttempts`)
- `src/auth/entities/pending-registration.entity.ts` (new column `otpAttempts`)

---

## ⚠️ Manual follow-up actions (REQUIRED)

These cannot be done in code and must be performed by a maintainer.

### A. Rotate the Brevo SMTP key — do this immediately

The key was present in git history, so it must be treated as **compromised**.
Scrubbing the file does **not** remove it from past commits.

1. Generate a new Brevo SMTP key and update the production `.env`.
2. Revoke the old key in the Brevo dashboard.
3. Purge the secret from git history (`git filter-repo` or BFG Repo-Cleaner),
   then force-push and have all collaborators re-clone.
4. While auditing history, rotate anything else that ever sat in a tracked file
   (JWT secrets, DB password) as a precaution.

### B. Apply the database migration for the new columns

Production runs with `DB_SYNCHRONIZE=false`, so the two new columns will **not**
be created automatically (development auto-syncs). Run this once against
production before deploying:

```sql
ALTER TABLE users
  ADD COLUMN "passwordResetAttempts" integer NOT NULL DEFAULT 0;

ALTER TABLE pending_registrations
  ADD COLUMN "otpAttempts" integer NOT NULL DEFAULT 0;
```

(Or add an equivalent TypeORM migration under `migrations/` and run it as part of
the deploy.)

---

## Not yet addressed (recommended next)

These were identified in the review but are **out of scope** for this critical
pass. Track separately:

- **High:** `@Exclude()` is inert because no `ClassSerializerInterceptor` is
  registered — `/auth/me` and `/users/me` leak `passwordHash` and reset/verify
  OTPs to the logged-in user. One-line fix in `main.ts`.
- **Medium:** Refresh tokens are never revoked (`logout` is a no-op).
- **Medium:** Over-broad CORS (`*.trycloudflare.com` + hardcoded localhost) with
  `credentials: true`.
- **Low:** `Math.random()` used for OTPs and order numbers — use `crypto.randomInt`.
- **Low:** DB SSL `rejectUnauthorized: false`; PayPal SDK logs request bodies.
