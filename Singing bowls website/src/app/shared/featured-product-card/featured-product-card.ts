import { CommonModule } from '@angular/common';
import {
  Component,
  EventEmitter,
  Input,
  OnDestroy,
  Output,
  ChangeDetectorRef,
} from '@angular/core';
import { RouterModule } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { Product, ProductPresentation, ProductMediaItem } from '../../products/product-catalog';
import { MediaLoaderComponent } from '../media-loader/media-loader';
import { MediaLoadTracker, adjacentImageSrcs } from '../media-load-tracker';

export type FeaturedCardView = Product &
  ProductPresentation & {
    quantity: number;
  };

@Component({
  selector: 'app-featured-product-card',
  standalone: true,
  imports: [CommonModule, RouterModule, TranslateModule, MediaLoaderComponent],
  templateUrl: './featured-product-card.html',
  styleUrl: './featured-product-card.css',
})
export class FeaturedProductCardComponent implements OnDestroy {
  private static currentPlayer: FeaturedProductCardComponent | null = null;

  @Input({ required: true }) product!: FeaturedCardView;
  @Input() detailLink: any[] | null = null;

  @Output() add = new EventEmitter<FeaturedCardView>();
  @Output() increment = new EventEmitter<FeaturedCardView>();
  @Output() decrement = new EventEmitter<FeaturedCardView>();
  @Output() quantityChange = new EventEmitter<number>();

  mediaIndex = 0;

  // Audio player state
  isPlaying = false;
  audioProgress = 0; // 0-100
  audioDuration = 0;
  audioCurrentTime = 0;
  private audioEl: HTMLAudioElement | null = null;
  private animFrameId: number | null = null;

  /** Drives the spinner overlay while a newly selected media item loads. */
  private readonly mediaLoad = new MediaLoadTracker();

  constructor(private cdr: ChangeDetectorRef) {}

  get currentMedia(): ProductMediaItem | null {
    return this.product.media?.[this.mediaIndex] ?? null;
  }

  get hasMultipleMedia(): boolean {
    return (this.product.media?.length ?? 0) > 1;
  }

  /** True while the visible media item has not finished loading. */
  get isMediaLoading(): boolean {
    return this.mediaLoad.isLoading(this.currentMedia?.src);
  }

  get link(): any[] {
    return this.detailLink ?? ['/products', this.product.id];
  }

  get hasAudio(): boolean {
    return !!(this.product.audio && this.product.audio.length > 0);
  }

  get discountPercent(): number {
    if (!this.product.originalPrice || this.product.originalPrice <= this.product.price) return 0;
    return Math.round((1 - this.product.price / this.product.originalPrice) * 100);
  }

  get formattedCurrentTime(): string {
    return this.formatTime(this.audioCurrentTime);
  }

  get formattedDuration(): string {
    return this.formatTime(this.audioDuration);
  }

  // --- Media navigation ---

  showMedia(index: number): void {
    this.mediaIndex = index;
    this.preloadAdjacentMedia();
  }

  prevMedia(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    if (!this.product.media?.length) return;
    this.mediaIndex =
      (this.mediaIndex - 1 + this.product.media.length) %
      this.product.media.length;
    this.preloadAdjacentMedia();
  }

  nextMedia(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    if (!this.product.media?.length) return;
    this.mediaIndex = (this.mediaIndex + 1) % this.product.media.length;
    this.preloadAdjacentMedia();
  }

  /**
   * Clear the loading overlay. Bound to both `(load)`/`(loadeddata)` and
   * `(error)` so a broken URL doesn't leave the spinner running.
   */
  onMediaSettled(src: string): void {
    this.mediaLoad.markSettled(src);
  }

  /** Prefetch the neighbouring images once the shopper browses the carousel. */
  private preloadAdjacentMedia(): void {
    this.mediaLoad.preloadImages(adjacentImageSrcs(this.product.media, this.mediaIndex));
  }

  // --- Audio ---

  toggleAudio(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    if (!this.hasAudio) return;

    // Stop any other player
    if (
      FeaturedProductCardComponent.currentPlayer &&
      FeaturedProductCardComponent.currentPlayer !== this
    ) {
      FeaturedProductCardComponent.currentPlayer.stopAudio();
    }

    if (this.isPlaying) {
      this.pauseAudio();
      return;
    }

    if (!this.audioEl) {
      this.audioEl = new Audio(this.product.audio![0]);
      this.audioEl.addEventListener('loadedmetadata', () => {
        this.audioDuration = this.audioEl!.duration;
        this.cdr.detectChanges();
      });
      this.audioEl.addEventListener('ended', () => {
        this.isPlaying = false;
        this.audioProgress = 0;
        this.audioCurrentTime = 0;
        this.cancelProgressLoop();
        if (FeaturedProductCardComponent.currentPlayer === this) {
          FeaturedProductCardComponent.currentPlayer = null;
        }
        this.cdr.detectChanges();
      });
    }

    FeaturedProductCardComponent.currentPlayer = this;
    this.audioEl.play().then(() => {
      this.isPlaying = true;
      this.startProgressLoop();
      this.cdr.detectChanges();
    }).catch(() => {
      this.isPlaying = false;
    });
  }

  onProgressClick(event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    if (!this.audioEl || !this.audioDuration) return;
    const bar = event.currentTarget as HTMLElement;
    const rect = bar.getBoundingClientRect();
    const pct = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    this.audioEl.currentTime = pct * this.audioDuration;
    this.audioProgress = pct * 100;
    this.audioCurrentTime = this.audioEl.currentTime;
  }

  // --- Cart ---

  addToCart(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    if (this.product.stockQuantity === 0) return;
    this.add.emit(this.product);
  }

  increase(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.increment.emit(this.product);
  }

  decrease(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.decrement.emit(this.product);
  }

  onQuantityInput(value: string): void {
    const parsed = Number(value);
    const sanitized = Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
    this.quantityChange.emit(sanitized);
  }

  // --- Lifecycle ---

  ngOnDestroy(): void {
    this.stopAudio();
    if (FeaturedProductCardComponent.currentPlayer === this) {
      FeaturedProductCardComponent.currentPlayer = null;
    }
  }

  // --- Helpers ---

  private pauseAudio(): void {
    if (this.audioEl) {
      this.audioEl.pause();
    }
    this.isPlaying = false;
    this.cancelProgressLoop();
  }

  private stopAudio(): void {
    if (this.audioEl) {
      this.audioEl.pause();
      this.audioEl.currentTime = 0;
    }
    this.isPlaying = false;
    this.audioProgress = 0;
    this.audioCurrentTime = 0;
    this.cancelProgressLoop();
  }

  private startProgressLoop(): void {
    this.cancelProgressLoop();
    const tick = () => {
      if (this.audioEl && this.audioDuration > 0) {
        this.audioCurrentTime = this.audioEl.currentTime;
        this.audioProgress = (this.audioCurrentTime / this.audioDuration) * 100;
        this.cdr.detectChanges();
      }
      this.animFrameId = requestAnimationFrame(tick);
    };
    this.animFrameId = requestAnimationFrame(tick);
  }

  private cancelProgressLoop(): void {
    if (this.animFrameId !== null) {
      cancelAnimationFrame(this.animFrameId);
      this.animFrameId = null;
    }
  }

  private formatTime(seconds: number): string {
    if (!seconds || !isFinite(seconds)) return '0:00';
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return `${m}:${s.toString().padStart(2, '0')}`;
  }
}
