import { Component, OnDestroy, OnInit, PLATFORM_ID, Inject } from '@angular/core';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { CartService } from '../cart/cart';
import { FeaturedProductCardComponent, FeaturedCardView } from '../shared/featured-product-card/featured-product-card';
import { ProductCardSkeletonComponent } from '../shared/product-card-skeleton/product-card-skeleton';
import { buildCollectionCards, buildProductPresentation, NavTaxonomyItem } from '../products/product-catalog';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../environments/environment';

declare const grecaptcha: any;

@Component({
  selector: 'app-home',
  imports: [CommonModule, TranslateModule, FormsModule, RouterModule, FeaturedProductCardComponent, ProductCardSkeletonComponent],
  templateUrl: './home.html',
  styleUrl: './home.css'
})
export class Home implements OnInit, OnDestroy {
  /** "Shop by collection" cards — the four categories, rendered with icons (no artwork). */
  readonly collectionCards: NavTaxonomyItem[] = buildCollectionCards();

  slides = [1, 2, 3, 4];
  currentIndex = 0;
  intervalId: any;
  email = '';
  consent = false;
  success = false;
  error = '';
  submitting = false;
  showConsentModal = false;

  // reCAPTCHA (shown inside the consent modal)
  captchaToken = '';
  captchaError = '';
  private recaptchaWidgetId: number | null = null;

  // Featured products from the dedicated featured_products table
  featuredProducts: FeaturedCardView[] = [];
  loading = true;

  private subscriptions = new Subscription();

  constructor(
    private cartService: CartService,
    private http: HttpClient,
    private translate: TranslateService,
    @Inject(PLATFORM_ID) private platformId: Object
  ) {
    this.intervalId = setInterval(() => this.next(), 5000);
  }

  /** Render the reCAPTCHA widget once its script is ready and the host exists. */
  private renderRecaptcha(): void {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }
    if (typeof grecaptcha === 'undefined' || !grecaptcha.render) {
      setTimeout(() => this.renderRecaptcha(), 200);
      return;
    }
    const container = document.getElementById('newsletter-recaptcha');
    // The host <div> only exists while the consent modal is open, and is
    // recreated each time; only render into an empty element.
    if (!container || container.childElementCount > 0) {
      return;
    }
    this.captchaToken = '';
    this.recaptchaWidgetId = grecaptcha.render('newsletter-recaptcha', {
      sitekey: environment.recaptchaSiteKey,
      callback: (token: string) => {
        this.captchaToken = token;
        this.captchaError = '';
      },
      'expired-callback': () => {
        this.captchaToken = '';
      }
    });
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
        ...buildProductPresentation(product, this.translate.currentLang || 'en'),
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
      chakra: bp.chakra || null,
      weight: bp.weight ? bp.weight * 1000 : 0,
      price: bp.price,
      originalPrice: bp.originalPrice ?? undefined,
      bg: bp.primaryImage ? `url('${bp.primaryImage}')` : 'linear-gradient(135deg,#e6d3b1,#cbae82)',
      stockQuantity: bp.stockQuantity,
      featured: bp.featured,
      description: bp.description,
      sku: bp.sku,
      images: bp.images,
      audio: bp.audio,
      videos: bp.videos,
      metadata: bp.metadata ?? undefined,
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
    this.captchaToken = '';
    this.captchaError = '';
    this.showConsentModal = true;
    // Render the widget once Angular has created the modal's host element.
    setTimeout(() => this.renderRecaptcha(), 100);
  }

  closeConsent() {
    this.showConsentModal = false;
    this.error = '';
    this.captchaToken = '';
    this.captchaError = '';
    this.recaptchaWidgetId = null;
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
    if (!this.captchaToken) {
      this.captchaError = this.translate.instant('NEWSLETTER.CAPTCHA_REQUIRED');
      return;
    }
    this.submitting = true;
    this.http
      .post(`${environment.apiUrl}/newsletter/subscribe`, {
        email: this.email.trim(),
        consent: this.consent,
        language: this.translate.currentLang || 'en',
        captchaToken: this.captchaToken,
      })
      .subscribe({
        next: () => {
          this.success = true;
          this.submitting = false;
          this.showConsentModal = false;
          this.email = '';
          this.consent = false;
          this.captchaToken = '';
          this.recaptchaWidgetId = null;
        },
        error: () => {
          this.error = this.translate.instant('NEWSLETTER.ERROR');
          this.submitting = false;
          if (this.recaptchaWidgetId !== null && typeof grecaptcha !== 'undefined') {
            grecaptcha.reset(this.recaptchaWidgetId);
            this.captchaToken = '';
          }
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
