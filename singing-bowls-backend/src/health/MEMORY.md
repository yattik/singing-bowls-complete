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
**Used by:** **UptimeRobot** (uptimerobot.com) — monitors every 5 minutes, pings
`https://singing-bowls-complete-deploy.onrender.com/api/v1/health` to keep the Render
free-tier instance warm. (cron-job.org was used previously but hit Render's edge 429
rate limit; UptimeRobot's distributed IPs work reliably.) Optionally also Render's own
Health Check Path.

**Conventions & gotchas:** Keep this endpoint free of DB or network calls. Path sits
under the global `/api/v1` prefix.

**Related:** `../../MEMORY.md` (module index), `.kiro/steering/tech.md` (deploy topology).
