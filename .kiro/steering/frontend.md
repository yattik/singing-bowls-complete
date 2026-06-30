---
inclusion: fileMatch
fileMatchPattern: 'Singing bowls website/**'
---

# Working in the Frontend (Angular storefront + admin)

You're editing the **`Singing bowls website`** Angular 20 app (path contains spaces —
quote it in shell commands).

**Read these for full context (authoritative):**
- `Singing bowls website/MEMORY.md` — overview, bootstrap (`app.config.ts`), conventions.
- `Singing bowls website/src/app/MEMORY.md` — route/feature map + the app state model.
- `Singing bowls website/src/app/services/MEMORY.md` — API clients + state services.
- `.../src/app/admin/MEMORY.md` and `.../src/app/shared/MEMORY.md` for those areas.

**Conventions (must follow):**
- **Standalone components only** (no NgModules). Declare deps in the component's
  `imports: [...]`. File naming is lowercase: `feature.ts` / `feature.html` / `feature.css`.
- Singleton services use `@Injectable({ providedIn: 'root' })`; shared app state lives in
  RxJS `BehaviorSubject`s exposed as `*$` observables (see `AuthService`, `CartService`).
- All HTTP goes through `environment.apiUrl`. The `AuthInterceptor` auto-adds the
  `Authorization: Bearer` and `Accept-Language` headers and handles 401→refresh — don't
  add tokens manually.
- Protect routes with `authGuard` / `adminGuard` in `app.routes.ts`.
- User-facing text is i18n: add keys to `src/assets/i18n/{en,fr}.json` and use the
  translate pipe; don't hard-code copy. Active languages: `en`, `fr`.
- Don't put secrets in code; `environment*.ts` holds only client-side public keys
  (reference them by name, don't copy literals into docs).

**Verify changes:** `npm run build`. Don't launch `npm start` from an automated shell —
it blocks; run it in a real terminal.

**Heads-up:** `services/mock-database.service.ts` is **legacy** (localStorage mock with
hard-coded users); real auth/orders use the backend. Don't wire new features to it.

**Update memory:** after a behavior change, update the relevant `MEMORY.md` (feature map,
services, etc.) in the same commit.
