# email — Memory

**Responsibility:** Transactional email via **SMTP** (`@nestjs-modules/mailer` +
`nodemailer`) using Handlebars templates. Default provider: **Mailjet**.
Injected by other modules; no controller.

**Key files:**
- `email.module.ts` — configures `MailerModule` (SMTP transport via `SMTP_HOST`/`SMTP_PORT`,
  default from address/name, Handlebars adapter pointing at `templates/`). Exports `EmailService`.
- `email.service.ts` — `sendVerificationEmail`, `sendPasswordResetEmail`,
  `sendOrderConfirmation`, `sendShippingNotification`, `sendContactEmail`,
  `sendRestockRequestEmail`.
- `templates/*.hbs` — `verification`, `password-reset`, `order-confirmation`,
  `shipping-notification`. `order-confirmation` branches on an `isPickup` context flag
  (`sendOrderConfirmation` passes `order.deliveryMethod === 'pickup'`): pickup shows a
  "Store Pickup" block (Cucq address, by appointment/RDV) and "Free" postage instead of
  the shipping address + `shippingCost`.

**Conventions & gotchas:**
- **DEV MODE:** if `SMTP_USER`/`SMTP_KEY` are missing or contain
  `example.com`, email is disabled and the would-be message (incl. OTP) is **logged to the
  console** instead of sent — handy for local dev/testing.
- Auth/order callers wrap email sends in try/catch and treat them as **non-blocking**:
  a failed email must not fail registration, order creation, or payment. Keep that.
- `sendContactEmail` sends to `ADMIN_EMAIL` with `replyTo` the sender.
- `sendRestockRequestEmail(productTitle, productSku, requesterEmail)` — same
  `ADMIN_EMAIL`/`replyTo` shape as `sendContactEmail`; called by `../restock/`
  only after it has already decided (via its own per-product/email cooldown)
  that the request isn't a repeat/spam send.
- Uses config keys `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_KEY`, `EMAIL_FROM`,
  `EMAIL_FROM_NAME`, `ADMIN_EMAIL`, `FRONTEND_URL` (links in templates).
  Never log/echo the SMTP key value.
- SMTP host/port are configurable (defaults: `in-v3.mailjet.com` / `587`), so switching
  providers only requires `.env` changes. Use port `2525` if the host blocks `587`.
  For Mailjet, `SMTP_USER` = API Key and `SMTP_KEY` = Secret Key.

**Depends on:** `@nestjs-modules/mailer`, `ConfigService`, `User`/`Order` types.
**Used by:** `auth`, `orders`, `payments`, `admin` (status→shipped), `contact`, `restock`.

**Related:** `../auth/MEMORY.md`, `../orders/MEMORY.md`, `../restock/MEMORY.md`,
steering `tech.md` (config keys).
