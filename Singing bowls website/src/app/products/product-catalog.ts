import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, of, BehaviorSubject } from 'rxjs';
import { map, catchError, tap } from 'rxjs/operators';
import { environment } from '../../environments/environment';

export const CHAKRA_MAP = {
  root: 'CHAKRAS.ROOT',
  sacral: 'CHAKRAS.SACRAL',
  solar: 'CHAKRAS.SOLAR',
  heart: 'CHAKRAS.HEART',
  throat: 'CHAKRAS.THROAT',
  third: 'CHAKRAS.THIRD',
  crown: 'CHAKRAS.CROWN'
} as const;

export type ChakraKey = keyof typeof CHAKRA_MAP;

export interface Product {
  id: string;
  title: string;
  type: string;
  /** Musical note / chakra. `null` when the product has no associated note (e.g. malas, accessories). */
  chakra: ChakraKey | null;
  weight: number;
  price: number;
  originalPrice?: number;
  bg: string;
  stockQuantity: number;
  featured?: boolean;
  description?: string;
  sku?: string;
  images?: string[];
  audio?: string[];
  videos?: string[];
  /** Raw backend metadata (jsonb). Holds admin-editable extras such as `includes` (see resolveIncludesFromMetadata). */
  metadata?: Record<string, any> | null;
}

export interface ProductMeta {
  descriptionKey: string;
  highlightsKeys: string[];
  gallery: string[];
  audio?: string;
  videos?: string[];
}

export interface ProductPresentation {
  typeLabel: string;
  /** i18n key for the note/chakra label, or '' when the product has no note. */
  chakraLabel: string;
  descriptionKey: string;
  highlightsKeys: string[];
  /**
   * "What's included" lines (plain text, already resolved for the active language).
   * Sourced ONLY from admin-entered `product.metadata.includes`; empty when the admin
   * has set nothing, in which case the section is not rendered (no per-type defaults).
   */
  includesCustom: string[];
  gallery: string[];
  audio?: string[];
  sku?: string;
  videos?: string[];
  media: ProductMediaItem[];
}

export interface ProductMediaItem {
  type: 'image' | 'video';
  src: string;
  poster?: string;
}

export const TYPE_MAP: Record<string, string> = {
  bowls: 'NAV.BOWLS',
  gongs: 'NAV.GONGS',
  wellness: 'NAV.WELLNESS',
  sound_instruments: 'NAV.SOUND_INSTR',
  plain: 'BOWLS.PLAIN',
  engraved: 'BOWLS.ENGRAVED',
  full_moon: 'BOWLS.FULL_MOON',
  antique: 'BOWLS.ANTIQUE',
  accessories: 'BOWLS.ACCESSORIES',
  large_volume: 'BOWLS.LARGE',
  diapasons: 'INSTR.TUNING_FORKS',
  crystal_bowls: 'INSTR.CRYSTAL_BOWLS',
  cymbals_bells: 'INSTR.CYMBALS',
  drums: 'INSTR.DRUMS',
  other: 'INSTR.OTHER',
  solar_gongs: 'GONGS.SOLAR',
  lunar_gongs: 'GONGS.LUNAR',
  gong_accessories: 'GONGS.ACCESSORIES',
  incense: 'WELLNESS.INCENSE',
  statues: 'WELLNESS.STATUES',
  ayurveda: 'WELLNESS.AYURVEDA',
  reflexology: 'WELLNESS.REFLEXOLOGY',
  malas: 'WELLNESS.MALAS',
  bracelets: 'WELLNESS.BRACELETS',
  gifts: 'NAV.GIFT_CARDS'
};

export const CATEGORY_GROUPS: Record<string, string[]> = {
  bowls: ['plain', 'engraved', 'full_moon', 'antique', 'accessories', 'large_volume'],
  gongs: ['solar_gongs', 'lunar_gongs', 'gong_accessories'],
  wellness: ['incense', 'statues', 'ayurveda', 'reflexology', 'malas', 'bracelets'],
  sound_instruments: ['diapasons', 'crystal_bowls', 'cymbals_bells', 'drums', 'other'],
  gifts: ['gifts']
};

