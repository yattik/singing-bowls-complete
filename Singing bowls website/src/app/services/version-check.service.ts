import { Injectable, NgZone } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs/operators';
import { TranslateService } from '@ngx-translate/core';
import { environment } from '../../environments/environment';
import { APP_VERSION } from '../../environments/version';
import { ToastService } from './toast.service';

interface VersionManifest {
  version: string;
}

/**
 * Detects when a newer build has been deployed while a client still runs an old
 * one, and refreshes the client so it picks up the new bundles + translations.
 *
 * How it works:
 * - `APP_VERSION` is baked into this bundle at build time.
 * - `/version.json` is regenerated (with the same value) on every build and
 *   served with `no-cache`, so a poll always reflects what is live.
 * - When the polled version differs from `APP_VERSION`, a new deploy is live.
 *   We show a persistent notice and reload at the next natural break (route
 *   change or tab re-focus), skipping checkout so we never interrupt a payment.
 *
 * Note: a normal `location.reload()` only fetches fresh files because the deploy
 * marks `index.html`/`version.json`/i18n as `no-cache` and fingerprints the JS.
 */
@Injectable({ providedIn: 'root' })
export class VersionCheckService {
  private readonly currentVersion = APP_VERSION;
  private readonly minCheckIntervalMs = 60_000;
  private readonly pollIntervalMs = 10 * 60_000;

  private started = false;
  private checking = false;
  private updatePending = false;
  private lastCheckedAt = 0;

  constructor(
    private http: HttpClient,
    private router: Router,
    private toast: ToastService,
    private translate: TranslateService,
    private zone: NgZone,
  ) {}

  /** Called once from the root shell after bootstrap. */
  start(): void {
    if (this.started || !environment.production) {
      return;
    }
    this.started = true;

    // Re-check (and apply) whenever the user navigates — a natural reload point.
    this.router.events.pipe(filter((e) => e instanceof NavigationEnd)).subscribe(() => {
      if (this.updatePending) {
        this.applyUpdateIfSafe();
      } else {
        this.check();
      }
    });

    // Re-check when the tab regains focus / becomes visible (long-open tabs).
    window.addEventListener('focus', () => this.onWake());
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        this.onWake();
      }
    });

    // Background safety net for tabs left open on a single page.
    this.zone.runOutsideAngular(() => {
      setInterval(() => this.zone.run(() => this.check()), this.pollIntervalMs);
    });

    this.check();
  }

  private onWake(): void {
    if (this.updatePending) {
      this.applyUpdateIfSafe();
    } else {
      this.check();
    }
  }

  private check(): void {
    if (this.updatePending || this.checking) {
      return;
    }
    const now = Date.now();
    if (now - this.lastCheckedAt < this.minCheckIntervalMs) {
      return;
    }
    this.lastCheckedAt = now;
    this.checking = true;

    // Cache-busting query + no-store headers so we always see the live manifest.
    this.http
      .get<VersionManifest>(`version.json?_=${now}`, {
        headers: { 'Cache-Control': 'no-cache', Pragma: 'no-cache' },
      })
      .subscribe({
        next: (manifest) => {
          this.checking = false;
          const latest = manifest?.version;
          if (latest && latest !== this.currentVersion) {
            this.onUpdateDetected();
          }
        },
        error: () => {
          this.checking = false;
        },
      });
  }

  private onUpdateDetected(): void {
    if (this.updatePending) {
      return;
    }
    this.updatePending = true;

    const fallback = 'A new version is available — the page will refresh automatically.';
    const key = 'APP.UPDATE_AVAILABLE';
    const translated = this.translate.instant(key);
    const message = translated && translated !== key ? translated : fallback;
    // Persistent (duration 0) so the user sees it until the reload happens.
    this.toast.info(message, 0);

    // If we're already on a safe page, apply soon so the fix lands without a
    // navigation; otherwise it applies at the next route change / focus.
    this.applyUpdateIfSafe();
  }

  private applyUpdateIfSafe(): void {
    if (!this.updatePending || !this.isSafeToReload()) {
      return;
    }
    // Small grace period so the notice is visible before the reload.
    this.zone.runOutsideAngular(() => {
      setTimeout(() => window.location.reload(), 1500);
    });
  }

  private isSafeToReload(): boolean {
    // Never interrupt an in-progress checkout / payment.
    return !(this.router.url || '').startsWith('/checkout');
  }
}
