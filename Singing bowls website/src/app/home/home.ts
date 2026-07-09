import { Component, OnDestroy, OnInit } from '@angular/core';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { CartService } from '../cart/cart';
import { FeaturedProductCardComponent, FeaturedCardView } from '../shared/featured-product-card/featured-product-card';
import { buildProductPresentation } from '../products/product-catalog';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../environments/environment';

@Component({
  selector: 'app-home',
  imports: [CommonModule, TranslateModule, FormsModule, RouterModule, FeaturedProductCardComponent],
  templateUrl: './home.html',
  styleUrl: './home.css'
})
export class Home implements OnInit, OnDestroy {
  slides = [1, 2, 3, 4];
  currentIndex = 0;
  intervalId: any;
  email = '';
  consent = false;
  success = false;
  error = '';
  submitting = false;
  showConsentModal = false;

  // Featured products from the dedicated featured_products table
  featuredProducts: FeaturedCardView[] = [];
  loading = true;

  private subscriptions = new Subscription();

  constructor(
    private cartService: CartService,
    private http: HttpClient,
    private translate: TranslateService
  ) {
    this.intervalId = setInterval(() => this.next(), 5000);
  }

  ngOnInit(): void {
    this.loadFeaturedProducts();
    
    // Subscribe to cart changes to update product quantities
    this.subscriptions.add(
      this.cartService.cartItems$.subscribe(() => {
        this.updateProductQuantities();
      })
    );

    // Reload featured products in the newly selected language.
    this.subscriptions.add(
      this.translate.onLangChange.subscribe(() => {
        this.loadFeaturedProducts();
      })
    );
  }

  private loadFeaturedProducts(): void {
    this.loading = true;
    this.subscriptions.add(
      this.http.get<any[]>(`${environment.apiUrl}/featured-products`).subscribe({
        next: (featured) => {
          if (!featured?.length) {
            this.loadCatalogFallback();
            return;
          }
          this.featuredProducts = this.toFeaturedCardViews(featured);
          this.loading = false;
        },
        error: (error) => {
          console.error('Error loading featured products:', error);
          this.loadCatalogFallback();
        }
      })
    );
  }

  private loadCatalogFallback(): void {
    this.subscriptions.add(
      this.http.get<any>(`${environment.apiUrl}/products`, {
        params: { limit: '8', sort: 'createdAt', order: 'desc' }
      }).subscribe({
        next: (response) => {
          const products = Array.isArray(response?.data) ? response.data : [];
          this.featuredProducts = this.toFeaturedCardViews(products);
          this.loading = false;
        },
        error: (error) => {
          console.error('Error loading fallback products:', error);
          this.featuredProducts = [];
          this.loading = false;
        }
      })
    );
  }

  private toFeaturedCardViews(items: any[]): FeaturedCardView[] {
    return items.map(bp => {
      const product = this.transformFeatured(bp);
      return {
        ...product,
        ...buildProductPresentation(product),
        quantity: this.getQuantityInCart(product.id)
      } as FeaturedCardView;
    });
  }

  /** Fallback transform identical to ProductCatalogService */
  private transformFeatured(bp: any): any {
    return {
      id: bp.id,
      title: bp.title,
      type: bp.type,
      chakra: bp.chakra || 'heart',
      weight: bp.weight ? bp.weight * 1000 : 0,
      price: bp.price,
      bg: bp.primaryImage ? `url('${bp.primaryImage}')` : 'linear-gradient(135deg,#e6d3b1,#cbae82)',
      stockQuantity: bp.stockQuantity,
      featured: bp.featured,
      description: bp.description,
      sku: bp.sku,
      images: bp.images,
      audio: bp.audio,
      videos: bp.videos,
    };
  }

  private getQuantityInCart(productId: string): number {
    const cartItem = this.cartService.items.find(item => (item.productId || item.id) === productId);
    return cartItem?.quantity || 0;
  }

  private updateProductQuantities(): void {
    this.featuredProducts = this.featuredProducts.map(product => ({
      ...product,
      quantity: this.getQuantityInCart(product.id)
    }));
  }

  addToCart(product: FeaturedCardView): void {
    this.cartService.addToCart(product);
  }

  updateQuantity(product: FeaturedCardView, newQuantity: number): void {
    if (newQuantity === 0) {
      this.cartService.removeItem(product.id);
    } else {
      this.cartService.updateQuantity(product.id, newQuantity);
    }
  }

  incrementQuantity(product: FeaturedCardView): void {
    const currentQty = this.getQuantityInCart(product.id);
    if (currentQty >= product.stockQuantity) return;
    this.updateQuantity(product, currentQty + 1);
  }

  decrementQuantity(product: FeaturedCardView): void {
    const currentQty = this.getQuantityInCart(product.id);
    if (currentQty > 0) {
      this.updateQuantity(product, currentQty - 1);
    }
  }

  next() {
    this.currentIndex = (this.currentIndex + 1) % this.slides.length;
  }
  prev() {
    this.currentIndex = (this.currentIndex - 1 + this.slides.length) % this.slides.length;
  }

  /** Sign up click: validate email format, then open the consent popup. */
  openConsent() {
    this.error = '';
    this.success = false;
    if (!this.email || !this.email.trim()) return;
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(this.email.trim())) {
      this.error = this.translate.instant('NEWSLETTER.INVALID_EMAIL');
      return;
    }
    this.consent = false;
    this.showConsentModal = true;
  }

  closeConsent() {
    this.showConsentModal = false;
    this.error = '';
  }

  onModalBackdrop(event: MouseEvent) {
    if (event.target === event.currentTarget) {
      this.closeConsent();
    }
  }

  /** Confirm button inside the popup: requires consent, then subscribes. */
  confirmSubscribe() {
    if (!this.consent) {
      this.error = this.translate.instant('NEWSLETTER.CONSENT_REQUIRED');
      return;
    }
    this.submitting = true;
    this.http
      .post(`${environment.apiUrl}/newsletter/subscribe`, {
        email: this.email.trim(),
        consent: this.consent,
        language: this.translate.currentLang || 'en',
      })
      .subscribe({
        next: () => {
          this.success = true;
          this.submitting = false;
          this.showConsentModal = false;
          this.email = '';
          this.consent = false;
        },
        error: () => {
          this.error = this.translate.instant('NEWSLETTER.ERROR');
          this.submitting = false;
        },
      });
  }

  trackByProduct(_index: number, product: FeaturedCardView) {
    return product.id;
  }

  ngOnDestroy(): void {
    clearInterval(this.intervalId);
    this.subscriptions.unsubscribe();
  }
}
