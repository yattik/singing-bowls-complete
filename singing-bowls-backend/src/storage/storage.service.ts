/**
 * Provider-agnostic file storage abstraction.
 *
 * Business code (controllers/services) depends ONLY on this abstract class, never on
 * a concrete provider. To switch storage backends (AWS S3, any S3-compatible service
 * like Cloudflare R2 / MinIO / DigitalOcean Spaces, or local disk in dev) you implement
 * this interface once and select it via the `STORAGE_DRIVER` env var — no caller changes.
 */

export interface StoredFile {
  /** Publicly accessible URL to the stored file (what we persist in product_media.url). */
  url: string;
  /** Provider key/path used to delete the file later (e.g. "uploads/uuid.png"). */
  key: string;
}

export interface UploadInput {
  buffer: Buffer;
  originalName: string;
  mimeType: string;
}

/**
 * All app-managed uploads live under this key prefix. It is the marker used to tell
 * "files this app uploaded" (safe to delete) apart from seeded/curated assets
 * (e.g. `assets/Bowls data/...` -> `.../products/...`) and arbitrary external URLs.
 */
export const UPLOADS_PREFIX = 'uploads';

export abstract class StorageService {
  /** Upload a file and return its public URL + provider key. */
  abstract upload(input: UploadInput, folder?: string): Promise<StoredFile>;

  /** Delete a previously stored file by its public URL. No-op if the URL is not managed. */
  abstract delete(url: string): Promise<void>;

  /**
   * Whether a URL refers to a file THIS app uploaded (lives under the uploads prefix).
   * Used to avoid ever deleting seeded/curated assets or externally-hosted URLs.
   */
  abstract isManaged(url: string): boolean;
}
