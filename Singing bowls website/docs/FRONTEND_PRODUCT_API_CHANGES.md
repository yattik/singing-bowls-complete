# Full Stack Changes - Product API Integration

This document describes all changes made to both frontend and backend to import product data from an xlsx file and integrate the frontend with the backend product API.

---

# PART 1: BACKEND CHANGES

## Backend Files Created

### `src/seeds/seed-products.ts`

A new database seeding script that imports products from `Bowl list.xlsx`.

**Key functionality:**
- Reads xlsx file from backend root directory
- Maps Note values to Chakra enum
- Maps Gamme values to Type slugs  
- Inserts products with translations (fr, en, de)
- Stores extra xlsx columns in metadata JSONB field

**Note to Chakra mapping:**
```
DO → root
RE → sacral
MI → solar
FA → heart
SOL → throat
LA → third
SI → crown
```

**Gamme to Type mapping:**
```
Full Moon → full_moon
gravé → engraved
naturel → plain
```

## Backend Files Modified

### `package.json`

Added npm script:
```json
"seed:products": "ts-node -r tsconfig-paths/register src/seeds/seed-products.ts"
```

## Backend Database Schema

The seeding script expects these tables:

### products table
| Column | Type | Notes |
|--------|------|-------|
| id | UUID | Auto-generated |
| sku | VARCHAR | From xlsx "S No" |
| slug | VARCHAR | URL-friendly from title |
| categorySlug | VARCHAR | Always "bowls" |
| typeSlug | VARCHAR | full_moon, engraved, or plain |
| chakra | ENUM | root, sacral, solar, heart, throat, third, crown (nullable) |
| price | DECIMAL | From xlsx Price |
| stockQuantity | INTEGER | Default 1 |
| weightKg | DECIMAL | From xlsx Weight (g→kg) |
| diameterCm | DECIMAL | From xlsx Diameter |
| metadata | JSONB | Extra fields: sNo, gamme, typeGrave, note, frequency, etc. |
| featured | BOOLEAN | Default false |
| isActive | BOOLEAN | Default true |

### product_translations table
| Column | Type |
|--------|------|
| productId | UUID (FK) |
| language | VARCHAR ('fr', 'en', 'de') |
| title | VARCHAR |
| description | TEXT |
| shortDescription | TEXT |

## Backend Dependencies

```bash
npm install xlsx
```

---

# PART 2: FRONTEND CHANGES

This section describes the changes made to integrate the frontend with the backend product API, removing hardcoded demo products.

## Files Created

### 1. `src/app/services/product-api.service.ts`

A new service for making HTTP calls to the backend product API.

```typescript
import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

export interface BackendProduct {
  id: string;
  sku: string;
  slug: string;
  categorySlug: string;
  typeSlug: string;
  chakra: string | null;
  price: number;
  stockQuantity: number;
  weightKg: number;
  diameterCm: number;
  metadata: Record<string, any>;
  featured: boolean;
  isActive: boolean;
  translations: {
    language: string;
    title: string;
    description: string;
    shortDescription: string;
  }[];
  media: {
    id: string;
    url: string;
    mediaType: string;
    isPrimary: boolean;
  }[];
}

export interface ProductListResponse {
  products: BackendProduct[];
  total: number;
  page: number;
  limit: number;
}

@Injectable({
  providedIn: 'root'
})
export class ProductApiService {
  private readonly apiUrl = environment.apiUrl;

  constructor(private http: HttpClient) {}

  getProducts(params?: { page?: number; limit?: number; category?: string; type?: string }): Observable<ProductListResponse> {
    const queryParams = new URLSearchParams();
    if (params?.page) queryParams.set('page', params.page.toString());
    if (params?.limit) queryParams.set('limit', params.limit.toString());
    if (params?.category) queryParams.set('category', params.category);
    if (params?.type) queryParams.set('type', params.type);
    
    const url = `${this.apiUrl}/products${queryParams.toString() ? '?' + queryParams.toString() : ''}`;
    return this.http.get<ProductListResponse>(url);
  }

  getProductById(id: string): Observable<BackendProduct> {
    return this.http.get<BackendProduct>(`${this.apiUrl}/products/${id}`);
  }

  getProductBySlug(slug: string): Observable<BackendProduct> {
    return this.http.get<BackendProduct>(`${this.apiUrl}/products/slug/${slug}`);
  }
}
```

## Files Modified

### 2. `src/app/products/product-catalog.ts`

**Completely rewritten** - removed all hardcoded demo products and converted to use backend API.

Key changes:
- Removed the hardcoded `PRODUCTS` array (~63 demo products)
- Added `ProductApiService` injection
- Added Observable-based methods for async data fetching
- Added `transformBackendProduct()` to convert backend response to frontend format

