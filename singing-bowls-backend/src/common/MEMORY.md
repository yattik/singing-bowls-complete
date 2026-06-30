# common — Memory

**Responsibility:** Cross-cutting building blocks shared across modules. Currently the
global exception filter.

**Key files:**
- `filters/all-exceptions.filter.ts` — `AllExceptionsFilter` (`@Catch()` everything).
  Registered globally in `main.ts` (`app.useGlobalFilters(...)`). Normalises any thrown
  error into a consistent JSON shape and logs it.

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

**Used by:** the whole app (global filter).

**Related:** `../../main.ts` (registration), steering `backend.md`.
