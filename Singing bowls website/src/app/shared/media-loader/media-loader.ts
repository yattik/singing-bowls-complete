import { Component, Input } from '@angular/core';

/**
 * Spinner overlay for media galleries: covers the media area while the next
 * image/video is still loading, so a click on prev/next gives immediate
 * feedback instead of leaving the previous frame on screen.
 *
 * Usage: drop it inside a `position: relative` media container and gate it with
 * the container's loading flag.
 *
 * ```html
 * <div class="media">
 *   <img [src]="current.src" (load)="onMediaSettled(current.src)" (error)="onMediaSettled(current.src)" />
 *   <app-media-loader *ngIf="isMediaLoading"></app-media-loader>
 * </div>
 * ```
 *
 * Notes:
 * - Decorative (`aria-hidden`) — announce the state on the container with
 *   `aria-busy="true"`, matching `<app-skeleton>`.
 * - `pointer-events: none` so it never swallows clicks (card media areas are links).
 * - The reveal is delayed ~140ms, so a cached swap that resolves in a few
 *   milliseconds never flashes a spinner.
 */
@Component({
  selector: 'app-media-loader',
  standalone: true,
  templateUrl: './media-loader.html',
  styleUrl: './media-loader.css',
  host: {
    'aria-hidden': 'true',
    '[class.media-loader--dark]': "tone === 'dark'"
  }
})
export class MediaLoaderComponent {
  /** Spinner diameter, e.g. `26px` on small cards, `40px` in a lightbox. */
  @Input() size = '34px';
  /** `light` for a beige scrim over pale layouts, `dark` for dark backdrops. */
  @Input() tone: 'light' | 'dark' = 'light';
}
