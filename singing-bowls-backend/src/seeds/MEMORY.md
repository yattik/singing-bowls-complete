# seeds — Memory

**Responsibility:** One-off database seed scripts, run via npm (each boots a Nest
application context and writes directly through TypeORM/`DataSource`).

**Key files & commands:**
- `seed-products.ts` — `npm run seed:products`. **Destructive reseed**: clears
  `product_media`, `product_translations`, `cart_items`, `order_items`,
  `featured_products`, `products`, then imports from `data/Bowl list.xlsx` **and** scans
  `../../../Singing bowls website/src/assets/Bowls data/` for per-product media folders.
- `import-new-products.ts` — `npm run import:new-products`. **Additive, non-destructive**
  batch importer for a new consignment of bowls. Contains **no DELETE/UPDATE/TRUNCATE**,
  so unlike `seed:products` it is safe against the live shop. **DRY RUN by default** —
  prints the full resolved plan and writes nothing unless `--confirm` (or `CONFIRM=IMPORT`).
  Idempotent: a row whose `sku` already exists is skipped, so a re-run after a partial
  failure only inserts what is missing. One transaction per product, so a bad row can
  never leave a product without its translations/media.
  Reads `../../../New products/Bowl list go live-3.xlsx` (sheet `Upload Yatik 0709`,
  falling back to the first sheet) and media from the frontend `assets/Bowls data/`.
  **Resolves Excel columns BY HEADER NAME**, not by fixed index — this workbook has a
  different layout to `data/Bowl list.xlsx` (no `Type Gravé`/diameter-range/ratio columns,
  plus a new `Featured Product` column), and header matching means a reordered or inserted
  column can no longer silently shift every field.
  Wrapper `scripts/run-import-new-products-prod.js` (`npm run import:new-products:prod`)
  runs it against PRODUCTION via `.env.prod-backfill` + `NODE_ENV=production` (no schema
  sync); also dry-run unless `-- --confirm`.
- `backfill-accessory-media.ts` — `npm run backfill:accessory-media`. **Non-destructive**
  update: inserts missing `product_media` rows for `typeSlug='accessories'` products by
  matching each accessory's `sku` to its `Bowls data/<folder>` by exact normalized name.
  Idempotent (matches on `productId`+`url`). Needs the frontend `assets/Bowls data/` folder
  present, so run it from the monorepo checkout — not inside the backend-only container.
  Wrapper `scripts/run-backfill-accessory-media.js` runs it with `NODE_ENV=production`
  (quiet logs + no schema sync) for safe runs against a remote DB.
- `seed-featured-products.ts` — `npm run seed:featured`. Populates the `featured_products`
  table.
- `seed-admin-user.ts` — `npm run seed:admin`. Upserts a **test** admin
  (`admin.test@aumshop.local`, password `AdminTest@12345`) — local/dev only, not for prod.
- `seed-test-user.ts` — `npm run seed:test-user`. Upserts a test customer.
- `reset-orders.ts` — `npm run reset:orders`. **Destructive, order-only reset** for
  wiping test orders so the store starts from zero. Deletes all `orders` (cascades to
  `order_items` + `payments`) and clears `discount_code_usages`. **DRY RUN by default** —
  prints row counts and deletes nothing unless confirmed with `CONFIRM=RESET` (env) or
  `--confirm`; all deletes run in one transaction. Leaves `store_credit_transactions` and
  `users.storeCreditBalance` untouched (only reports the order-linked ledger count).
  Wrapper `scripts/run-reset-orders-prod.js` (`npm run reset:orders:prod`) runs it against
  PRODUCTION using `.env.prod-backfill` + `NODE_ENV=production` (no schema sync).
- Repo-root JS wrappers (`run-seed.js`, `run-seed-featured.js`, `run-seed-test-user.js`)
  exist for convenience.

**How product seeding maps data (seed-products.ts):**
- Musical note → chakra (`DO→root … SI→crown`); `gamme` → `typeSlug`
  (`full_moon`/`engraved`/`plain`). `typeSlug` → `categorySlug` is **imported** from
  `../products/taxonomy.constants.ts` (`TYPE_TO_CATEGORY`), so a taxonomy rename doesn't need a
  seed edit; accessories are still inserted directly as `bowls` / `accessories`.
- Builds **fr/en** translations from structured fields (`de` falls back to `en`); French
  keeps the authentic Excel copy, English is generated.
- Media URLs are stored **relative** as `assets/Bowls data/<folder>/<file>` — at read time
  `products.service.resolveMediaUrl` rewrites them to `MEDIA_BASE_URL` (S3) in prod.
- Folder/SKU matching is fuzzy for **bowls** (handles trailing diameter + code typos);
  **accessories** match their media folder by an **exact** normalized SKU lookup
  (e.g. `Baton simple`, `Coussin anneau 20 cm`) so cushion sizes can't cross-match.
  Both bowls and accessories seed `product_media` from the scanned folders.

