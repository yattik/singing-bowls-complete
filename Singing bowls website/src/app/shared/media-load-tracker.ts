/**
 * Tracks which media URLs a carousel has already finished loading.
 *
 * Why this exists: every gallery in the app (product card, featured card,
 * product detail, catalogue hero, lightbox) rebinds `[src]` on a single reused
 * `<img>`/`<video>` element. The browser keeps painting the *previous* frame
 * until the new bitmap is decoded, so clicking "next" on a slow connection
 * looks like nothing happened. `isLoading()` drives a loading indicator for
 * that gap; `markLoaded()` clears it.
 *
 * Create one instance per component (it is plain state, not a service) and key
 * everything off the media `src` rather than the index — the index can change
 * while the underlying URL stays the same (e.g. the parent replaces the product
 * object on a cart update), and a src-keyed set also means going *back* to an
 * already-seen image shows no spinner at all.
 */
export class MediaLoadTracker {
  /** URLs known to be in the browser cache (loaded, failed, or prefetched). */
  private readonly settled = new Set<string>();
  /** URLs with a prefetch request in flight, to avoid duplicate requests. */
  private readonly prefetching = new Set<string>();

  /** True while `src` has not settled yet — bind this to the loading UI. */
  isLoading(src: string | null | undefined): boolean {
    return !!src && !this.settled.has(src);
  }

  /**
   * Mark a URL as settled. Call from `(load)`/`(loadeddata)` **and** `(error)`,
   * so a broken URL stops the indicator instead of spinning forever.
   */
  markSettled(src: string | null | undefined): void {
    if (src) {
      this.settled.add(src);
    }
  }

  /**
   * Warm the browser cache for the given image URLs — typically the neighbours
   * of the visible item, so the next click is instant. Videos are deliberately
   * not prefetched (too heavy); pass their poster instead if useful.
   */
  preloadImages(srcs: Array<string | null | undefined>): void {
    if (typeof Image === 'undefined') {
      return; // Non-browser environment (SSR / unit tests without a DOM).
    }
    for (const src of srcs) {
      if (!src || this.settled.has(src) || this.prefetching.has(src)) {
        continue;
      }
      this.prefetching.add(src);
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        this.prefetching.delete(src);
        // Already cached, so the real <img> will paint immediately: no spinner.
        this.settled.add(src);
      };
      img.onerror = () => this.prefetching.delete(src);
      img.src = src;
    }
  }
}

/**
 * Pick the URLs worth prefetching around `index` in a media list (previous and
 * next image, skipping videos). Shared by the galleries so they all behave the
 * same way.
 */
export function adjacentImageSrcs(
  media: ReadonlyArray<{ type: 'image' | 'video'; src: string }> | null | undefined,
  index: number
): string[] {
  if (!media || media.length < 2) {
    return [];
  }
  const count = media.length;
  const next = media[(index + 1) % count];
  const prev = media[(index - 1 + count) % count];
  return [next, prev].filter(item => item?.type === 'image').map(item => item.src);
}
