---
inclusion: always
---

# Tech Stack & Commands

Monorepo with two apps that run together in local dev.

## Frontend — `Singing bowls website/` (note the spaces in the path)

- **Angular 20** (standalone components, no NgModules), TypeScript ~5.9, RxJS 7, zone.js.
- **Routing**: `@angular/router` (see `src/app/app.routes.ts`).
- **i18n**: `@ngx-translate/core` + http-loader; JSON at `src/assets/i18n/{en,fr}.json`.
- **Auth**: JWT stored in `localStorage`; Google sign-in via `@abacritt/angularx-social-login`.
- **Payments**: `@stripe/stripe-js`; PayPal JS SDK loaded at runtime.
- **Icons**: Font Awesome. **Build**: `@angular/build` (esbuild/vite). **Tests**: Karma + Jasmine.
- Formatting: Prettier — `printWidth: 100`, `singleQuote: true` (see `package.json`).

Commands (run from the `Singing bowls website/` directory):
```bash
npm install
npm start            # ng serve -> http://localhost:4200
npm run build        # production build -> dist/
npm test             # Karma/Jasmine (use a single-run/headless config in CI)
```

## Backend — `singing-bowls-backend/`

- **NestJS 10** (TypeScript), **TypeORM 0.3**, **PostgreSQL 15+**.
- **Auth**: `@nestjs/jwt` + Passport JWT, `google-auth-library` for Google OAuth, bcrypt.
- **Payments**: `stripe`, `@paypal/paypal-server-sdk`.
- **Email**: `@nestjs-modules/mailer` + `nodemailer` over **Brevo SMTP**, Handlebars templates.
- **Storage**: `aws-sdk` S3 (+ `sharp`, `multer`). **Security**: `helmet`, `@nestjs/throttler`.
- **Docs**: Swagger/OpenAPI at `/api/docs`. **Global API prefix**: `/api/v1`.

Commands (run from the `singing-bowls-backend/` directory):
```bash
npm install
cp .env.example .env        # then fill in real values (never commit .env)
npm run start:dev           # watch mode -> http://localhost:3000  (docs: /api/docs)
npm run build && npm run start:prod
npm test                    # jest unit tests (*.spec.ts)
npm run lint

# Database seeds (require a configured DB):
npm run seed:products
npm run seed:featured
npm run seed:admin
npm run seed:test-user

# Migrations (TypeORM):
npm run migration:generate
npm run migration:run
npm run migration:revert
```

## Running both apps together (from repo root)

```bash
make dev          # = ./start-all.sh : frees ports 3000/4200, sets local apiUrl, runs both
make share        # = ./start-share.sh : same, exposed via Cloudflare tunnels
make help         # list targets
```
Windows equivalents: `start-all.ps1`, `start-share.ps1`. `scripts/set-frontend-api-url.sh`
toggles the frontend `apiUrl` between local and remote.

> Do not start long-running dev servers from an automated/agent shell — they block.
> Run them in a real terminal, or build/test instead to verify changes.

## Configuration & environments