export const TYPE_TO_CATEGORY: Record<string, string> = Object.entries(CATEGORY_GROUPS).reduce(
  (acc, [category, types]) => {
    types.forEach(type => {
      acc[type] = category;
    });
    return acc;
  },
  {} as Record<string, string>
);

// Per-type presentation defaults for description + highlights + media.
// NOTE: "What's included" is intentionally NOT defined here — that list is
// admin-managed per product via `product.metadata.includes` (see buildProductPresentation).
export const PRODUCT_META_BY_TYPE: Record<string, ProductMeta> = {
  engraved: {
    descriptionKey: 'PRODUCTS.DESCRIPTIONS.ENGRAVED',
    highlightsKeys: ['PRODUCTS.HIGHLIGHTS.HAND_HAMMERED', 'PRODUCTS.HIGHLIGHTS.PURE_TONE', 'PRODUCTS.HIGHLIGHTS.FAIR_TRADE'],
    gallery: []
  },
  full_moon: {
    descriptionKey: 'PRODUCTS.DESCRIPTIONS.FULL_MOON',
    highlightsKeys: ['PRODUCTS.HIGHLIGHTS.FULL_MOON', 'PRODUCTS.HIGHLIGHTS.HARMONICS', 'PRODUCTS.HIGHLIGHTS.ENERGY_BALANCE'],
    gallery: []
  },
  plain: {
    descriptionKey: 'PRODUCTS.DESCRIPTIONS.PLAIN',
    highlightsKeys: ['PRODUCTS.HIGHLIGHTS.STARTER_FRIENDLY', 'PRODUCTS.HIGHLIGHTS.WARM_TONE', 'PRODUCTS.HIGHLIGHTS.CRAFTED_NEPAL'],
    gallery: []
  },
  antique: {
    descriptionKey: 'PRODUCTS.DESCRIPTIONS.ANTIQUE',
    highlightsKeys: ['PRODUCTS.HIGHLIGHTS.COLLECTOR', 'PRODUCTS.HIGHLIGHTS.AUTHENTIC_PATINA', 'PRODUCTS.HIGHLIGHTS.RARE_FIND'],
    gallery: []
  },
  accessories: {
    descriptionKey: 'PRODUCTS.DESCRIPTIONS.ACCESSORIES',
    highlightsKeys: ['PRODUCTS.HIGHLIGHTS.SIZED_FOR_BOWLS', 'PRODUCTS.HIGHLIGHTS.SOFT_FABRIC', 'PRODUCTS.HIGHLIGHTS.HANDMADE'],
    gallery: []
  },
  large_volume: {
    descriptionKey: 'PRODUCTS.DESCRIPTIONS.LARGE_VOLUME',
    highlightsKeys: ['PRODUCTS.HIGHLIGHTS.GROUNDING', 'PRODUCTS.HIGHLIGHTS.DEEP_RESONANCE', 'PRODUCTS.HIGHLIGHTS.SOUND_BATH'],
    gallery: []
  },
  malas: {
    descriptionKey: 'PRODUCTS.DESCRIPTIONS.MALA',
    highlightsKeys: ['PRODUCTS.HIGHLIGHTS.MEDITATION', 'PRODUCTS.HIGHLIGHTS.NATURAL_BEADS', 'PRODUCTS.HIGHLIGHTS.HAND_STRUNG'],
    gallery: []
  },
  bracelets: {
    descriptionKey: 'PRODUCTS.DESCRIPTIONS.BRACELET',
    highlightsKeys: ['PRODUCTS.HIGHLIGHTS.NATURAL_BEADS', 'PRODUCTS.HIGHLIGHTS.RESIZABLE', 'PRODUCTS.HIGHLIGHTS.FAIR_TRADE'],
    gallery: []
  },
  gong_accessories: {
    descriptionKey: 'PRODUCTS.DESCRIPTIONS.GONG_ACCESSORIES',
    highlightsKeys: ['PRODUCTS.HIGHLIGHTS.STURDY_BUILD', 'PRODUCTS.HIGHLIGHTS.SOFT_CONTACT'],
    gallery: []
  },
  solar_gongs: {
    descriptionKey: 'PRODUCTS.DESCRIPTIONS.SOLAR_GONGS',
    highlightsKeys: ['PRODUCTS.HIGHLIGHTS.SOLAR_ENERGY', 'PRODUCTS.HIGHLIGHTS.LUSH_OVERTONES', 'PRODUCTS.HIGHLIGHTS.SOUND_HEALING'],
    gallery: []
  },
  lunar_gongs: {
    descriptionKey: 'PRODUCTS.DESCRIPTIONS.LUNAR_GONGS',
    highlightsKeys: ['PRODUCTS.HIGHLIGHTS.LUNAR_CYCLE', 'PRODUCTS.HIGHLIGHTS.SILKY_SUSTAIN', 'PRODUCTS.HIGHLIGHTS.SOUND_HEALING'],
    gallery: []
  },
  diapasons: {
    descriptionKey: 'PRODUCTS.DESCRIPTIONS.TUNING_FORK',
    highlightsKeys: ['PRODUCTS.HIGHLIGHTS.MEDICAL_GRADE', 'PRODUCTS.HIGHLIGHTS.PURE_TONE', 'PRODUCTS.HIGHLIGHTS.CHAKRA_MATCHED'],
    gallery: []
  },
  crystal_bowls: {
    descriptionKey: 'PRODUCTS.DESCRIPTIONS.CRYSTAL',
    highlightsKeys: ['PRODUCTS.HIGHLIGHTS.QUARTZ', 'PRODUCTS.HIGHLIGHTS.HARMONICS', 'PRODUCTS.HIGHLIGHTS.CHAKRA_MATCHED'],
    gallery: []
  },
  cymbals_bells: {
    descriptionKey: 'PRODUCTS.DESCRIPTIONS.CYMBALS',
    highlightsKeys: ['PRODUCTS.HIGHLIGHTS.BRONZE', 'PRODUCTS.HIGHLIGHTS.CRISP_ATTACK', 'PRODUCTS.HIGHLIGHTS.PORTABLE'],
    gallery: []
  },
  drums: {
    descriptionKey: 'PRODUCTS.DESCRIPTIONS.DRUMS',
    highlightsKeys: ['PRODUCTS.HIGHLIGHTS.HAND_STRETCHED', 'PRODUCTS.HIGHLIGHTS.TRIBAL_RHYTHM', 'PRODUCTS.HIGHLIGHTS.NATURAL_MATERIALS'],
    gallery: []
  },
  incense: {
    descriptionKey: 'PRODUCTS.DESCRIPTIONS.INCENSE',
    highlightsKeys: ['PRODUCTS.HIGHLIGHTS.SMALL_BATCH', 'PRODUCTS.HIGHLIGHTS.NATURAL_SCENTS', 'PRODUCTS.HIGHLIGHTS.LONG_BURN'],
    gallery: []
  },
  statues: {
    descriptionKey: 'PRODUCTS.DESCRIPTIONS.STATUES',
    highlightsKeys: ['PRODUCTS.HIGHLIGHTS.HAND_FINISHED', 'PRODUCTS.HIGHLIGHTS.BRASS_ALLOY', 'PRODUCTS.HIGHLIGHTS.SHRINE_READY'],
    gallery: []
  },
  ayurveda: {
    descriptionKey: 'PRODUCTS.DESCRIPTIONS.AYURVEDA',
    highlightsKeys: ['PRODUCTS.HIGHLIGHTS.AYURVEDIC_FORMULA', 'PRODUCTS.HIGHLIGHTS.ORGANIC', 'PRODUCTS.HIGHLIGHTS.SMALL_BATCH'],
    gallery: []
  },
  reflexology: {
    descriptionKey: 'PRODUCTS.DESCRIPTIONS.REFLEXOLOGY',
    highlightsKeys: ['PRODUCTS.HIGHLIGHTS.PRESSURE_MAP', 'PRODUCTS.HIGHLIGHTS.NATURAL_MATERIALS'],
    gallery: []
  },
  other: {
    descriptionKey: 'PRODUCTS.DESCRIPTIONS.OTHER',
    highlightsKeys: ['PRODUCTS.HIGHLIGHTS.HANDMADE', 'PRODUCTS.HIGHLIGHTS.SMALL_BATCH'],
    gallery: []
  },
  gifts: {
    descriptionKey: 'PRODUCTS.DESCRIPTIONS.GIFTS',
    highlightsKeys: ['PRODUCTS.HIGHLIGHTS.INSTANT_EMAIL', 'PRODUCTS.HIGHLIGHTS.GIFTING_READY'],
    gallery: []
  }
};

