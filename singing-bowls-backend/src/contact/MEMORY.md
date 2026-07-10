# contact — Memory

**Responsibility:** Public "contact us" form endpoint that forwards a message to the
shop's admin inbox via email.

**Key files:**
- `contact.controller.ts` — `POST /contact` (`@HttpCode(200)`). Defines the inline
  `ContactDto` (`name` ≤100, `email` valid, `message` ≤2000, `captchaToken` required, all
  validated). Verifies reCAPTCHA via `CaptchaService.verify` **before** calling
  `EmailService.sendContactEmail`.
- `contact.module.ts` — wires the controller with `EmailModule` + `CaptchaModule`.

**Conventions & gotchas:**
- No persistence — the message is emailed, not stored. The email goes to `ADMIN_EMAIL`
  with the sender as `replyTo`.
- Public + validated + rate-limited by the global throttler + **reCAPTCHA-gated** to limit
  bot abuse. Captcha is skipped when `RECAPTCHA_SECRET_KEY` is unset (dev). The frontend
  contact form must send a `captchaToken` (reCAPTCHA v2 widget). In email DEV MODE the
  message is logged instead of sent.

**Depends on:** `EmailService` (`../email/`), `CaptchaService` (`../common/captcha/`),
global `ValidationPipe`.
**Used by:** the storefront contact page.

**Related:** `../email/MEMORY.md`.
