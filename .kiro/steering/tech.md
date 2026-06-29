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

- AWS (ECS/RDS/S3) — `AWS_DEPLOYMENT_GUIDE.md`, `singing-bowls-backend/Dockerfile`,
  `ecs-production.env`.
- Render — `RENDER_DEPLOYMENT_GUIDE.md` (current prod API host).
- Budget/alt — `BUDGET_DEPLOYMENT_GUIDE.md`. Google OAuth — `GOOGLE_OAUTH_SETUP.md`.

## How changes reach production (IMPORTANT — git/deploy topology)

Pushing to this repo does **not** auto-deploy. The topology is:

1. This working copy's `origin` is the owner's repo `yattik/singing-bowls-complete`
   (branch `main`). Agent commits/pushes land here.
2. Render is connected to a **separate fork** of this repo (not to `origin`). It builds
   and deploys the **backend only** (Dockerfile in `singing-bowls-backend/`).
3. After any push to `origin/main`, the owner must **manually sync the fork** on GitHub
   ("Sync fork") before Render rebuilds and deploys.

Implications for agents:
- A backend change is **not live just because it was pushed/committed here**. Do not
  expect prod API behaviour to change until the owner syncs the fork **and** Render
  finishes the build (free-tier Docker builds take several minutes).
- When a "fix is pushed but prod still shows the old behaviour", this manual fork-sync
  step is the most likely reason — confirm with the owner before assuming the code is wrong.
- The frontend deploys separately (CloudFront/S3 — host `d3i96686m4gcw1.cloudfront.net`),
  not through this Render pipeline. Note the frontend deployment does **not** ship the
  `assets/Bowls data/` media; product media is served from S3 via `MEDIA_BASE_URL`, so all
  API media URLs must be resolved through `src/common/media-url.util.ts` (relative paths
  render as broken images in prod).
