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

/**
 * One hero carousel slide.
 *
 * `photo` slides overlay copy on a panoramic image; the single `values` slide is
 * assembled from HTML (icons + copy on a paper texture) rather than flattened
 * artwork, so its text stays translatable, selectable and legible on phones.
 */
export interface HeroSlide {
  id: string;
  kind: 'photo' | 'values';
  /** i18n keys — no copy is hard-coded in the template. */
  titleKey: string;
  subtitleKey: string;
  ctaKey: string;
  /** Empty for the `values` slide, which has no <img>. */
  altKey: string;
  /** Basename under `/assets/images/hero`, served as 1200w + 1920w WebP. */
  image?: string;
  /** Side of the frame the copy sits on — picked per image's quiet area. */
  align: 'left' | 'center' | 'right';
  /** `object-position`, keeping the subject framed when the 2.74:1 panorama is cropped. */
  focus?: string;
  /** Either a router destination… */
  route?: string;
  queryParams?: Record<string, string>;
  /** …or the id of a section on this page to smooth-scroll to. */
  scrollTo?: string;
}

/** A promise column on the `values` slide (icon + label + one-line detail). */
interface HeroValue {
  icon: string;
  labelKey: string;
  descKey: string;
}

/** Anchor id of the "shop by collection" section, used by the hero CTAs. */
const COLLECTIONS_ANCHOR = 'collections';

@Component({
  selector: 'app-home',
  imports: [CommonModule, TranslateModule, FormsModule, RouterModule, FeaturedProductCardComponent, ProductCardSkeletonComponent],
  templateUrl: './home.html',
  styleUrl: './home.css'
})
export class Home implements OnInit, OnDestroy {
  /** "Shop by collection" cards — the four categories, rendered with icons (no artwork). */
  readonly collectionCards: NavTaxonomyItem[] = buildCollectionCards();

  readonly collectionsAnchor = COLLECTIONS_ANCHOR;

  /**
   * Hero carousel. Artwork lives in `/assets/images/hero`; every string is an
   * i18n key under `HERO.*`. `align`/`focus` are tuned to each photo so the copy
   * lands on its quiet area and the subject survives the mobile crop.
   */
  readonly heroSlides: HeroSlide[] = [
    {
      id: 'universe',
      kind: 'photo',
      image: 'hero-universe',
      align: 'center',
      focus: '50% 55%',
      titleKey: 'HERO.UNIVERSE.TITLE',
      subtitleKey: 'HERO.UNIVERSE.SUBTITLE',
      ctaKey: 'HERO.UNIVERSE.CTA',
      altKey: 'HERO.UNIVERSE.ALT',
      scrollTo: COLLECTIONS_ANCHOR,
    },
    {
      id: 'training',
      kind: 'photo',
      image: 'hero-training',
      align: 'center',
      focus: '50% 45%',
      titleKey: 'HERO.TRAINING.TITLE',
      subtitleKey: 'HERO.TRAINING.SUBTITLE',
      ctaKey: 'HERO.TRAINING.CTA',
      altKey: 'HERO.TRAINING.ALT',
      route: '/info/nos-formations',
    },
    {
      id: 'voice',
      kind: 'photo',
      image: 'hero-voice',
      align: 'left',
      focus: '72% 50%',
      titleKey: 'HERO.VOICE.TITLE',
      subtitleKey: 'HERO.VOICE.SUBTITLE',
      ctaKey: 'HERO.VOICE.CTA',
      altKey: 'HERO.VOICE.ALT',
      route: '/products',
      queryParams: { type: 'bowls' },
    },
    {
      id: 'craft',
      kind: 'photo',
      image: 'hero-craft',
      align: 'right',
      focus: '30% 50%',
      titleKey: 'HERO.CRAFT.TITLE',
      subtitleKey: 'HERO.CRAFT.SUBTITLE',
      ctaKey: 'HERO.CRAFT.CTA',
      altKey: 'HERO.CRAFT.ALT',
      route: '/products',
      queryParams: { type: 'bowls' },
    },
    {
      id: 'collection',
      kind: 'photo',
      image: 'hero-collection',
      align: 'left',
      focus: '78% 50%',
      titleKey: 'HERO.COLLECTION.TITLE',
      subtitleKey: 'HERO.COLLECTION.SUBTITLE',
      ctaKey: 'HERO.COLLECTION.CTA',
      altKey: 'HERO.COLLECTION.ALT',
      route: '/products',
      queryParams: { type: 'bowls' },
    },
    {
      id: 'values',
      kind: 'values',
      align: 'center',
      titleKey: 'HERO.VALUES.TITLE',
      subtitleKey: 'HERO.VALUES.TAGLINE',
      ctaKey: 'HERO.VALUES.CTA',
      altKey: '',
      scrollTo: COLLECTIONS_ANCHOR,
    },
  ];