**How the additive import maps data (import-new-products.ts):**
- `Gamme` → `typeSlug` by **normalised regex patterns, longest first** (accent- and
  case-insensitive): `naturel therapeutique`→`therapeutic`, `full moon`→`full_moon`,
  `grands bol`→`large_volume`, `lingam`→`lingam`, `grave`→`engraved`, `naturel`→`plain`.
  Ordering matters — plain `naturel` must be tested last or it swallows
  `naturel therapeutique`. An unrecognised gamme **fails the row** rather than silently
  defaulting to `plain` (which is what the older seed does).
- `categorySlug` comes from `TYPE_TO_CATEGORY` and is re-checked with `isValidTaxonomyPair`.
- Note → chakra is looked up **accent-stripped + upper-cased**, so the sheet's `Ré`
  resolves the same as `RE`.
- The engraving motif lives only in the French title in this workbook (there is no
  `Type Gravé` column), so `extractMotifFr()` lifts it out of the title and `MOTIF_EN`
  translates it for the English copy.
- `fr` uses the client's Excel title/description verbatim; `en` is generated from the
  structured fields plus an English rendering of whichever of the three French boilerplate
  blocks applies (detected via "une mailloche" / "bain de pieds"); `de` falls back to `en`.
- `slug` prefers a clean title-derived slug and only appends the SKU when that slug is
  already claimed (in-batch or in the DB).
- Excel grams/mm are converted to the entity's kg/cm. `stockQuantity` is 1 (each bowl is a
  unique piece). `metadata.importedBatch` tags the consignment.
- Media folders are matched on the exact normalised folder name, then on the `bol <code>`
  pair; an **ambiguous** code match is refused rather than guessed, so a bowl can never
  pick up another bowl's photos.
- **`TITLE_CORRECTIONS`** is a per-SKU overlay of known fixes to the client's sheet,
  applied at import time and echoed in the run report. Corrections live in code (not
  edited into the supplied workbook) so the client's file stays the untouched original and
  every change is reviewable and explained. Each entry is a `from`/`to` substring plus a
  `why`; if the `from` text is absent the correction is reported as no-longer-needed rather
  than applied, so the client fixing it upstream is safe. The English copy is generated
  **from the corrected French title**, keeping note/motif consistent across languages.
  Currently corrects four self-contradictory titles (CH231 note word, PL297 note word +
  missing range word, GR103 `gm`→`mm` unit typo, GR406 missing range word). Invariant worth
  keeping: every French title should start with `Bol chantant <range>`.
- **The `Note` column is the authority for a bowl's note — never derive it from frequency.**
  These bowls are hand-hammered and not tuned to equal temperament (20 of the 50 sit
  20-50 cents off the nearest equal-tempered note) and the client's vocabulary has no
  sharps, so a pitch between D and D# is simply labelled "Ré". A note/frequency
  disagreement is therefore normal and is NOT a data error.

**Media preparation (`scripts/normalize-new-product-media.js`, `npm run media:normalize`):**
- Client media arrives off a phone — HEIC photos, QuickTime `.mov`, `.m4a` audio, and many
  files with **no extension at all** — none of which the browser or the importer accepts.
  This script classifies every file by **content** (`file --mime-type`), never by filename,
  so mislabelled files are still filed correctly (e.g. a `.png` that is really a video).
- Converts to one uniform web set: images → JPEG (long edge capped at 2200px, q80),
  audio → MP3 128k, video → MP4 H.264/AAC (max 1280px, CRF 25, `+faststart`); oversized
  MP4s are re-encoded so they stay under the upload cap.
- Renames to `"<folder> photo N.jpg"` / `"<folder>.mp3"` / `"<folder>.mp4"` (a second video
  becomes `" 2.mp4"`), recovering photo order from the original `photo N` / `(N)` names,
  and trims stray whitespace from folder names so media URLs / S3 keys are clean.
- Non-destructive (reads the source batch, writes `assets/Bowls data/`) and idempotent;
  `--dry-run` prints the plan, `--force` re-converts, `--jobs=N` sets concurrency.

**Conventions & gotchas:**
- `seed:products` **wipes** catalogue + cart/order item rows — never run against prod data.
  Use `import:new-products` to add products to a live database.
- Media lives under a **gitignored** path (`Singing bowls website/.gitignore` ignores
  `src/assets/Bowls data/`), so normalised files are local-only; getting them to production
  is a separate manual S3 upload (they are served from `MEDIA_BASE_URL`, and
  `resolveMediaUrl` strips the `assets/Bowls data/` prefix, so the S3 object key must be
  exactly `<folder>/<file>`).
- Requires a configured DB (`.env`) and, for products, the Excel file + the frontend
  `assets/Bowls data/` media folders to be present.
- Seeded media depends on the frontend asset folder path being intact relative to backend.

**Depends on:** `AppModule`/`DataSource`, `xlsx`, bcrypt (admin/test users), filesystem.
**Used by:** developers/CI bootstrapping a database.

**Related:** `../products/MEMORY.md`, `../featured-products/MEMORY.md`,
`SEED_SCRIPT_CHANGES.md`, steering `tech.md`.
