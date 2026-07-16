# auth — Memory

**Responsibility:** Authentication & token issuance. Email/password registration with
**email OTP verification**, Google OAuth login, JWT access+refresh tokens, OTP-based
password reset, and the guards/strategy other modules rely on.

**Key files:**
- `auth.controller.ts` — `/auth` routes: `register`, `login`, `google`, `refresh`,
  `verify-email`, `resend-verification-otp`, `forgot-password`, `reset-password`,
  `logout`, `me`. Most are throttled (`@Throttle`).
- `auth.service.ts` — all logic (see flows below). `SALT_ROUNDS=12`, `MAX_OTP_ATTEMPTS=5`.
- `strategies/jwt.strategy.ts` — validates the access token and loads the `User`.
- `guards/jwt-auth.guard.ts` — requires a valid token.
- `guards/optional-jwt-auth.guard.ts` — sets `req.user` if a token is present, else
  `null` (used for guest-capable endpoints: cart, order create, payments).
- `guards/admin.guard.ts` — `ForbiddenException` unless `req.user.isAdmin`.
- `entities/pending-registration.entity.ts` — pre-verification holding row (email,
  passwordHash, OTP, `otpExpires`, `otpAttempts`, plus consent captured at sign-up:
  `acceptedTerms`, `termsVersion`, `acceptsMarketing`, `language`). No `User` exists
  until verified.
- `dto/auth.dto.ts` — Register/Login/Google/Refresh/ForgotPassword/ResetPassword/VerifyEmail.
  `RegisterDto` requires `acceptedTerms` (`@Equals(true)`) and takes optional
  `acceptsMarketing` + `language` (`en`|`fr`); `GoogleAuthDto` takes the same optional
  consent trio for Google sign-UP.
- `consent.constants.ts` — `TERMS_CONSENT_VERSION`, canonical `TERMS_CONSENT_STATEMENTS`
  (en/fr), `normalizeConsentLanguage`. Bump the version when the terms wording changes;
  keep in sync with the frontend i18n key `AUTH.ACCEPT_TERMS_HTML`.

**Flows:**
- **Register:** verify reCAPTCHA (shared `CaptchaService`) → **require `acceptedTerms`** →
  check email free → hash password → create `PendingRegistration` + 6-digit OTP (10 min),
  **storing the consent** (terms + version, marketing opt-in, language) → email OTP
  (non-blocking). Returns `{ message, email }`; **no tokens yet**.
- **Verify email:** match OTP (count failures, discard after 5) → create real `User`
  (`emailVerified`), **copying consent from the pending row** (`termsAcceptedAt`,
  `termsVersion`, `acceptsMarketing`, `marketingConsentAt`). If marketing was opted in,
  record it in the newsletter proof-of-consent ledger via
  `NewsletterService.recordAccountConsent` (best-effort; the verified email makes it a
  double opt-in). Then delete pending → issue tokens.
- **Login:** only for `authProvider === 'email'`; bcrypt compare; updates `lastLoginAt`.
- **Google:** verify the GIS ID token via `google-auth-library` against
  `GOOGLE_OAUTH_CLIENT_ID` (used as both the `OAuth2Client` id and `audience`); the
  frontend must issue the token with the **same** client id
  (`environment.googleClientId`). The configured id is trimmed and stripped of
  surrounding quotes before use. If the env var is missing, the service throws
  `Google sign-in is not configured`. The primary verifier has a six-second overall
  deadline and checks Google's signing certificates locally. Only certificate-fetch,
  signing-key-rotation, timeout, or empty-payload failures may use Google's `tokeninfo`
  endpoint as a fallback; malformed, bad-signature, wrong-audience, issuer, and time
  failures remain `401` without a second provider call. Both successful paths share the
  same strict claim validator (audience + authorized party, Google issuer, valid
  issue/not-before/expiry times, subject, and verified email). Provider/network failures
  return retryable `503` responses. Diagnostic logs contain bounded reason codes and
  booleans, never provider messages or bearer tokens. The route is throttled to five
  attempts per minute per client. The OAuth client **secret is not used** by this GIS
  ID-token flow. Then link to an existing email or create a new `google` user
  (auto-verified). For a **newly-created** account, consent is recorded (terms accepted,
  `termsVersion`, and — if the client passed `acceptsMarketing` — the newsletter opt-in
  via `NewsletterService`); returning users signing in are unaffected.
- **Password reset:** `forgot-password` sets reset OTP (10 min, attempt-capped), never
  reveals if the email exists; `reset-password` verifies OTP and sets new hash.
- **Tokens:** access `{type, userId, email, isAdmin}` signed with `JWT_SECRET`/
  `JWT_EXPIRATION`; refresh `{type:'refresh', userId, tokenId}` with `JWT_REFRESH_SECRET`/
  `JWT_REFRESH_EXPIRATION`. `refresh` issues a fresh pair. Logout is a stub (no blacklist).

**Depends on:** `User` repo, `EmailService`, `@nestjs/jwt`, `ConfigService`,
`CaptchaService` (`../common/captcha/` — shared reCAPTCHA verify),
`NewsletterService` (`../newsletter/` — records marketing consent; `AuthModule` imports
`NewsletterModule`), bcrypt, google-auth-library.
**Used by:** every guarded module; `req.user` is the full `User` entity.

**Conventions & gotchas:**
- reCAPTCHA verification lives in the shared `CaptchaService` (`../common/captcha/`), also
  used by `contact` and `newsletter`; it is **skipped** when `RECAPTCHA_SECRET_KEY` is
  unset (dev).
- `sanitizeUser` strips secret fields; `@Exclude()` on the entity hides them on serialize.
- OTPs are 6 digits → attempt cap is the real brute-force defence, not just throttling.
- Password rule (register + reset, in `dto/auth.dto.ts`): ≥8 chars with at least one
  lowercase, one uppercase, and one digit — **any other characters are allowed**. The
  regex uses lookaheads + `.{8,}`; do **not** reintroduce a restrictive trailing class like
  `[a-zA-Z\d@$!%*?&]` — it rejects valid passwords containing other symbols (e.g. the
  hyphens in Apple Keychain passwords such as `sikjek-Kutdew-haxdy1`).
- **Consent (GDPR / French law):** terms acceptance is mandatory and enforced twice (DTO
  `@Equals(true)` + a guard in `register`); marketing is a separate optional opt-in, never
  implied. Consent is captured on the `PendingRegistration` and only becomes a `User`
  (and a newsletter subscriber) after OTP verification — i.e. double opt-in. The
  marketing subscribe is best-effort and must never break account creation. `verifyEmail`
  and `googleLogin` accept a client-context arg (`{ ipAddress, userAgent }`, built by
  `extractConsentContext` in the controller) that is stored in the newsletter ledger as
  proof of consent.
- `cleanupExpiredPendingRegistrations()` exists but isn't scheduled — call if needed.

**Related:** `../users/MEMORY.md`, `../email/MEMORY.md`, steering `backend.md`.