```typescript
import { Injectable } from '@angular/core';
import { BehaviorSubject, Observable, map, tap, of } from 'rxjs';
import { ProductApiService, BackendProduct } from '../services/product-api.service';

// Product interface (unchanged)
export interface Product {
  id: string;
  slug: string;
  titleKey: string;
  descriptionKey: string;
  shortDescriptionKey: string;
  price: number;
  images: string[];
  category: string;
  type: string;
  chakra?: string;
  featured?: boolean;
  weight?: number;
  diameter?: number;
  note?: string;
  frequency?: number;
}

// Constants preserved from original
export const TYPE_MAP: Record<string, string> = { /* ... */ };
export const CHAKRA_MAP: Record<string, string> = { /* ... */ };
export const CATEGORY_GROUPS: Record<string, string[]> = { /* ... */ };
export const PRODUCT_META_BY_TYPE: Record<string, { imageFolder: string; descriptionKey: string }> = { /* ... */ };

@Injectable({ providedIn: 'root' })
export class ProductCatalogService {
  private productsSubject = new BehaviorSubject<Product[]>([]);
  private loaded = false;

  constructor(private productApi: ProductApiService) {}

  // Transform backend product to frontend format
  private transformBackendProduct(bp: BackendProduct): Product {
    const frTranslation = bp.translations?.find(t => t.language === 'fr') || bp.translations?.[0];
    const primaryImage = bp.media?.find(m => m.isPrimary)?.url;
    const images = bp.media?.map(m => m.url) || [];
    
    if (primaryImage && !images.includes(primaryImage)) {
      images.unshift(primaryImage);
    }
    
    // Use placeholder if no images
    if (images.length === 0) {
      images.push('assets/images/placeholder.jpg');
    }

    const meta = PRODUCT_META_BY_TYPE[bp.typeSlug] || PRODUCT_META_BY_TYPE['plain'];
    const DEFAULT_META = { imageFolder: 'plain', descriptionKey: 'products.plain.description' };

    return {
      id: bp.id,
      slug: bp.slug,
      titleKey: frTranslation?.title || bp.sku,
      descriptionKey: frTranslation?.description || (meta.descriptionKey ?? DEFAULT_META.descriptionKey),
      shortDescriptionKey: frTranslation?.shortDescription || '',
      price: bp.price,
      images,
      category: bp.categorySlug,
      type: bp.typeSlug,
      chakra: bp.chakra || undefined,
      featured: bp.featured,
      weight: bp.weightKg ? bp.weightKg * 1000 : undefined, // convert kg to grams
      diameter: bp.diameterCm,
      note: bp.metadata?.note,
      frequency: bp.metadata?.frequency,
    };
  }

  // Observable-based list method
  list$(): Observable<Product[]> {
    if (this.loaded) {
      return this.productsSubject.asObservable();
    }
    
    return this.productApi.getProducts({ limit: 100 }).pipe(
      map(response => response.products.map(p => this.transformBackendProduct(p))),
      tap(products => {
        this.productsSubject.next(products);
        this.loaded = true;
      })
    );
  }

  // Sync method that returns cached products
  list(): Product[] {
    return this.productsSubject.getValue();
  }

  getProducts(): Observable<Product[]> {
    return this.list$();
  }

  // Observable-based findById
  findById(id: string): Observable<Product | undefined> {
    // First check cache
    const cached = this.productsSubject.getValue().find(p => p.id === id || p.slug === id);
    if (cached) {
      return of(cached);
    }
    
    // Fetch from API
    return this.productApi.getProductById(id).pipe(
      map(bp => this.transformBackendProduct(bp))
    );
  }

  findBySlug(slug: string): Product | undefined {
    return this.productsSubject.getValue().find(p => p.slug === slug);
  }

  listByCategory(category: string): Product[] {
    return this.productsSubject.getValue().filter(p => p.category === category);
  }

  listByType(type: string): Product[] {
    return this.productsSubject.getValue().filter(p => p.type === type);
  }

  listFeatured(): Observable<Product[]> {
    return this.list$().pipe(
      map(products => products.filter(p => p.featured).slice(0, 6))
    );
  }
}
```

### 3. `src/app/products/products.ts`

Updated to use async loading pattern.

Key changes:
- Added `loading = true` property
- Added `private subscriptions = new Subscription()`
- Changed constructor to call `loadProducts()` instead of sync `catalog.list()`
- Added `ngOnDestroy` to clean up subscriptions

