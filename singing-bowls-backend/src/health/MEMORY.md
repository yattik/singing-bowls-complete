# Health — Memory

**Responsibility:** Exposes a single lightweight liveness endpoint used by external
uptime monitors to keep the Render free-tier instance warm (the Render web service spins
down after ~15 min of inactivity and cold-starts on the next request; the Neon Postgres
DB itself stays available and is not the thing that sleeps).

**Key files:**
- `health.controller.ts` — `GET /api/v1/health`, returns `{ status, uptime, timestamp }`.
- `health.module.ts` — registers the controller; imported by `app.module.ts`.

**Contracts / data:** `GET /api/v1/health` → `200 { status: 'ok', uptime, timestamp }`.
No auth, no DB access. Decorated with `@SkipThrottle()` so frequent monitor pings never
trip the global `ThrottlerGuard`.

**Depends on:** nothing (no DB / external service — kept intentionally cheap so a cold
instance answers immediately).
**Used by:** external uptime monitors (UptimeRobot / cron-job.org / etc.); optionally
Render's own Health Check Path.

**Conventions & gotchas:** Keep this endpoint free of DB or network calls. Path sits
under the global `/api/v1` prefix.

**Related:** `../../MEMORY.md` (module index), `.kiro/steering/tech.md` (deploy topology).
