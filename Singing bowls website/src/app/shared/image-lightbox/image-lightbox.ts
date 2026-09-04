import {
  Component,
  EventEmitter,
  HostListener,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { MediaLoaderComponent } from '../media-loader/media-loader';
import { MediaLoadTracker, adjacentImageSrcs } from '../media-load-tracker';

export interface LightboxMedia {
  type: 'image' | 'video';
  src: string;
  poster?: string;
}

@Component({
  selector: 'app-image-lightbox',
  standalone: true,
  imports: [CommonModule, TranslateModule, MediaLoaderComponent],
  templateUrl: './image-lightbox.html',
  styleUrls: ['./image-lightbox.css'],
})
export class ImageLightboxComponent implements OnChanges {
  @Input() isOpen = false;
  /** Media items (images and/or videos) to browse through. */
  @Input() media: LightboxMedia[] = [];
  /** Index to show when the lightbox opens. */
  @Input() startIndex = 0;
  @Input() alt = '';
  @Output() closed = new EventEmitter<void>();

  currentIndex = 0;

  /** Drives the spinner overlay while a newly selected media item loads. */
  private readonly mediaLoad = new MediaLoadTracker();

  ngOnChanges(changes: SimpleChanges): void {
    // When the lightbox is (re)opened, sync to the requested start index.
    if ((changes['isOpen'] || changes['startIndex']) && this.isOpen) {
      this.currentIndex = this.clampIndex(this.startIndex);
      this.preloadAdjacentMedia();
    }
  }

  get currentMedia(): LightboxMedia | null {
    return this.media[this.currentIndex] ?? null;
  }

  get hasMultiple(): boolean {
    return this.media.length > 1;
  }

  /**
   * True while the visible media item is still loading. Full-size lightbox
   * images are the slowest to arrive, so without this the previous image stays
   * on screen and prev/next looks unresponsive.
   */
  get isMediaLoading(): boolean {
    return this.mediaLoad.isLoading(this.currentMedia?.src);
  }

  /** Bound to `(load)`/`(loadeddata)` and `(error)` — a broken URL must not spin forever. */
  onMediaSettled(src: string): void {
    this.mediaLoad.markSettled(src);
  }

  @HostListener('document:keydown.escape')
  onEscKey(): void {
    if (this.isOpen) {
      this.close();
    }
  }

  @HostListener('document:keydown.arrowRight')
  onArrowRight(): void {
    if (this.isOpen) {
      this.next();
    }
  }

  @HostListener('document:keydown.arrowLeft')
  onArrowLeft(): void {
    if (this.isOpen) {
      this.prev();
    }
  }

  next(event?: MouseEvent): void {
    event?.stopPropagation();
    if (!this.hasMultiple) {
      return;
    }
    this.currentIndex = (this.currentIndex + 1) % this.media.length;
    this.preloadAdjacentMedia();
  }

  prev(event?: MouseEvent): void {
    event?.stopPropagation();
    if (!this.hasMultiple) {
      return;
    }
    this.currentIndex = (this.currentIndex - 1 + this.media.length) % this.media.length;
    this.preloadAdjacentMedia();
  }

  /** Prefetch the neighbouring images so prev/next (and arrow keys) feel instant. */
  private preloadAdjacentMedia(): void {
    this.mediaLoad.preloadImages(adjacentImageSrcs(this.media, this.currentIndex));
  }

  close(): void {
    this.closed.emit();
  }

  onBackdropClick(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.close();
    }
  }

  private clampIndex(index: number): number {
    if (this.media.length === 0) {
      return 0;
    }
    return Math.min(Math.max(index, 0), this.media.length - 1);
  }
}