  /** The four promises shown on the `values` slide. */
  readonly heroValues: HeroValue[] = [
    { icon: 'fa-headphones', labelKey: 'HERO.VALUES.LISTEN', descKey: 'HERO.VALUES.LISTEN_DESC' },
    { icon: 'fa-hand-holding-heart', labelKey: 'HERO.VALUES.SELECTED', descKey: 'HERO.VALUES.SELECTED_DESC' },
    { icon: 'fa-leaf', labelKey: 'HERO.VALUES.NATURAL', descKey: 'HERO.VALUES.NATURAL_DESC' },
    { icon: 'fa-spa', labelKey: 'HERO.VALUES.WELLBEING', descKey: 'HERO.VALUES.WELLBEING_DESC' },
  ];

  currentIndex = 0;
  /** Autoplay handle; null while stopped (hover/focus, or reduced-motion). */
  private slideTimer: any = null;
  private autoplayPaused = false;
  private touchStartX = 0;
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
  ) {}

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
    this.startAutoplay();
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

  // ---------------------------------------------------------------------------
  // Hero carousel
  // ---------------------------------------------------------------------------

  /** Moves the track, wrapping in both directions. */
  private show(index: number): void {
    const total = this.heroSlides.length;
    this.currentIndex = ((index % total) + total) % total;
  }

  next(): void {
    this.show(this.currentIndex + 1);
    this.restartAutoplay();
  }

  prev(): void {
    this.show(this.currentIndex - 1);
    this.restartAutoplay();
  }

  /** Dot navigation. */
  goTo(index: number): void {
    this.show(index);
    this.restartAutoplay();
  }

  /** Autoplay is browser-only and skipped when the visitor asked for less motion. */
  private startAutoplay(): void {
    if (!isPlatformBrowser(this.platformId) || this.slideTimer) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    this.slideTimer = setInterval(() => this.show(this.currentIndex + 1), 6000);
  }

  private stopAutoplay(): void {
    if (this.slideTimer) {
      clearInterval(this.slideTimer);
      this.slideTimer = null;
    }
  }

  /** Gives a manually selected slide a full interval before it moves on. */
  private restartAutoplay(): void {
    if (this.autoplayPaused) return;
    this.stopAutoplay();
    this.startAutoplay();
  }

  /** Hovering or tabbing into the hero holds the current slide. */
  pauseAutoplay(): void {
    this.autoplayPaused = true;
    this.stopAutoplay();
  }

  resumeAutoplay(): void {
    this.autoplayPaused = false;
    this.startAutoplay();
  }

  onTouchStart(event: TouchEvent): void {
    this.touchStartX = event.changedTouches[0]?.clientX ?? 0;
  }

  /** Horizontal swipe (>40px) advances the carousel on touch devices. */
  onTouchEnd(event: TouchEvent): void {
    const endX = event.changedTouches[0]?.clientX ?? this.touchStartX;
    const delta = endX - this.touchStartX;
    if (Math.abs(delta) < 40) return;
    if (delta < 0) {
      this.next();
    } else {
      this.prev();
    }
  }

  /**
   * Hero CTAs that target a section of this page (the collection chooser) scroll
   * instead of navigating — the router has no anchor scrolling configured.
   */
  scrollToSection(id: string, event: Event): void {
    event.preventDefault();
    if (!isPlatformBrowser(this.platformId)) return;
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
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
    this.stopAutoplay();
    this.subscriptions.unsubscribe();
  }
}
