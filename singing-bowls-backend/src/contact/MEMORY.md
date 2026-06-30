# contact — Memory

**Responsibility:** Public "contact us" form endpoint that forwards a message to the
shop's admin inbox via email.

**Key files:**
- `contact.controller.ts` — `POST /contact` (`@HttpCode(200)`). Defines the inline
  `ContactDto` (`name` ≤100, `email` valid, `message` ≤2000, all required/validated) and
  calls `EmailService.sendContactEmail`.
- `contact.module.ts` — wires the controller with `EmailModule`.

**Conventions & gotchas:**
- No persistence — the message is emailed, not stored. The email goes to `ADMIN_EMAIL`
  with the sender as `replyTo`.
- Public + validated + rate-limited by the global throttler; keep input bounds to limit
  abuse. In email DEV MODE the message is logged instead of sent.

**Depends on:** `EmailService` (`../email/`), global `ValidationPipe`.
**Used by:** the storefront contact page.

**Related:** `../email/MEMORY.md`.
