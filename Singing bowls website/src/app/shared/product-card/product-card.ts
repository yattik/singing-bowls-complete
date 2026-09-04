import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, OnDestroy, Output, ChangeDetectorRef } from '@angular/core';
import { RouterModule } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { Product, ProductPresentation, ProductMediaItem } from '../../products/product-catalog';
import { MediaLoaderComponent } from '../media-loader/media-loader';
import { MediaLoadTracker, adjacentImageSrcs } from '../media-load-tracker';

export type ProductCardView = (Product & ProductPresentation) & {
  quantity: number;
};

@Component({
  selector: 'app-product-card',
  standalone: true,
  imports: [CommonModule, RouterModule, TranslateModule, MediaLoaderComponent],
  templateUrl: './product-card.html',
  styleUrl: './product-card.css'
})
export class ProductCardComponent implements OnDestroy {
  private static currentPlayer: ProductCardComponent | null = null;

  @Input({ required: true }) product!: ProductCardView;
  @Input() active = false;
  @Input() detailLink: any[] | null = null;

  @Output() add = new EventEmitter<ProductCardView>();
  @Output() increment = new EventEmitter<ProductCardView>();
  @Output() decrement = new EventEmitter<ProductCardView>();
  @Output() quantityChange = new EventEmitter<number>();
  @Output() focusProduct = new EventEmitter<ProductCardView>();

  mediaIndex = 0;

  // Audio player state
  isPlaying = false;
  audioProgress = 0;
  audioDuration = 0;
  audioCurrentTime = 0;
  private audioEl: HTMLAudioElement | null = null;
  private animFrameId: number | null = null;

  /** Drives the spinner overlay while a newly selected media item loads. */
  private readonly mediaLoad = new MediaLoadTracker();

  constructor(private cdr: ChangeDetectorRef) {}

  get hasMultipleMedia(): boolean {
    return (this.product.media?.length ?? 0) > 1;
  }

  /** True while the visible media item has not finished loading. */
  get isMediaLoading(): boolean {
    return this.mediaLoad.isLoading(this.currentMedia?.src);
  }

  get currentMedia(): ProductMediaItem | null {
    return this.product.media?.[this.mediaIndex] ?? null;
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

  onMouseEnter(): void {
    this.focusProduct.emit(this.product);
  }

  onFocus(): void {
    this.focusProduct.emit(this.product);
  }

  showMedia(index: number): void {
    this.mediaIndex = index;
    this.preloadAdjacentMedia();
  }

  prevMedia(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    if (!this.product.media?.length) {
      return;
    }
    this.mediaIndex = (this.mediaIndex - 1 + this.product.media.length) % this.product.media.length;
    this.preloadAdjacentMedia();
  }

  nextMedia(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    if (!this.product.media?.length) {
      return;
    }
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

  /**
   * Prefetch the neighbouring images so further clicks feel instant. Only runs
   * once the shopper actually browses the carousel, to keep listing pages from
   * downloading every product's whole gallery up front.
   */
  private preloadAdjacentMedia(): void {
    this.mediaLoad.preloadImages(adjacentImageSrcs(this.product.media, this.mediaIndex));
  }

  addToCart(): void {
    if (this.product.stockQuantity === 0) {
      return;
    }
    this.add.emit(this.product);
  }

  increase(): void {
    this.increment.emit(this.product);
  }

  decrease(): void {
    this.decrement.emit(this.product);
  }

  onQuantityInput(value: string): void {
    const parsed = Number(value);
    const sanitized = Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
    this.quantityChange.emit(sanitized);
  }

  toggleAudio(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    if (!this.hasAudio) return;

    // Stop any other player
    if (ProductCardComponent.currentPlayer && ProductCardComponent.currentPlayer !== this) {
      ProductCardComponent.currentPlayer.stopAudio();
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
        if (ProductCardComponent.currentPlayer === this) {
          ProductCardComponent.currentPlayer = null;
        }
        this.cdr.detectChanges();
      });
    }

    ProductCardComponent.currentPlayer = this;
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

  ngOnDestroy(): void {
    this.stopAudio();
    if (ProductCardComponent.currentPlayer === this) {
      ProductCardComponent.currentPlayer = null;
    }
  }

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
