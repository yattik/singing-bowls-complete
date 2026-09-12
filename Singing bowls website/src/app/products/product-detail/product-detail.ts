import { CommonModule } from '@angular/common';
import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterModule, ActivatedRoute } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { switchMap, of } from 'rxjs';
import { CartService } from '../../cart/cart';
import { AuthService } from '../../services/auth.service';
import { ToastService } from '../../services/toast.service';
import { ImageLightboxComponent } from '../../shared/image-lightbox/image-lightbox';
import { TrustBadgesComponent } from '../../shared/trust-badges/trust-badges';
import { SkeletonComponent } from '../../shared/skeleton/skeleton';
import { MediaLoaderComponent } from '../../shared/media-loader/media-loader';
import { MediaLoadTracker, adjacentImageSrcs } from '../../shared/media-load-tracker';
import {
  Product,
  ProductCatalogService,
  ProductPresentation,
  buildProductPresentation,
  TYPE_TO_CATEGORY,
  TYPE_MAP
} from '../product-catalog';

interface DetailProduct extends Product, ProductPresentation {
  quantity: number;
}

@Component({
  selector: 'app-product-detail',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, TranslateModule, ImageLightboxComponent, TrustBadgesComponent, SkeletonComponent, MediaLoaderComponent],
  templateUrl: './product-detail.html',
  styleUrl: './product-detail.css'
})
export class ProductDetailComponent implements OnInit {
  product: DetailProduct | null = null;
  selectedImageIndex = 0;
  lightboxOpen = false;
  loading = true;
  breadcrumbs: Array<{ labelKey?: string; label?: string; link?: any[]; queryParams?: Record<string, string>; isCurrent?: boolean }> = [];

  readonly typeToCategory = TYPE_TO_CATEGORY;
  readonly typeMap = TYPE_MAP;

  // ── Restock request ("notify me when back in stock") ──────────────────────
  restockEmail = '';
  restockSubmitting = false;
  /** Set once a request has been recorded for the current product this visit. */
  restockRequested = false;

  private readonly destroyRef = inject(DestroyRef);

  /** Drives the spinner overlay while a newly selected media item loads. */
  private readonly mediaLoad = new MediaLoadTracker();

  constructor(
    private readonly route: ActivatedRoute,
    private readonly catalog: ProductCatalogService,
    private readonly cart: CartService,
    private readonly translate: TranslateService,
    private readonly auth: AuthService,
    private readonly toast: ToastService
  ) {}

