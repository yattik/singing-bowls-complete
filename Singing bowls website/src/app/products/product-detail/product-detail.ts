import { CommonModule } from '@angular/common';
import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { RouterModule, ActivatedRoute } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { switchMap, of } from 'rxjs';
import { CartService } from '../../cart/cart';
import { ImageLightboxComponent } from '../../shared/image-lightbox/image-lightbox';
import { TrustBadgesComponent } from '../../shared/trust-badges/trust-badges';
import { SkeletonComponent } from '../../shared/skeleton/skeleton';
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
  imports: [CommonModule, RouterModule, TranslateModule, ImageLightboxComponent, TrustBadgesComponent, SkeletonComponent],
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

  private readonly destroyRef = inject(DestroyRef);

  constructor(
    private readonly route: ActivatedRoute,
    private readonly catalog: ProductCatalogService,
    private readonly cart: CartService,
    private readonly translate: TranslateService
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
      this.updateBreadcrumbs();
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
  }

  /** Show the next media item in the main viewer (wraps around). */
  nextMedia(): void {
    if (!this.product || this.product.media.length <= 1) {
      return;
    }
    this.selectedImageIndex = (this.selectedImageIndex + 1) % this.product.media.length;
  }

  /** Show the previous media item in the main viewer (wraps around). */
  prevMedia(): void {
    if (!this.product || this.product.media.length <= 1) {
      return;
    }
    const count = this.product.media.length;
    this.selectedImageIndex = (this.selectedImageIndex - 1 + count) % count;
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