const DEFAULT_META: ProductMeta = {
  descriptionKey: 'PRODUCTS.DESCRIPTIONS.DEFAULT',
  highlightsKeys: ['PRODUCTS.HIGHLIGHTS.CRAFTED_NEPAL'],
  gallery: [],
  videos: []
};

// Backend response interfaces
interface BackendProduct {
  id: string;
  sku: string;
  slug: string;
  category: string;
  type: string;
  chakra: string | null;
  title: string;
  description: string;
  shortDescription: string;
  price: number;
  originalPrice: number | null;
  discount: number;
  stockQuantity: number;
  inStock: boolean;
  weight: number | null;
  diameter: number | null;
  metadata: Record<string, any> | null;
  featured: boolean;
  images: string[];
  audio: string[];
  videos: string[];
  primaryImage: string | null;
  createdAt: string;
  updatedAt: string;
}

interface PaginatedResponse {
  data: BackendProduct[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface FilterRanges {
  price: { min: number; max: number };
  weight: { min: number; max: number };
}

/**
 * Resolve the admin-entered "What's included" list from a product's metadata for
 * the given language. Metadata shape: `metadata.includes = { en: string[], fr: string[] }`.
 * Falls back to the English list when the requested language has no entries.
 * Returns an empty array when nothing usable is stored.
 */
export function resolveIncludesFromMetadata(
  metadata: Record<string, any> | null | undefined,
  lang: string
): string[] {
  const includes = metadata?.['includes'];
  if (!includes || typeof includes !== 'object') {
    return [];
  }
  const forLang = includes[lang];
  const chosen =
    Array.isArray(forLang) && forLang.length
      ? forLang
      : Array.isArray(includes['en'])
        ? includes['en']
        : [];
  return chosen
    .filter((item: unknown) => typeof item === 'string' && item.trim().length > 0)
    .map((item: string) => item.trim());
}

export function buildProductPresentation(product: Product, lang: string = 'en'): ProductPresentation {
  const meta = PRODUCT_META_BY_TYPE[product.type] ?? DEFAULT_META;
  
  // Use product images if available, otherwise fall back to meta gallery
  let gallery = product.images && product.images.length > 0 
    ? product.images 
    : (meta.gallery?.length ? meta.gallery : DEFAULT_META.gallery);
  
  // Use product videos if available, otherwise fall back to meta videos
  let videos = product.videos && product.videos.length > 0
    ? product.videos
    : (meta.videos?.length ? meta.videos : DEFAULT_META.videos ?? []);
  
  // Use product audio if available, otherwise fall back to meta audio
  let audio = product.audio && product.audio.length > 0 
    ? product.audio 
    : (meta.audio ? [meta.audio] : []);

  const media: ProductMediaItem[] = [
    ...gallery.map(src => ({ type: 'image' as const, src })),
    ...videos.map(src => ({ type: 'video' as const, src, poster: gallery[0] }))
  ];

  // "What's included" is admin-managed only: it comes solely from product.metadata.includes.
  // When the admin has set nothing, the list stays empty and the section is hidden — there
  // are no per-type defaults (PRODUCT_META_BY_TYPE.includesKeys is no longer used here).
  const includesCustom = resolveIncludesFromMetadata(product.metadata, lang);

  return {
    typeLabel: TYPE_MAP[product.type] ?? product.type,
    chakraLabel: product.chakra ? (CHAKRA_MAP[product.chakra] ?? product.chakra) : '',
    descriptionKey: product.description || (meta.descriptionKey ?? DEFAULT_META.descriptionKey),
    highlightsKeys: meta.highlightsKeys?.length ? meta.highlightsKeys : DEFAULT_META.highlightsKeys,
    includesCustom,
    gallery,
    audio,
    sku: product.sku || `AUM-${product.id.toUpperCase()}`,
    videos,
    media
  };
}

@Injectable({ providedIn: 'root' })
export class ProductCatalogService {
  private readonly apiUrl = environment.apiUrl;
  private http = inject(HttpClient);
  
  // Cache for products
  private productsCache$ = new BehaviorSubject<Product[]>([]);
  private cacheLoaded = false;

  /**
   * Transform backend product to frontend Product format
   */
  private transformBackendProduct(bp: BackendProduct): Product {
    const bg = this.generateBackground(bp.type, bp.chakra);
    
    return {
      id: bp.id,
      title: bp.title,
      type: bp.type,
      // Keep the note absent when the backend has none — no artificial default.
      chakra: (bp.chakra || null) as ChakraKey | null,
      weight: bp.weight ? bp.weight * 1000 : 0, // Convert kg to grams
      price: bp.price,
      originalPrice: bp.originalPrice ?? undefined,
      bg: bp.primaryImage ? `url('${bp.primaryImage}')` : bg,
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

  /**
   * Generate background gradient based on product type and chakra
   */
  private generateBackground(type: string, chakra: string | null): string {
    const chakraColors: Record<string, string> = {
      root: 'linear-gradient(135deg,#deb887,#a0522d)',
      sacral: 'linear-gradient(135deg,#f5deb3,#cd853f)',
      solar: 'linear-gradient(135deg,#ffe4b5,#daa520)',
      heart: 'linear-gradient(135deg,#ffe4e1,#ff69b4)',
      throat: 'linear-gradient(135deg,#e0ffff,#00ced1)',
      third: 'linear-gradient(135deg,#e6e6fa,#9370db)',
      crown: 'linear-gradient(135deg,#f0f8ff,#4682b4)',
    };

    const typeColors: Record<string, string> = {
      full_moon: 'linear-gradient(135deg,#c4dac8,#6b8f71)',
      engraved: 'linear-gradient(135deg,#e6d3b1,#cbae82)',
      plain: 'linear-gradient(135deg,#f5f5dc,#d2b48c)',
    };

    if (chakra && chakraColors[chakra]) {
      return chakraColors[chakra];
    }
    if (type && typeColors[type]) {
      return typeColors[type];
    }
    return 'linear-gradient(135deg,#e6d3b1,#cbae82)';
  }

  /**
   * Load all products from backend and cache them
   */
  private loadProducts(): Observable<Product[]> {
    return this.http.get<PaginatedResponse>(`${this.apiUrl}/products`, {
      params: { limit: '100' }
    }).pipe(
      map(response => response.data.map(bp => this.transformBackendProduct(bp))),
      tap(products => {
        this.productsCache$.next(products);
        this.cacheLoaded = true;
      }),
      catchError(error => {
        console.error('Error loading products from backend:', error);
        return of([]);
      })
    );
  }

  /**
   * Get all products (loads from backend on first call)
   */
  list(): Product[] {
    // If cache is empty, trigger a load
    if (!this.cacheLoaded) {
      this.loadProducts().subscribe();
    }
    return this.productsCache$.value;
  }

  /**
   * Get all products as Observable
   */
  list$(): Observable<Product[]> {
    if (!this.cacheLoaded) {
      return this.loadProducts();
    }
    return this.productsCache$.asObservable();
  }

  /**
   * Get products with filters from backend
   */
  getProducts(filters?: {
    category?: string;
    type?: string;
    chakra?: string;
    search?: string;
    minPrice?: number;
    maxPrice?: number;
    minWeight?: number;
    maxWeight?: number;
    featured?: boolean;
    hasDiscount?: boolean;
    page?: number;
    limit?: number;
    sort?: string;
    order?: 'asc' | 'desc';
  }): Observable<{ products: Product[]; total: number; totalPages: number }> {
    const params: any = {};
    
    if (filters) {
      if (filters.category) params.category = filters.category;
      if (filters.type) params.type = filters.type;
      if (filters.chakra) params.chakra = filters.chakra;
      if (filters.search) params.search = filters.search;
      if (filters.minPrice !== undefined) params.minPrice = filters.minPrice.toString();
      if (filters.maxPrice !== undefined) params.maxPrice = filters.maxPrice.toString();
      if (filters.minWeight !== undefined) params.minWeight = filters.minWeight.toString();
      if (filters.maxWeight !== undefined) params.maxWeight = filters.maxWeight.toString();
      if (filters.featured !== undefined) params.featured = filters.featured.toString();
      if (filters.hasDiscount !== undefined) params.hasDiscount = filters.hasDiscount.toString();
      if (filters.page) params.page = filters.page.toString();
      if (filters.limit) params.limit = filters.limit.toString();
      if (filters.sort) params.sort = filters.sort;
      if (filters.order) params.order = filters.order;
    }

    return this.http.get<PaginatedResponse>(`${this.apiUrl}/products`, { params }).pipe(
      map(response => ({
        products: response.data.map(bp => this.transformBackendProduct(bp)),
        total: response.pagination.total,
        totalPages: response.pagination.totalPages
      })),
      catchError(error => {
        console.error('Error fetching products:', error);
        return of({ products: [], total: 0, totalPages: 0 });
      })
    );
  }

  /**
   * Get featured products
   */
  listFeatured(): Observable<Product[]> {
    return this.http.get<BackendProduct[]>(`${this.apiUrl}/products/featured`).pipe(
      map(products => products.map(bp => this.transformBackendProduct(bp))),
      catchError(error => {
        console.error('Error fetching featured products:', error);
        return of([]);
      })
    );
  }

  /**
   * Get products by IDs
   */
  listByIds(ids: string[]): Observable<Product[]> {
    if (ids.length === 0) return of([]);
    
    return this.http.post<BackendProduct[]>(`${this.apiUrl}/products/bulk`, { productIds: ids }).pipe(
      map(products => products.map(bp => this.transformBackendProduct(bp))),
      catchError(error => {
        console.error('Error fetching products by IDs:', error);
        return of([]);
      })
    );
  }

  /**
   * Find a product by ID
   */
  findById(id: string): Observable<Product | null> {
    return this.http.get<BackendProduct>(`${this.apiUrl}/products/${id}`).pipe(
      map(bp => this.transformBackendProduct(bp)),
      catchError(error => {
        console.error('Error fetching product:', error);
        return of(null);
      })
    );
  }

  /**
   * Get product meta information by type
   */
  getMeta(type: string): ProductMeta | undefined {
    return PRODUCT_META_BY_TYPE[type];
  }

  /**
   * Get filter ranges (min/max price and weight)
   */
  getFilterRanges(): Observable<FilterRanges> {
    return this.http.get<FilterRanges>(`${this.apiUrl}/products/filter-ranges`).pipe(
      catchError(error => {
        console.error('Error fetching filter ranges:', error);
        return of({ price: { min: 0, max: 10000 }, weight: { min: 0, max: 100 } });
      })
    );
  }

  /**
   * Search products
   */
  search(query: string, page: number = 1, limit: number = 20): Observable<{ products: Product[]; total: number }> {
    return this.http.get<PaginatedResponse>(`${this.apiUrl}/products/search`, {
      params: { q: query, page: page.toString(), limit: limit.toString() }
    }).pipe(
      map(response => ({
        products: response.data.map(bp => this.transformBackendProduct(bp)),
        total: response.pagination.total
      })),
      catchError(error => {
        console.error('Error searching products:', error);
        return of({ products: [], total: 0 });
      })
    );
  }

  /**
   * Refresh the products cache
   */
  refreshCache(): Observable<Product[]> {
    this.cacheLoaded = false;
    return this.loadProducts();
  }
}
