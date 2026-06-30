---
inclusion: fileMatch
fileMatchPattern: 'singing-bowls-backend/**'
---

# Working in the Backend (NestJS API)

You're editing the **`singing-bowls-backend`** NestJS + TypeORM + PostgreSQL API.

**Read these for full context (authoritative):**
- `singing-bowls-backend/MEMORY.md` — architecture, module index, and cross-cutting flows
  (auth, order lifecycle, payment → stock → discount/store-credit).
- `singing-bowls-backend/src/<module>/MEMORY.md` — the specific feature you're touching.

**Conventions (must follow):**
- Feature-module layout: `*.module.ts`, `*.controller.ts`, `*.service.ts`, `dto/`,
  `entities/`. Register new modules in `src/app.module.ts`.
- Endpoints sit under the global prefix **`/api/v1`**. Add Swagger decorators
  (`@ApiTags`, `@ApiOperation`) to match the existing style.
- Validate input with `class-validator` DTOs — the global `ValidationPipe` uses
  `whitelist` + `forbidNonWhitelisted`, so unknown body fields are rejected.
- Guard protected routes: `JwtAuthGuard` (auth required), `OptionalJwtAuthGuard`
  (auth optional, sets `req.user` or null), `AdminGuard` (requires `isAdmin`).
- Money is `decimal(10,2)` EUR; entities are the schema (dev auto-syncs, prod uses
  `DB_SYNCHRONIZE` once / migrations). Multi-currency is not implemented.
- Multi-step money operations use DB transactions + `pessimistic_write` locks and are
  written to be **idempotent** (stock, store credit, discount usage). Preserve that.
- Read config via `ConfigService` (keys documented in `.env.example`); never hard-code
  secrets or echo their values.

**Verify changes:** `npm run build` (and `npm test` / `npm run lint` when relevant).
Don't launch `npm run start:dev` from an automated shell — it blocks.

**Update memory:** after a behavior change, update the module's `MEMORY.md` (and the
backend root `MEMORY.md` if a flow or the module list changed) in the same commit.
