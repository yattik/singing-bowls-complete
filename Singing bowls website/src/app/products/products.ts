import { Component, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { Subject, Subscription, debounceTime } from 'rxjs';
import { CartService } from '../cart/cart';
import { ProductCardComponent, ProductCardView } from '../shared/product-card/product-card';
import { ProductCardSkeletonComponent } from '../shared/product-card-skeleton/product-card-skeleton';
import { MediaLoaderComponent } from '../shared/media-loader/media-loader';
import { MediaLoadTracker, adjacentImageSrcs } from '../shared/media-load-tracker';
import {
  Product,
  ProductCatalogService,
  FilterRanges,
  buildProductPresentation,
  ProductPresentation,
  TYPE_MAP,
  taxonomyIcon,
  CHAKRA_MAP,
  CATEGORY_GROUPS,
  TYPE_TO_CATEGORY,
  NavTaxonomyItem,
  TaxonomyBlock,
  publicSubcategories,
  taxonomyContent
} from './product-catalog';

type EnrichedProduct = ProductCardView;

export interface SortOption {
  value: string;
  order: 'asc' | 'desc';
  labelKey: string;
}

@Component({
  selector: 'app-products',
  imports: [CommonModule, FormsModule, TranslateModule, RouterModule, ProductCardComponent, ProductCardSkeletonComponent, MediaLoaderComponent],
  templateUrl: './products.html',
  styleUrl: './products.css'
})
export class ProductsComponent implements OnInit, OnDestroy {
  typeMap: Record<string, string> = TYPE_MAP;
  chakraMap = CHAKRA_MAP;

  private readonly categoryGroups: Record<string, string[]> = CATEGORY_GROUPS;
  private readonly typeToCategory: Record<string, string> = { ...TYPE_TO_CATEGORY };

  chakras = Object.entries(this.chakraMap).map(([value, label]) => ({ value, label }));

  // Sorting
  sortOptions: SortOption[] = [
    { value: 'price', order: 'asc', labelKey: 'PRODUCTS.SORT_PRICE_LOW' },
    { value: 'price', order: 'desc', labelKey: 'PRODUCTS.SORT_PRICE_HIGH' },
    { value: 'title', order: 'asc', labelKey: 'PRODUCTS.SORT_NAME_AZ' },
    { value: 'title', order: 'desc', labelKey: 'PRODUCTS.SORT_NAME_ZA' },
    { value: 'weight', order: 'asc', labelKey: 'PRODUCTS.SORT_WEIGHT_LOW' },
    { value: 'weight', order: 'desc', labelKey: 'PRODUCTS.SORT_WEIGHT_HIGH' },
    { value: 'createdAt', order: 'desc', labelKey: 'PRODUCTS.SORT_NEWEST' },
  ];
  selectedSortIndex = 0; // Default: price low-to-high

  // Filter ranges from backend
  filterRanges: FilterRanges = {
    price: { min: 0, max: 10000 },
    weight: { min: 0, max: 100 }
  };

  selectedProduct: EnrichedProduct | null = null;
  selectedImageIndex = 0;
  /** Drives the hero viewer's spinner overlay while a media item loads. */
  private readonly mediaLoad = new MediaLoadTracker();
  breadcrumbs: Array<{ labelKey?: string; label?: string; link?: any[]; queryParams?: Record<string, string>; isCurrent?: boolean }> = [];

  // ── Category landing state (title + editorial copy + sub-category tiles) ──
  /** Category currently being browsed, derived from the `type` query param. */
  activeCategory: string | null = null;
  /** Sub-category currently being browsed, or `null` when the whole category is shown. */
  activeSubcategory: string | null = null;
  /** Editorial block for the sub-category when one is selected, otherwise for the category. */
  taxonomyBlock: TaxonomyBlock | null = null;
  /** Sub-category tiles for the active category — empty when they are admin-only. */
  subcategoryTiles: NavTaxonomyItem[] = [];

  products: Product[] = [];
  loading = true;
  loadingMore = false;

  // Pagination
  currentPage = 1;
  pageSize = 20;
  totalProducts = 0;
  totalPages = 0;
  hasMore = false;

  query = '';
  filters: any = { chakra: '', hasDiscount: false, minWeight: 0, maxWeight: 0, minPrice: 0, maxPrice: 0 };
  showFilters = false;
  visible: EnrichedProduct[] = [];

  // Debounced search/filter
  private filterChanged$ = new Subject<void>();
  private subscriptions = new Subscription();

  constructor(
    private route: ActivatedRoute,
    private cartService: CartService,
    private catalog: ProductCatalogService,
    private translate: TranslateService
  ) {}

  ngOnInit(): void {
    // Load filter ranges from backend
    this.subscriptions.add(
      this.catalog.getFilterRanges().subscribe(ranges => {
        this.filterRanges = ranges;
        // Convert weight from kg to grams for the slider
        this.filterRanges.weight.min = Math.floor(ranges.weight.min * 1000);
        this.filterRanges.weight.max = Math.ceil(ranges.weight.max * 1000);
        // Set initial slider values to full range
        this.filters.minPrice = this.filterRanges.price.min;
        this.filters.maxPrice = this.filterRanges.price.max;
        this.filters.minWeight = this.filterRanges.weight.min;
        this.filters.maxWeight = this.filterRanges.weight.max;
        // Now load products
        this.loadProducts();
      })
    );

    // Debounce filter changes for slider inputs
    this.subscriptions.add(
      this.filterChanged$.pipe(debounceTime(400)).subscribe(() => {
        this.currentPage = 1;
        this.loadProducts();
      })
    );

    // Subscribe to route query params
    this.subscriptions.add(
      this.route.queryParamMap.subscribe(qp => {
        const type = qp.get('type');
        const promo = qp.get('promo');
        const chakra = qp.get('chakra');
        this.filters.type = type || '';
        this.filters.hasDiscount = promo === 'true';
        // Lets a spec-sheet "Note / Chakra" link (or any other deep link) land on the
        // catalogue pre-filtered by chakra, the same way `type` is driven by the URL.
        this.filters.chakra = chakra || '';
        this.updateTaxonomyContext();
        if (!this.loading) {
          this.currentPage = 1;
          this.loadProducts();
        }
      })
    );

    // Subscribe to cart changes to update product quantities
    this.subscriptions.add(
      this.cartService.cartItems$.subscribe(() => {
        this.updateProductQuantities();
      })
    );

    // Reload products when the UI language changes so titles/descriptions
    // are re-fetched from the backend in the newly selected language.
    this.subscriptions.add(
      this.translate.onLangChange.subscribe(() => {
        if (!this.loading) {
          this.currentPage = 1;
          this.loadProducts();
        }
      })
    );

    this.selectedProduct = null;
  }

  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
    this.filterChanged$.complete();
  }

  private loadProducts(append = false): void {
    if (!append) {
      this.loading = true;
    } else {
      this.loadingMore = true;
    }

    const sort = this.sortOptions[this.selectedSortIndex];
    const backendFilters: any = {
      page: this.currentPage,
      limit: this.pageSize,
      sort: sort.value,
      order: sort.order,
    };

    // Apply filters
    if (this.filters.type) {
      // Check if it's a category or a type
      if (this.categoryGroups[this.filters.type]) {
        backendFilters.category = this.filters.type;
      } else {
        backendFilters.type = this.filters.type;
      }
    }
    if (this.filters.chakra) backendFilters.chakra = this.filters.chakra;
    if (this.query.trim()) backendFilters.search = this.query.trim();
    if (this.filters.hasDiscount) backendFilters.hasDiscount = true;

    // Price filter - only send if not at full range
    if (this.filters.minPrice > this.filterRanges.price.min) {
      backendFilters.minPrice = this.filters.minPrice;
    }
    if (this.filters.maxPrice < this.filterRanges.price.max) {
      backendFilters.maxPrice = this.filters.maxPrice;
    }

    // Weight filter - convert grams back to kg for backend, only if not at full range
    if (this.filters.minWeight > this.filterRanges.weight.min) {
      backendFilters.minWeight = this.filters.minWeight / 1000;
    }
    if (this.filters.maxWeight < this.filterRanges.weight.max) {
      backendFilters.maxWeight = this.filters.maxWeight / 1000;
    }

    this.subscriptions.add(
      this.catalog.getProducts(backendFilters).subscribe({
        next: (result) => {
          const enriched = result.products.map(p => this.enrichProduct(p));
          if (append) {
            this.products = [...this.products, ...result.products];
            this.visible = [...this.visible, ...enriched];
          } else {
            this.products = result.products;
            this.visible = enriched;
          }
          this.totalProducts = result.total;
          this.totalPages = result.totalPages;
          this.hasMore = this.currentPage < result.totalPages;
          this.loading = false;
          this.loadingMore = false;
          this.ensureSelectedProduct();
          this.updateBreadcrumbs();
        },
        error: (error) => {
          console.error('Error loading products:', error);
          this.loading = false;
          this.loadingMore = false;
          if (!append) {
            this.products = [];
            this.visible = [];
          }
        }
      })
    );
  }

  loadMore(): void {
    if (this.hasMore && !this.loadingMore) {
      this.currentPage++;
      this.loadProducts(true);
    }
  }

  private enrichProduct(p: Product): EnrichedProduct {
    const presentation = buildProductPresentation(p, this.translate.currentLang || 'en');
    return {
      ...p,
      ...presentation,
      quantity: this.getQuantityInCart(p.id)
    };
  }

  private updateProductQuantities(): void {
    this.visible = this.visible.map(product => ({
      ...product,
      quantity: this.getQuantityInCart(product.id)
    }));

    if (this.selectedProduct) {
      const refreshed = this.visible.find(p => p.id === this.selectedProduct?.id);
      if (refreshed) {
        this.selectedProduct = refreshed;
      }
    }
  }

  private getQuantityInCart(productId: string): number {
    const cartItem = this.cartService.items.find(item => (item.productId || item.id) === productId);
    return cartItem?.quantity || 0;
  }

  addToCart(product: Product): void {
    this.cartService.addToCart(product);
  }

  updateQuantity(product: Product, newQuantity: number): void {
    if (newQuantity === 0) {
      this.cartService.removeItem(product.id);
    } else {
      this.cartService.updateQuantity(product.id, newQuantity);
    }
  }

  incrementQuantity(product: Product): void {
    const currentQty = this.getQuantityInCart(product.id);
    if (currentQty >= product.stockQuantity) return;
    this.updateQuantity(product, currentQty + 1);
  }

  decrementQuantity(product: Product): void {
    const currentQty = this.getQuantityInCart(product.id);
    if (currentQty > 0) {
      this.updateQuantity(product, currentQty - 1);
    }
  }

  trackByProduct(_index: number, product: EnrichedProduct) {
    return product.id;
  }

  // Called on search input
  onSearchChange(): void {
    this.filterChanged$.next();
  }

  // Called on filter slider / dropdown change
  onFilterChange(): void {
    this.filterChanged$.next();
  }

  // Called on immediate filter like select dropdowns
  onImmediateFilterChange(): void {
    this.currentPage = 1;
    this.loadProducts();
  }

  onSortChange(): void {
    this.currentPage = 1;
    this.loadProducts();
  }

  reset() {
    this.query = '';
    this.filters = {
      // Keep the browsed category/sub-category: it comes from the route, not the filter panel.
      type: this.filters.type || '',
      chakra: '',
      hasDiscount: false,
      minWeight: this.filterRanges.weight.min,
      maxWeight: this.filterRanges.weight.max,
      minPrice: this.filterRanges.price.min,
      maxPrice: this.filterRanges.price.max
    };
    this.selectedSortIndex = 0;
    this.currentPage = 1;
    this.loadProducts();
  }

  toggleFilterPanel() {
    this.showFilters = !this.showFilters;
  }

  selectProduct(product: EnrichedProduct, scroll: boolean = true) {
    this.selectedProduct = product;
    this.selectedImageIndex = 0;
    this.preloadAdjacentMedia();
    this.updateBreadcrumbs();
    if (scroll && typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  changeSelectedImage(index: number) {
    this.selectedImageIndex = index;
    this.preloadAdjacentMedia();
  }

  /** The media item currently shown in the hero viewer. */
  get currentHeroMedia(): { type: 'image' | 'video'; src: string; poster?: string } | null {
    return this.selectedProduct?.media?.[this.selectedImageIndex] ?? null;
  }

  /**
   * True while the hero media is still loading. The viewer reuses one
   * `<img>`/`<video>` element, so without this the previous frame stays on
   * screen and a thumbnail click looks like it did nothing.
   */
  get isHeroMediaLoading(): boolean {
    return this.mediaLoad.isLoading(this.currentHeroMedia?.src);
  }

  /** Bound to `(load)`/`(loadeddata)` and `(error)` — a broken URL must not spin forever. */
  onHeroMediaSettled(src: string): void {
    this.mediaLoad.markSettled(src);
  }

  /** Prefetch the neighbouring images so the next thumbnail click feels instant. */
  private preloadAdjacentMedia(): void {
    this.mediaLoad.preloadImages(
      adjacentImageSrcs(this.selectedProduct?.media, this.selectedImageIndex)
    );
  }

  formatWeight(grams: number): string {
    if (grams >= 1000) {
      return (grams / 1000).toFixed(1) + ' kg';
    }
    return Math.round(grams) + ' g';
  }

  formatPrice(price: number): string {
    return '€' + price.toFixed(0);
  }

  private buildProductMeta(product: Product): ProductPresentation {
    return buildProductPresentation(product, this.translate.currentLang || 'en');
  }

  private ensureSelectedProduct(): void {
    if (this.visible.length === 0) {
      this.selectedProduct = null;
      this.selectedImageIndex = 0;
      return;
    }

    if (this.selectedProduct) {
      const existing = this.visible.find(p => p.id === this.selectedProduct?.id);
      if (existing) {
        const preservedIndex = this.selectedImageIndex;
        this.selectedProduct = existing;
        if (preservedIndex < existing.media.length) {
          this.selectedImageIndex = preservedIndex;
        } else {
          this.selectedImageIndex = 0;
        }
        return;
      } else {
        this.selectedProduct = null;
        this.selectedImageIndex = 0;
      }
    }
  }

  private updateBreadcrumbs(): void {
    const crumbs: Array<{ labelKey?: string; label?: string; link?: any[]; queryParams?: Record<string, string>; isCurrent?: boolean }> = [
      { labelKey: 'PRODUCTS.BREADCRUMB_HOME', link: ['/'] },
      { labelKey: 'PRODUCTS.TITLE', link: ['/products'] }
    ];

    const categoryKey = this.getCurrentCategoryKey();
    if (categoryKey) {
      crumbs.push({
        labelKey: this.typeMap[categoryKey] ?? 'PRODUCTS.TITLE',
        link: ['/products'],
        queryParams: { type: categoryKey }
      });
    }

    // Only add a sub-category crumb when the shopper navigated to one explicitly.
    if (this.activeSubcategory && this.activeSubcategory !== categoryKey) {
      crumbs.push({
        labelKey: this.typeMap[this.activeSubcategory] ?? 'PRODUCTS.TITLE',
        link: ['/products'],
        queryParams: { type: this.activeSubcategory }
      });
    }

    if (this.selectedProduct) {
      crumbs.push({ label: this.selectedProduct.title, isCurrent: true });
    }

    this.breadcrumbs = crumbs;
  }

  private getCurrentCategoryKey(): string | null {
    const directType = this.filters.type as string;
    if (directType) {
      if (this.categoryGroups[directType]) {
        return directType;
      }
      return this.typeToCategory[directType] ?? null;
    }

    if (this.selectedProduct) {
      return this.typeToCategory[this.selectedProduct.type] ?? null;
    }

    return null;
  }

  /**
   * Resolve the category landing context from the `type` query param: which category is
   * being browsed, whether a sub-category is selected, which editorial block to show, and
   * which sub-category tiles to offer. `type` carries either a category or a sub-category
   * slug, so both cases are handled here.
   */
  private updateTaxonomyContext(): void {
    const type = (this.filters.type as string) || '';
    const isCategory = !!this.categoryGroups[type];

    this.activeCategory = type ? (isCategory ? type : (this.typeToCategory[type] ?? null)) : null;
    this.activeSubcategory = type && !isCategory ? type : null;

    this.subcategoryTiles = this.activeCategory
      ? publicSubcategories(this.activeCategory).map(slug => ({
          slug,
          labelKey: this.typeMap[slug] ?? slug,
          icon: taxonomyIcon(slug)
        }))
      : [];

    // A selected sub-category's copy takes precedence over its parent category's.
    this.taxonomyBlock = taxonomyContent(this.activeSubcategory ?? this.activeCategory);
  }

  /** Illustrated icon for the active category/sub-category, shown beside the landing title. */
  get activeCategoryIcon(): string | null {
    const slug = this.activeSubcategory ?? this.activeCategory;
    return slug ? taxonomyIcon(slug) : null;
  }
}
