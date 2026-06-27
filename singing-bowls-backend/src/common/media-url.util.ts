/**
 * Resolve a stored product-media URL into the URL the client should load.
 *
 * Media is seeded with RELATIVE paths ("assets/Bowls data/<folder>/<file>") so the
 * data is portable across environments. At read time we rewrite that prefix to the
 * configured media host (S3/CDN) when `mediaBaseUrl` is set. Already-absolute URLs
 * (e.g. admin-uploaded files) are returned unchanged, and when no base URL is set
 * (local dev) the relative path is returned so the dev server can serve it.
 *
 * IMPORTANT: this is the single source of truth for media URL resolution. Every API
 * response that exposes product media (products, featured, cart, orders, admin) must
 * run its URLs through this so they stay consistent — relative paths are NOT served
 * by the production frontend (the CDN returns index.html for missing assets), so an
 * unresolved path renders as a broken image.
 */
export function resolveMediaUrl(url: string, mediaBaseUrl?: string | null): string {
  if (!url) return url;

  // Already absolute (e.g. admin-uploaded files on S3)
  if (url.startsWith('http://') || url.startsWith('https://')) {
    return url;
  }

  // No base URL configured (local dev) — return as-is; the dev server serves it
  if (!mediaBaseUrl) {
    return url;
  }

  const localPrefix = 'assets/Bowls data/';
  if (url.startsWith(localPrefix)) {
    const relativePath = url.substring(localPrefix.length);
    return `${mediaBaseUrl}/${relativePath}`;
  }

  // Any other relative path — just prepend the base URL
  return `${mediaBaseUrl}/${url}`;
}
