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
  passwordHash, OTP, `otpExpires`, `otpAttempts`). No `User` exists until verified.
- `dto/auth.dto.ts` — Register/Login/Google/Refresh/ForgotPassword/ResetPassword/VerifyEmail.

**Flows:**
- **Register:** verify reCAPTCHA (shared `CaptchaService`) → check email free → hash password → create
  `PendingRegistration` + 6-digit OTP (10 min) → email OTP (non-blocking). Returns
  `{ message, email }`; **no tokens yet**.
- **Verify email:** match OTP (count failures, discard after 5) → create real `User`
  (`emailVerified`) → delete pending → issue tokens.
- **Login:** only for `authProvider === 'email'`; bcrypt compare; updates `lastLoginAt`.
- **Google:** verify ID token via `google-auth-library`; link to existing email or create
  a new `google` user (auto-verified).
- **Password reset:** `forgot-password` sets reset OTP (10 min, attempt-capped), never
  reveals if the email exists; `reset-password` verifies OTP and sets new hash.
- **Tokens:** access `{type, userId, email, isAdmin}` signed with `JWT_SECRET`/
  `JWT_EXPIRATION`; refresh `{type:'refresh', userId, tokenId}` with `JWT_REFRESH_SECRET`/
  `JWT_REFRESH_EXPIRATION`. `refresh` issues a fresh pair. Logout is a stub (no blacklist).

**Depends on:** `User` repo, `EmailService`, `@nestjs/jwt`, `ConfigService`,
`CaptchaService` (`../common/captcha/` — shared reCAPTCHA verify), bcrypt,
google-auth-library.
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
- `cleanupExpiredPendingRegistrations()` exists but isn't scheduled — call if needed.

**Related:** `../users/MEMORY.md`, `../email/MEMORY.md`, steering `backend.md`.