- **Backend config** comes from `.env` (loaded by `ConfigModule`). The full list of keys
  with descriptions is in `singing-bowls-backend/.env.example`. Highlights: `DB_*`
  (+ `DB_SSL` for RDS, `DB_SYNCHRONIZE` to bootstrap schema once), `JWT_SECRET` /
  `JWT_REFRESH_SECRET` / `JWT_EXPIRATION`, `STRIPE_*`, `PAYPAL_CLIENT_ID/SECRET`,
  `GOOGLE_OAUTH_CLIENT_ID`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_KEY`,
  `AWS_*` + `MEDIA_BASE_URL`, `FRONTEND_URL`
  (CORS allow-list, comma-separated), `ADMIN_EMAILS`, `FREE_SHIPPING_THRESHOLD`,
  `THROTTLE_TTL/LIMIT`, `RECAPTCHA_SECRET_KEY`, and storage (`STORAGE_DRIVER` s3/local,
  `AWS_S3_ENDPOINT` for S3-compatible, `AWS_S3_OBJECT_ACL`, `MEDIA_UPLOAD_BASE_URL`,
  `STORAGE_MAX_UPLOAD_MB`, `PUBLIC_BASE_URL`).
- **Frontend config**: `src/environments/environment.ts` (dev) and `environment.prod.ts`
  (prod points at the Render-hosted API). These hold `apiUrl` and **client-side public
  keys** (Stripe publishable, Google client id, PayPal client id, reCAPTCHA site key).
  Editing `environment.prod.ts` only changes the repo — the live frontend updates **only**
  via a manual AWS S3/CloudFront deploy (see "How changes reach production"); a git push
  does not deploy it.
- **Dev defaults**: backend `:3000` (`/api/v1`), frontend `:4200`. In dev the DB schema
  auto-syncs; email and reCAPTCHA fall back to no-op/skip when their keys are absent.

## Security notes for agents

- Treat `.env`, `*.env`, and any real key values as secrets — **never echo their values**;
  refer to keys by name. `.env.example` contains placeholders only and is safe to read.
- Frontend `environment*.ts` keys are publishable/client-side, but still avoid copying
  the literal values into docs/memory files — reference them by name.
- Deployment specifics live in the root `*_DEPLOYMENT_GUIDE.md` files and
  `singing-bowls-backend/docs/`.

## Deployment targets (reference)

- **Frontend (prod)** — **AWS S3 + CloudFront** (host `d3i96686m4gcw1.cloudfront.net`),
  deployed **manually** (build → upload `dist/` to S3 → CloudFront invalidation).
  **Not connected to git**; not part of the Render pipeline. A repo push never updates it.
- **Backend (prod API)** — Render — `RENDER_DEPLOYMENT_GUIDE.md` (current prod API host),
  built/deployed from a **separate fork** (see "How changes reach production").
- AWS (ECS/RDS/S3) — `AWS_DEPLOYMENT_GUIDE.md`, `singing-bowls-backend/Dockerfile`,
  `ecs-production.env`.
- Budget/alt — `BUDGET_DEPLOYMENT_GUIDE.md`. Google OAuth — `GOOGLE_OAUTH_SETUP.md`.

## How changes reach production (IMPORTANT — git/deploy topology)

Pushing to this repo does **not** auto-deploy. The topology is:

1. This working copy's `origin` is the owner's repo `yattik/singing-bowls-complete`
   (branch `main`). Agent commits/pushes land here.
2. Render is connected to a **separate fork** of this repo (not to `origin`). It builds
   and deploys the **backend only** (Dockerfile in `singing-bowls-backend/`).
3. After any push to `origin/main`, the owner must **manually sync the fork** on GitHub
   ("Sync fork") before Render rebuilds and deploys.

**Branching rule:** commit and push directly to `main`. Do **not** create feature
branches, fix branches, or pull requests. The owner uses a single-branch workflow;
extra branches cause unnecessary merge conflicts when syncing the deployment fork.

Implications for agents:
- A backend change is **not live just because it was pushed/committed here**. Do not
  expect prod API behaviour to change until the owner syncs the fork **and** Render
  finishes the build (free-tier Docker builds take several minutes).
- When a "fix is pushed but prod still shows the old behaviour", this manual fork-sync
  step is the most likely reason — confirm with the owner before assuming the code is wrong.
- The frontend is **not connected to git at all** — there is no push-based or
  fork-sync-based deploy for it. Committing/pushing changes to `environment.prod.ts` (or
  anything under `Singing bowls website/`) updates only the repo source; it does
  **nothing** to the live site. The production frontend is hosted on **AWS S3 + CloudFront**
  (host `d3i96686m4gcw1.cloudfront.net`) and is updated **only by a manual AWS deploy**:
  build locally (`npm run build` in `Singing bowls website/` → `dist/`), upload the build
  output to the S3 bucket, then invalidate the CloudFront cache. Exact bucket/distribution
  IDs and commands live in the deployment guides. So any frontend prod change (e.g. the
  Stripe publishable key, `apiUrl`) needs that manual AWS step to go live — a git push is
  never enough, and you (the agent) cannot perform the AWS deploy from here; the owner must.
- The frontend deployment does **not** ship the `assets/Bowls data/` media; product media
  is served from S3 via `MEDIA_BASE_URL`, so all API media URLs must be resolved through
  `src/common/media-url.util.ts` (relative paths render as broken images in prod).

## The site is LIVE — and the production DB does NOT auto-migrate (READ THIS)

The site is **live in production** (frontend at `https://www.aumvibrations.com`, backend API
on Render, backed by a real PostgreSQL database with real customer/order data). Treat every
change as reaching real users and real data.

**Schema auto-sync is only ON in local dev.** In production `synchronize` is **off**, so
adding/removing/renaming a TypeORM `@Column`, `@Entity`, index, enum value, or relation
updates the schema **only on the developer's local DB** — it does **NOT** change the
production database. If prod code expects a column that prod's DB doesn't have, the app
throws at runtime (e.g. `column "X" does not exist`) and can take down login/checkout.

**Rule for agents — whenever a change alters the DB schema, you MUST:**
1. **Tell the owner explicitly** that this change requires a production database update
   (call it out clearly in your summary — don't bury it).
2. **List exactly what changed** (table + column names, types, defaults, nullability).
3. **Give a ready-to-run command** to apply it to prod, preferring idempotent SQL:
   - Column names are the **camelCase entity property names** and Postgres folds unquoted
     identifiers to lowercase, so the SQL **must double-quote** them, e.g.
     `ALTER TABLE users ADD COLUMN IF NOT EXISTS "acceptedTerms" boolean NOT NULL DEFAULT false;`
   - Match the entity exactly: `@Column({ default: X })` → `NOT NULL DEFAULT X`;
     `nullable: true` → nullable; `length: N` → `varchar(N)`; `timestamptz`/`jsonb`/etc. as declared.
   - Use `ADD COLUMN IF NOT EXISTS` (Postgres 15) so it's safe to re-run.
4. Note the alternative (set Render env `DB_SYNCHRONIZE=true`, restart once, then set back
   to `false`) but prefer explicit SQL/migrations — leaving `synchronize` on in prod can
   silently alter/drop columns.

**What counts as a schema change:** new/renamed/removed entity columns, new entities/tables,
changed column type/length/nullability/default, new enum values, new indexes/uniques,
new relations (FKs). **Not** a schema change: writing into an existing `jsonb` column such
as `products.metadata` (e.g. the admin "What's included" list lives in `metadata.includes`),
frontend-only changes, or new endpoints that don't touch the schema.
