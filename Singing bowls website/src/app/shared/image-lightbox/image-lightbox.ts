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

export interface LightboxMedia {
  type: 'image' | 'video';
  src: string;
  poster?: string;
}

@Component({
  selector: 'app-image-lightbox',
  standalone: true,
  imports: [CommonModule, TranslateModule],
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

  ngOnChanges(changes: SimpleChanges): void {
    // When the lightbox is (re)opened, sync to the requested start index.
    if ((changes['isOpen'] || changes['startIndex']) && this.isOpen) {
      this.currentIndex = this.clampIndex(this.startIndex);
    }
  }

  get currentMedia(): LightboxMedia | null {
    return this.media[this.currentIndex] ?? null;
  }

  get hasMultiple(): boolean {
    return this.media.length > 1;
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
  }

  prev(event?: MouseEvent): void {
    event?.stopPropagation();
    if (!this.hasMultiple) {
      return;
    }
    this.currentIndex = (this.currentIndex - 1 + this.media.length) % this.media.length;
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
