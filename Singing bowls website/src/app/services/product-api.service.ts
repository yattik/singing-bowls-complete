import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, of, catchError, map } from 'rxjs';
import { environment } from '../../environments/environment';

// Backend API response interfaces
export interface BackendProduct {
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

export interface PaginatedResponse<T> {
  data: T[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface ProductFilters {
  page?: number;
  limit?: number;
  category?: string;
  type?: string;
  chakra?: string;
  minPrice?: number;
  maxPrice?: number;
  inStock?: boolean;
  featured?: boolean;
  search?: string;
  sort?: 'price' | 'title' | 'createdAt' | 'weight';
  order?: 'asc' | 'desc';
}

// Frontend product interface (simplified for display)
export interface FrontendProduct {
  id: string;
  title: string;
  type: string;
  chakra: string;
  weight: number;
  price: number;
  bg: string;
  stockQuantity: number;
  featured?: boolean;
  description?: string;
  sku?: string;
  images?: string[];
  audio?: string[];
  videos?: string[];
}

@Injectable({
  providedIn: 'root'
})
export class ProductApiService {
  private readonly apiUrl = environment.apiUrl;
  private readonly http = inject(HttpClient);

  /**
   * Get all products with filtering and pagination
   */
  getProducts(filters?: ProductFilters): Observable<PaginatedResponse<FrontendProduct>> {
    let params = new HttpParams();
    
    if (filters) {
      if (filters.page) params = params.set('page', filters.page.toString());
      if (filters.limit) params = params.set('limit', filters.limit.toString());
      if (filters.category) params = params.set('category', filters.category);
      if (filters.type) params = params.set('type', filters.type);
      if (filters.chakra) params = params.set('chakra', filters.chakra);
      if (filters.minPrice !== undefined) params = params.set('minPrice', filters.minPrice.toString());
      if (filters.maxPrice !== undefined) params = params.set('maxPrice', filters.maxPrice.toString());
      if (filters.inStock !== undefined) params = params.set('inStock', filters.inStock.toString());
      if (filters.featured !== undefined) params = params.set('featured', filters.featured.toString());
      if (filters.search) params = params.set('search', filters.search);
      if (filters.sort) params = params.set('sort', filters.sort);
      if (filters.order) params = params.set('order', filters.order);
    }

    return this.http.get<PaginatedResponse<BackendProduct>>(`${this.apiUrl}/products`, { params }).pipe(
      map(response => ({
        data: response.data.map(p => this.transformProduct(p)),
        pagination: response.pagination
      })),
      catchError(error => {
        console.error('Error fetching products:', error);
        return of({ data: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 0 } });
      })
    );
  }

  /**
   * Get a single product by ID or slug
   */
  getProduct(idOrSlug: string): Observable<FrontendProduct | null> {
    return this.http.get<BackendProduct>(`${this.apiUrl}/products/${idOrSlug}`).pipe(
      map(product => this.transformProduct(product)),
      catchError(error => {
        console.error('Error fetching product:', error);
        return of(null);
      })
    );
  }

  /**
   * Get featured products
   */
  getFeaturedProducts(limit: number = 10): Observable<FrontendProduct[]> {
    return this.http.get<BackendProduct[]>(`${this.apiUrl}/products/featured`, {
      params: { limit: limit.toString() }
    }).pipe(
      map(products => products.map(p => this.transformProduct(p))),
      catchError(error => {
        console.error('Error fetching featured products:', error);
        return of([]);
      })
    );
  }

  /**
   * Search products
   */
  searchProducts(query: string, page: number = 1, limit: number = 20): Observable<PaginatedResponse<FrontendProduct>> {
    const params = new HttpParams()
      .set('q', query)
      .set('page', page.toString())
      .set('limit', limit.toString());

    return this.http.get<PaginatedResponse<BackendProduct>>(`${this.apiUrl}/products/search`, { params }).pipe(
      map(response => ({
        data: response.data.map(p => this.transformProduct(p)),
        pagination: response.pagination
      })),
      catchError(error => {
        console.error('Error searching products:', error);
        return of({ data: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 0 } });
      })
    );
  }

  /**
   * Get multiple products by IDs
   */
  getProductsByIds(productIds: string[]): Observable<FrontendProduct[]> {
    return this.http.post<BackendProduct[]>(`${this.apiUrl}/products/bulk`, { productIds }).pipe(
      map(products => products.map(p => this.transformProduct(p))),
      catchError(error => {
        console.error('Error fetching products by IDs:', error);
        return of([]);
      })
    );
  }

  /**
   * Transform backend product to frontend format
   */
  private transformProduct(product: BackendProduct): FrontendProduct {
    // Generate a background gradient based on type/chakra
    const bg = this.generateBackground(product.type, product.chakra);
    
    return {
      id: product.id,
      title: product.title,
      type: product.type,
      chakra: product.chakra || 'heart',
      weight: product.weight ? product.weight * 1000 : 0, // Convert kg to grams for frontend
      price: product.price,
      bg: product.primaryImage ? `url('${product.primaryImage}')` : bg,
      stockQuantity: product.stockQuantity,
      featured: product.featured,
      description: product.description,
      sku: product.sku,
      images: product.images,
      audio: product.audio,
      videos: product.videos,
    };
  }

  /**
   * Generate background gradient based on product type and chakra
   */
  private generateBackground(type: string, chakra: string | null): string {
    // Chakra-based colors
    const chakraColors: Record<string, string> = {
      root: 'linear-gradient(135deg,#deb887,#a0522d)',
      sacral: 'linear-gradient(135deg,#f5deb3,#cd853f)',
      solar: 'linear-gradient(135deg,#ffe4b5,#daa520)',
      heart: 'linear-gradient(135deg,#ffe4e1,#ff69b4)',
      throat: 'linear-gradient(135deg,#e0ffff,#00ced1)',
      third: 'linear-gradient(135deg,#e6e6fa,#9370db)',
      crown: 'linear-gradient(135deg,#f0f8ff,#4682b4)',
    };

    // Type-based colors (fallback)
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
}
