import { ErrorHandler, Injectable } from '@angular/core';

/**
 * Recovers clients that are running a stale `index.html` after a new deploy.
 *
 * When the bundles are re-hashed and old ones are pruned from the origin, a
 * lazily-loaded route chunk referenced by the cached `index.html` 404s and
 * Angular throws a ChunkLoadError. Here we detect that specific failure and do a
 * one-shot reload so the browser fetches the fresh `index.html` + bundles.
 *
 * A short-lived sessionStorage guard prevents a reload loop if the reload does
 * not resolve the problem (e.g. the origin is genuinely down).
 */
@Injectable()
export class GlobalErrorHandler implements ErrorHandler {
  private static readonly RELOAD_GUARD_KEY = 'chunkReloadAt';
  private static readonly RELOAD_GUARD_WINDOW_MS = 15_000;

  handleError(error: unknown): void {
    if (this.isChunkLoadError(error) && this.canReload()) {
      try {
        sessionStorage.setItem(GlobalErrorHandler.RELOAD_GUARD_KEY, String(Date.now()));
      } catch {
        // sessionStorage may be unavailable (private mode); reload anyway.
      }
      window.location.reload();
      return;
    }

    // Preserve default behaviour for everything else.
    console.error(error);
  }

  private isChunkLoadError(error: unknown): boolean {
    const message = this.extractMessage(error);
    return /ChunkLoadError|Loading chunk [\w-]+ failed|error loading dynamically imported module|Failed to fetch dynamically imported module|Importing a module script failed/i.test(
      message,
    );
  }

  private extractMessage(error: unknown): string {
    if (!error) {
      return '';
    }
    if (typeof error === 'string') {
      return error;
    }
    const err = error as { message?: unknown; toString?: () => string };
    if (typeof err.message === 'string') {
      return err.message;
    }
    try {
      return String(error);
    } catch {
      return '';
    }
  }

  private canReload(): boolean {
    try {
      const last = Number(sessionStorage.getItem(GlobalErrorHandler.RELOAD_GUARD_KEY) || '0');
      return Date.now() - last > GlobalErrorHandler.RELOAD_GUARD_WINDOW_MS;
    } catch {
      // If we cannot read the guard, allow a single reload attempt.
      return true;
    }
  }
}