  ngOnInit(): void {
    this.route.paramMap.pipe(
      takeUntilDestroyed(this.destroyRef),
      switchMap(params => {
        const id = params.get('id');
        if (!id) {
          return of(null);
        }
        this.loading = true;
        return this.catalog.findById(id);
      })
    ).subscribe(baseProduct => {
      this.loading = false;
      if (!baseProduct) {
        this.product = null;
        this.updateBreadcrumbs();
        return;
      }

      this.product = this.hydrateProduct(baseProduct);
      this.selectedImageIndex = 0;
      this.preloadAdjacentMedia();
      this.updateBreadcrumbs();
      this.resetRestockState(baseProduct.id);
    });

    this.cart.cartItems$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      if (this.product) {
        // Just update the quantity, don't refetch
        this.product = {
          ...this.product,
          quantity: this.getQuantityInCart(this.product.id)
        };
      }
    });

    this.subscribeToLanguageChange();
  }

  /**
   * Re-fetch the current product when the language changes so the title and
   * description update to the newly selected language.
   */
  private subscribeToLanguageChange(): void {
    this.translate.onLangChange.pipe(
      takeUntilDestroyed(this.destroyRef),
      switchMap(() => {
        const id = this.product?.id;
        if (!id) {
          return of(null);
        }
        return this.catalog.findById(id);
      })
    ).subscribe(baseProduct => {
      if (baseProduct) {
        this.product = this.hydrateProduct(baseProduct);
        this.updateBreadcrumbs();
      }
    });
  }

  changeSelectedImage(index: number): void {
    this.selectedImageIndex = index;
    this.preloadAdjacentMedia();
  }

  /** Show the next media item in the main viewer (wraps around). */
  nextMedia(): void {
    if (!this.product || this.product.media.length <= 1) {
      return;
    }
    this.selectedImageIndex = (this.selectedImageIndex + 1) % this.product.media.length;
    this.preloadAdjacentMedia();
  }

  /** Show the previous media item in the main viewer (wraps around). */
  prevMedia(): void {
    if (!this.product || this.product.media.length <= 1) {
      return;
    }
    const count = this.product.media.length;
    this.selectedImageIndex = (this.selectedImageIndex - 1 + count) % count;
    this.preloadAdjacentMedia();
  }

  /** The media item currently shown in the main viewer. */
  get currentMedia(): { type: 'image' | 'video'; src: string; poster?: string } | null {
    return this.product?.media?.[this.selectedImageIndex] ?? null;
  }

  /**
   * True while the selected media item is still loading. The viewer reuses one
   * `<img>`/`<video>` element, so without this the previous frame stays visible
   * and a prev/next click looks like it did nothing.
   */
  get isMediaLoading(): boolean {
    return this.mediaLoad.isLoading(this.currentMedia?.src);
  }

  /** Bound to `(load)`/`(loadeddata)` and `(error)` — a broken URL must not spin forever. */
  onMediaSettled(src: string): void {
    this.mediaLoad.markSettled(src);
  }

  /** Prefetch the neighbouring images so prev/next feels instant. */
  private preloadAdjacentMedia(): void {
    this.mediaLoad.preloadImages(adjacentImageSrcs(this.product?.media, this.selectedImageIndex));
  }

  openLightbox(): void {
    this.lightboxOpen = true;
  }

  closeLightbox(): void {
    this.lightboxOpen = false;
  }

  get discountPercent(): number {
    if (!this.product?.originalPrice || this.product.originalPrice <= this.product.price) return 0;
    return Math.round((1 - this.product.price / this.product.originalPrice) * 100);
  }

  updateQuantityFromInput(value: number): void {
    if (!this.product) {
      return;
    }
    let sanitized = Number.isFinite(value) ? Math.max(0, value) : 0;
    if (sanitized > this.product.stockQuantity) {
      sanitized = this.product.stockQuantity;
    }
    this.cart.updateQuantity(this.product.id, sanitized);
  }

  addToCart(): void {
    if (!this.product) {
      return;
    }
    this.cart.addToCart(this.product);
  }

  get isLoggedIn(): boolean {
    return this.auth.isAuthenticated();
  }

  /**
   * Whether the current product is a Tibetan bowl. Gates the bowl-only reassurance
   * copy (craft note, "guide d'achat" prompt) and the guarantee trust badge — the
   * client confirmed those apply to bowls only, not malas/statues/etc.
   */
  get isBowl(): boolean {
    return !!this.product && this.typeToCategory[this.product.type] === 'bowls';
  }

  /**
   * Submit a "notify me when back in stock" request. Signed-in shoppers only
   * need to click — their account email is resolved server-side. Guests must
   * type an email first (template keeps the submit button disabled until
   * `restockEmail` looks like one). The server owns the actual anti-spam
   * cooldown; the `restockRequested_<id>` localStorage flag here is only a
   * same-browser UX nicety so the button doesn't invite an instant re-click.
   */
  requestRestock(): void {
    if (!this.product || this.restockSubmitting) {
      return;
    }
    const email = this.isLoggedIn ? undefined : this.restockEmail.trim();
    if (!this.isLoggedIn && !email) {
      return;
    }

    this.restockSubmitting = true;
    this.catalog.requestRestock(this.product.id, email).subscribe(result => {
      this.restockSubmitting = false;
      if (!result.success) {
        this.toast.error(this.translate.instant('PRODUCTS.RESTOCK.ERROR'));
        return;
      }

      if (result.alreadyInStock) {
        this.toast.info(this.translate.instant('PRODUCTS.RESTOCK.ALREADY_IN_STOCK'));
        return;
      }

      this.restockRequested = true;
      this.markRestockRequested(this.product!.id);
      const key = result.alreadyRequested
        ? 'PRODUCTS.RESTOCK.ALREADY_REQUESTED'
        : 'PRODUCTS.RESTOCK.SUCCESS';
      this.toast.success(this.translate.instant(key));
    });
  }

  private resetRestockState(productId: string): void {
    this.restockEmail = '';
    this.restockSubmitting = false;
    this.restockRequested = this.hasRequestedRestock(productId);
  }

  private hasRequestedRestock(productId: string): boolean {
    try {
      return localStorage.getItem(`restockRequested_${productId}`) === '1';
    } catch {
      return false;
    }
  }

  private markRestockRequested(productId: string): void {
    try {
      localStorage.setItem(`restockRequested_${productId}`, '1');
    } catch {
      // localStorage unavailable (e.g. private browsing) — non-critical, skip.
    }
  }

  incrementQuantity(): void {
    if (!this.product) {
      return;
    }
    if (this.product.quantity >= this.product.stockQuantity) {
      return;
    }
    this.cart.updateQuantity(this.product.id, this.product.quantity + 1);
  }

  decrementQuantity(): void {
    if (!this.product) {
      return;
    }
    this.cart.updateQuantity(this.product.id, this.product.quantity - 1);
  }

  private hydrateProduct(baseProduct: Product): DetailProduct {
    const presentation = buildProductPresentation(baseProduct, this.translate.currentLang || 'en');
    const quantity = this.getQuantityInCart(baseProduct.id);

    return {
      ...baseProduct,
      ...presentation,
      quantity
    };
  }

  private getQuantityInCart(productId: string): number {
    const item = this.cart.items.find(it => it.productId === productId);
    return item?.quantity ?? 0;
  }

  private updateBreadcrumbs(): void {
    const crumbs: Array<{ labelKey?: string; label?: string; link?: any[]; queryParams?: Record<string, string>; isCurrent?: boolean }> = [
      { labelKey: 'PRODUCTS.BREADCRUMB_HOME', link: ['/'] },
      { labelKey: 'PRODUCTS.TITLE', link: ['/products'] }
    ];

    if (this.product) {
      const categoryKey = this.typeToCategory[this.product.type];
      if (categoryKey) {
        crumbs.push({
          labelKey: this.typeMap[categoryKey] ?? 'PRODUCTS.TITLE',
          link: ['/products'],
          queryParams: { type: categoryKey }
        });
      }

      crumbs.push({ label: this.product.title, isCurrent: true });
    } else {
      crumbs.push({ labelKey: 'PRODUCTS.DETAIL_NOT_FOUND_TITLE', isCurrent: true });
    }

    this.breadcrumbs = crumbs;
  }
}
