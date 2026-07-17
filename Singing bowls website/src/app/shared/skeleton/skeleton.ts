import { CommonModule } from '@angular/common';
import { Component, Input } from '@angular/core';

/**
 * Presentational shimmer placeholder used to build skeleton loading screens.
 *
 * Render one `<app-skeleton>` per visual block (a line, an image area, a button…)
 * and size it via the inputs so the placeholder mirrors the real content and
 * avoids layout shift when the data arrives.
 *
 * The element is decorative (`aria-hidden`); announce the loading state on the
 * surrounding container instead (e.g. `role="status"` + `aria-busy="true"`).
 */
@Component({
  selector: 'app-skeleton',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './skeleton.html',
  styleUrl: './skeleton.css'
})
export class SkeletonComponent {
  /** CSS width, e.g. `100%`, `120px`, `8rem`. */
  @Input() width = '100%';
  /** CSS height, e.g. `1rem`, `200px`. Ignored when `aspectRatio` is set. */
  @Input() height = '1rem';
  /** Corner radius, e.g. `8px`, `999px`. Ignored when `circle` is true. */
  @Input() radius = '8px';
  /** Render a perfectly round placeholder (uses `width` for both dimensions). */
  @Input() circle = false;
  /** Optional CSS aspect-ratio, e.g. `4 / 3`. Takes precedence over `height`. */
  @Input() aspectRatio?: string;
}
