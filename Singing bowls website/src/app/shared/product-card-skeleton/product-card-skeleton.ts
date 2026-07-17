import { CommonModule } from '@angular/common';
import { Component, Input } from '@angular/core';
import { SkeletonComponent } from '../skeleton/skeleton';

/**
 * Skeleton placeholder shaped like a product / featured-product card
 * (media area + type + title + meta + price/CTA row).
 *
 * Reused by the home featured grid and the products catalogue while their
 * data loads, so the placeholders match the real cards and there's no
 * empty-grid flash. Tune `aspectRatio` / `radius` to match the host grid.
 */
@Component({
  selector: 'app-product-card-skeleton',
  standalone: true,
  imports: [CommonModule, SkeletonComponent],
  templateUrl: './product-card-skeleton.html',
  styleUrl: './product-card-skeleton.css'
})
export class ProductCardSkeletonComponent {
  /** Aspect ratio of the media placeholder (match the real card). */
  @Input() aspectRatio = '4 / 3';
  /** Card corner radius (match the real card). */
  @Input() radius = '16px';
}