```typescript
import { Component, OnDestroy } from '@angular/core';
import { Subscription } from 'rxjs';
// ... other imports

@Component({ /* ... */ })
export class ProductsComponent implements OnDestroy {
  products: Product[] = [];
  loading = true;
  private subscriptions = new Subscription();

  constructor(
    private catalog: ProductCatalogService,
    private cart: CartService
  ) {
    this.loadProducts();
  }

  private loadProducts(): void {
    this.loading = true;
    const sub = this.catalog.list$().subscribe({
      next: (products) => {
        this.products = products;
        this.loading = false;
        this.applyFilters();
      },
      error: (err) => {
        console.error('Failed to load products:', err);
        this.loading = false;
      }
    });
    this.subscriptions.add(sub);
  }

  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
  }

  // ... rest of methods unchanged
}
```

### 4. `src/app/products/product-detail/product-detail.ts`

Updated to use Observable-based `findById`.

Key changes:
- Import `switchMap` from rxjs
- Changed route param subscription to use `switchMap` with `catalog.findById(id)`
- Added `loading = true` property

```typescript
import { switchMap } from 'rxjs';
// ... other imports

@Component({ /* ... */ })
export class ProductDetailComponent implements OnInit, OnDestroy {
  product?: Product;
  loading = true;
  // ... other properties

  ngOnInit(): void {
    const sub = this.route.paramMap.pipe(
      switchMap(params => {
        const id = params.get('id') || '';
        this.loading = true;
        return this.catalog.findById(id);
      })
    ).subscribe({
      next: (product) => {
        this.product = product;
        this.loading = false;
        // ... rest of init logic
      },
      error: (err) => {
        console.error('Failed to load product:', err);
        this.loading = false;
      }
    });
    this.subscriptions.add(sub);
  }
}
```

### 5. `src/app/home/home.ts`

Minor update to add subscription cleanup.

```typescript
ngOnDestroy(): void {
  this.subscriptions.unsubscribe();
}
```

## Environment Configuration

### `src/environments/environment.ts`

Ensure `apiUrl` is set:

```typescript
export const environment = {
  production: false,
  apiUrl: 'http://localhost:3000/api/v1',
  // ... other config
};
```

## Required Imports

Make sure these are imported in your modules/components:

```typescript
// In app.config.ts or app.module.ts
import { provideHttpClient } from '@angular/common/http';

// Add to providers:
provideHttpClient()
```

## Data Flow

1. **ProductApiService** makes HTTP calls to backend (`GET /api/v1/products`)
2. **ProductCatalogService** transforms backend response to frontend `Product` interface
3. **Components** subscribe to `list$()` or `findById()` Observables
4. Products are cached in `BehaviorSubject` after first load

## Backend API Expected Response

### GET /api/v1/products

```json
{
  "products": [
    {
      "id": "uuid",
      "sku": "Bol FM123 MI 1730",
      "slug": "bol-chantant-full-moon-note-mi",
      "categorySlug": "bowls",
      "typeSlug": "full_moon",
      "chakra": "solar",
      "price": 240,
      "stockQuantity": 1,
      "weightKg": 1.73,
      "diameterCm": 24,
      "metadata": { "note": "MI", "frequency": 0, ... },
      "featured": false,
      "isActive": true,
      "translations": [
        { "language": "fr", "title": "...", "description": "...", "shortDescription": "..." }
      ],
      "media": [
        { "id": "uuid", "url": "...", "mediaType": "image", "isPrimary": true }
      ]
    }
  ],
  "total": 9,
  "page": 1,
  "limit": 100
}
```

## Troubleshooting

### Common Errors

1. **HttpClient not provided**
   ```
   NullInjectorError: No provider for HttpClient
   ```
   Solution: Add `provideHttpClient()` to your app config/module providers.

2. **CORS errors**
   ```
   Access to XMLHttpRequest blocked by CORS policy
   ```
   Solution: Ensure backend has CORS enabled for `http://localhost:4200`.

3. **Cannot read property of undefined**
   - Check that `translations` and `media` arrays exist in API response
   - The transform function handles null/undefined with optional chaining

4. **Products not loading**
   - Verify backend is running on `http://localhost:3000`
   - Check browser Network tab for API response
   - Verify `environment.apiUrl` is correct

5. **Operator precedence error**
   ```
   '||' and '??' operations cannot be mixed without parentheses
   ```
   Solution: Use parentheses: `value || (fallback ?? default)`

## What Was Removed

- ~63 hardcoded demo products from `product-catalog.ts`
- Synchronous `list()` method now returns cached products (may be empty initially)
- Direct array access replaced with Observable subscriptions

## Migration Notes

- Components must now handle async loading states
- Use `list$()` for initial data fetch, `list()` for cached sync access
- `findById()` now returns `Observable<Product | undefined>` instead of `Product | undefined`
- Add `loading` property to components for UI feedback
- Always unsubscribe in `ngOnDestroy` to prevent memory leaks
