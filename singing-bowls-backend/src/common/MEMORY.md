# common — Memory

**Responsibility:** Cross-cutting building blocks shared across modules: the global
exception filter and the shared reCAPTCHA verification service.

**Key files:**
- `filters/all-exceptions.filter.ts` — `AllExceptionsFilter` (`@Catch()` everything).
  Registered globally in `main.ts` (`app.useGlobalFilters(...)`). Normalises any thrown
  error into a consistent JSON shape and logs it.
- `captcha/captcha.service.ts` — `CaptchaService.verify(token)`: validates a Google
  reCAPTCHA v2 token against the siteverify API using `RECAPTCHA_SECRET_KEY`. Throws
  `BadRequestException` on missing/invalid token; **skips** (resolves) when the secret key
  is unset (dev). Single source of truth used by `auth`, `contact`, `newsletter`.
- `captcha/captcha.module.ts` — `CaptchaModule` (imports `ConfigModule` + `HttpModule`,
  exports `CaptchaService`). Import it into any feature module needing bot protection.

**Contracts / data:** error response body is
`{ statusCode, timestamp, path, error, message }`. `HttpException`s keep their status +
message; anything else becomes a 500 "Internal server error". Logging is severity-aware:
5xx server faults log at `error` (with stack trace); 4xx client conditions (e.g. 401 from
expired/invalid tokens, 400 validation, 404) log concisely at `warn` with no stack. The
response body shape is identical regardless of level.

**Conventions & gotchas:**
- This filter prevents unhandled errors from crashing the process and keeps the API's
  error contract uniform — the frontend can rely on `message`/`statusCode`.
- 401s on guarded endpoints are routine (short-lived access tokens expire and the
  frontend interceptor refreshes + retries) — they are logged at `warn`, not `error`, so
  a flood of 401 "errors" in the logs is expected noise, not a server bug.
- Put new shared, framework-level helpers (filters, interceptors, pipes, decorators,
  guards meant for reuse) here. Feature-specific guards live under `../auth/guards/`.
- `CaptchaService` fails **open** in dev (no key) but **closed** in prod — every public
  form that adds a captcha widget on the frontend must also send a `captchaToken`, or the
  request 400s once the key is set.

**Used by:** the whole app (global filter); `CaptchaService` used by `auth`, `contact`,
`newsletter`.

**Related:** `../../main.ts` (registration), steering `backend.md`.
