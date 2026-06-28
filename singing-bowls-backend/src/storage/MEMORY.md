# storage — Memory

**Responsibility:** Provider-agnostic file storage for admin media uploads. Callers depend
only on the abstract `StorageService`; the concrete provider is chosen by config, so the
storage backend can be swapped (AWS S3, S3-compatible R2/MinIO/Spaces, or local disk) with
no caller changes. Replaces the old `media/` module.

**Key files:**
- `storage.service.ts` — abstract `StorageService` (`upload`, `delete`, `isManaged`) +
  `StoredFile`/`UploadInput` types + `UPLOADS_PREFIX = 'uploads'`.
- `s3-storage.service.ts` — AWS S3 impl. Uploads to `products/uploads/<uuid>.<ext>` (configurable
  via `STORAGE_UPLOAD_FOLDER`) with optional ACL; returns `MEDIA_UPLOAD_BASE_URL/<key>` if set
  else the S3 location. Supports `AWS_S3_ENDPOINT` (S3-compatible). Credentials optional (falls
  back to instance/task IAM role). `keyFromUrl` parses the URL path (handles virtual-hosted,
  path-style, and CDN hosts) so deletes target the right object.
- `local-storage.service.ts` — dev impl. Writes to `<cwd>/uploads`, serves at
  `<PUBLIC_BASE_URL>/uploads/<file>` (static mount in `main.ts`). Exports `LOCAL_UPLOADS_DIR`.
- `storage.module.ts` — picks the impl from `STORAGE_DRIVER` (`s3`/`local`; unset = auto:
  S3 when `AWS_S3_BUCKET` set, else local). Exports `StorageService`.

**Contracts / data:** `upload(input, folder?) -> { url, key }` (default folder `products/uploads`);
`delete(url)` (no-op unless `isManaged(url)`); `isManaged(url)` = URL path contains `/uploads/`
(true for `products/uploads/…`, false for seeded `products/<bowl>/…`). Uploaded URLs are stored
verbatim in `product_media.url` and pass through `media-url.util` unchanged (already absolute).

**Config (see `.env.example`):** `STORAGE_DRIVER`, `AWS_*` (+ `AWS_S3_ENDPOINT`),
`MEDIA_UPLOAD_BASE_URL`, `STORAGE_MAX_UPLOAD_MB`, `PUBLIC_BASE_URL`.

**Depends on:** `aws-sdk` (S3), `ConfigService`, `uuid`, `fs` (local).
**Used by:** `admin` (upload/delete endpoints + orphan cleanup on product update).

**Conventions & gotchas:**
- Only files under the `uploads/` prefix are "managed" — seeded assets (`assets/Bowls data/…`
  -> `…/products/…`) and external URLs are never deleted. Keep this invariant when changing keys.
- `main.ts` serves `/uploads` (outside the `/api/v1` prefix) and sets helmet
  `crossOriginResourcePolicy: cross-origin` so the separate frontend can embed served media.
- To add a provider: implement `StorageService`, register it, add a branch in `storage.module.ts`.

**Related:** `../admin/MEMORY.md`, `../products/MEMORY.md` (media URL resolution), steering `tech.md`.
