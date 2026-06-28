---
inclusion: always
---

# Structure & Memory System

## How to use this project's memory (read this first)

This repo uses a **two-tier memory system** so you can understand any area without
re-reading the whole codebase:

1. **Steering (`.kiro/steering/*.md`)** — always-on, high-level context (this file plus
   `product.md`, `tech.md`). Two extra files load only when relevant: `backend.md`
   (when editing backend files) and `frontend.md` (when editing frontend files).
2. **`MEMORY.md` files** — distributed through the tree, one per significant area. Each
   describes that directory's responsibility, key files, data/contracts, dependencies,
   and gotchas. **They are the authoritative per-area detail.**

### The rule for working in this repo

- **Before editing files in a directory, read the nearest `MEMORY.md`** (in that
  directory or its closest parent). It will orient you faster than scanning code, and
  tells you the contracts and pitfalls.
- **After changing behavior, update the `MEMORY.md` in the same directory in the same
  change** (new endpoint, new entity field, changed flow, new dependency, removed file).
  Keep entries short and factual. Treat drift as a bug.
- The **code is the source of truth**. If a `MEMORY.md` disagrees with the code, trust
  the code and fix the `MEMORY.md`. (Several root-level `*_SUMMARY.md` / historical docs
  are stale — e.g. they describe payments as "pending" though Stripe + PayPal are fully
  implemented. Do not rely on them.)

## Repository map

```
Singing bowls complete/                 # monorepo root
├─ .kiro/steering/                       # always-on + conditional steering (you are here)
├─ Makefile, start-all.*, start-share.*  # run both apps together (see tech.md)
├─ scripts/set-frontend-api-url.sh       # toggle frontend apiUrl local<->remote
├─ *_DEPLOYMENT_GUIDE.md, GOOGLE_OAUTH_SETUP.md   # deployment/setup references
│
├─ singing-bowls-backend/                # NestJS + TypeORM + PostgreSQL API
│  ├─ MEMORY.md                          # >>> backend overview + module index + flows
│  ├─ src/
│  │  ├─ main.ts                         # bootstrap: /api/v1, helmet, CORS, validation, Swagger
│  │  ├─ app.module.ts                   # TypeORM/Throttler/Config wiring + module imports
│  │  ├─ common/                         # global exception filter  (MEMORY.md)
│  │  ├─ auth/                           # JWT + Google + OTP + guards/strategies  (MEMORY.md)
│  │  ├─ users/                          # profile + addresses  (MEMORY.md)
│  │  ├─ products/                       # catalogue, translations, media  (MEMORY.md)
│  │  ├─ cart/                           # guest + user cart  (MEMORY.md)
│  │  ├─ orders/                         # order lifecycle, stock, shipping  (MEMORY.md)
│  │  ├─ payments/                       # Stripe + PayPal, refunds  (MEMORY.md)
│  │  ├─ discount-codes/                 # codes + usage limits  (MEMORY.md)
│  │  ├─ store-credit/                   # balance ledger  (MEMORY.md)
│  │  ├─ featured-products/              # homepage featured list  (MEMORY.md)
│  │  ├─ admin/                          # admin dashboard + product/order admin  (MEMORY.md)
│  │  ├─ contact/                        # contact form -> email  (MEMORY.md)
│  │  ├─ email/                          # Brevo SMTP + Handlebars templates  (MEMORY.md)
│  │  ├─ storage/                        # provider-agnostic file storage: S3 / local  (MEMORY.md)
│  │  └─ seeds/                          # DB seed scripts  (MEMORY.md)
│  ├─ migrations/, sql/, scripts/, data/, docs/
│  └─ .env.example                       # documented config keys (placeholders)
│
└─ Singing bowls website/                # Angular 20 storefront + admin
   ├─ MEMORY.md                          # >>> frontend overview + bootstrap + conventions
   ├─ src/
   │  ├─ main.ts, index.html, styles.css
   │  ├─ environments/                   # apiUrl + client public keys (dev/prod)
   │  ├─ assets/i18n/{en,fr}.json        # translation strings
   │  └─ app/
   │     ├─ MEMORY.md                    # >>> route/feature map + state model
   │     ├─ app.routes.ts, app.config.ts, app.ts   # routing, DI providers, root shell
   │     ├─ services/  (MEMORY.md)       # API clients + app state (auth, products, order, …)
   │     ├─ admin/     (MEMORY.md)       # admin UI + admin API client
   │     ├─ shared/    (MEMORY.md)       # reusable components (cards, toast, dialog)
   │     ├─ guards/, interceptors/, models/         # route guards, HTTP interceptor, types
   │     ├─ cart/      (cart.ts hosts CartService + CartComponent)
   │     └─ home/ products/ checkout/ signin/ account/ otp-verification/ about/ contact/ info/
   └─ package.json, angular.json
```

## Memory index (where to look)

| Area | Read this `MEMORY.md` |
|------|------------------------|
| Backend overview / cross-cutting flows | `singing-bowls-backend/MEMORY.md` |
| A backend feature (auth, orders, payments, …) | `singing-bowls-backend/src/<module>/MEMORY.md` |
| Frontend overview / bootstrap | `Singing bowls website/MEMORY.md` |
| Frontend routes & state model | `Singing bowls website/src/app/MEMORY.md` |
| Frontend API clients & app state | `Singing bowls website/src/app/services/MEMORY.md` |
| Admin UI | `Singing bowls website/src/app/admin/MEMORY.md` |
| Shared UI components | `Singing bowls website/src/app/shared/MEMORY.md` |

## `MEMORY.md` template (use this when creating new ones)

```markdown
# <Area name> — Memory

**Responsibility:** <1–3 sentences: what this directory owns.>

**Key files:**
- `file.ts` — <what it does>

**Contracts / data:** <entities, DTOs, endpoints, routes, or interfaces — as relevant.>

**Depends on:** <internal modules / external libs.>
**Used by:** <who calls into this.>

**Conventions & gotchas:** <non-obvious rules, invariants, pitfalls.>

**Related:** <links to other MEMORY.md / steering files.>
```

## Conventions snapshot

- **Backend**: NestJS feature-module layout (`*.module.ts`, `*.controller.ts`,
  `*.service.ts`, `dto/`, `entities/`). TypeORM entities are the schema. Money is
  `decimal(10,2)` EUR. Validation via global `ValidationPipe` + `class-validator` DTOs.
- **Frontend**: Angular standalone components; files are lowercase (e.g. `home.ts`,
  `home.html`, `home.css`); singleton services use `providedIn: 'root'`; app state lives
  in RxJS `BehaviorSubject`s inside services.
- **Naming**: backend dir is `singing-bowls-backend`; the frontend dir name **contains
  spaces** (`Singing bowls website`) — quote paths in shell commands.
