import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, of, catchError } from 'rxjs';
import { environment } from '../../../environments/environment';

export interface AdminProduct {
  id: string;
  sku: string;
  slug: string;
  categorySlug: string;
  typeSlug: string;
  chakra: string | null;
  price: number;
  originalPrice: number | null;
  stockQuantity: number;
  weightKg: number | null;
  diameterCm: number | null;
  metadata: Record<string, any> | null;
  featured: boolean;
  isActive: boolean;
  title: string;
  description: string;
  shortDescription: string;
  translations: { id?: string; language: string; title: string; description: string; shortDescription: string }[];
  media: { id?: string; mediaType: string; url: string; altText: string; displayOrder: number; isPrimary: boolean }[];
  images: string[];
  audio: string[];
  videos: string[];
  primaryImage: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminPaginatedResponse {
  data: AdminProduct[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface DashboardStats {
  orders: { total: number; recent: number };
  revenue: { total: number };
  products: { total: number; lowStock: number };
  users: { total: number; recent: number };
}

export interface AdminOrder {
  id: string;
  orderNumber: string;
  status: string;
  deliveryMethod?: 'delivery' | 'pickup';
  shippingFullName: string;
  shippingEmail: string;
  shippingPhone?: string;
  shippingAddressLine1: string;
  shippingAddressLine2?: string;
  shippingCity: string;
  shippingState?: string;
  shippingPostalCode: string;
  shippingCountry: string;
  billingFullName?: string;
  billingEmail?: string;
  billingPhone?: string;
  billingAddressLine1?: string;
  billingAddressLine2?: string;
  billingCity?: string;
  billingState?: string;
  billingPostalCode?: string;
  billingCountry?: string;
  subtotal: number;
  shippingCost: number;
  tax: number;
  discount: number;
  discountCode?: string;
  storeCreditApplied?: number;
  total: number;
  currency: string;
  trackingNumber?: string;
  carrier?: string;
  shippedAt?: string;
  deliveredAt?: string;
  customerNotes?: string;
  adminNotes?: string;
  createdAt: string;
  updatedAt: string;
  items: AdminOrderItem[];
  user?: { id: string; email: string; firstName: string; lastName: string };
  payment?: { id: string; paymentProvider: string; status: string; amount: number; paymentMethod?: string; stripePaymentIntentId?: string; paypalOrderId?: string };
}

export interface AdminOrderItem {
  id: string;
  productId: string;
  productSku: string;
  productTitle: string;
  quantity: number;
  unitPrice: number;
  subtotal: number;
  product?: { id: string; media?: { url: string; isPrimary: boolean }[] };
}

export interface AdminOrdersResponse {
  data: AdminOrder[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
}

export interface OrderFilters {
  page?: number;
  limit?: number;
  status?: string;
  search?: string;
  dateFrom?: string;
  dateTo?: string;
}

export interface AdminUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  displayName: string | null;
  authProvider: 'email' | 'google';
  emailVerified: boolean;
  isAdmin: boolean;
  acceptedTerms: boolean;
  termsAcceptedAt: string | null;
  acceptsMarketing: boolean;
  marketingConsentAt: string | null;
  storeCreditBalance: number;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface AdminUsersResponse {
  data: AdminUser[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
}

export interface UserFilters {
  page?: number;
  limit?: number;
  search?: string;
}

export interface RestockWaiter {
  email: string;
  userId: string | null;
  requestCount: number;
  lastNotificationSent: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface RestockRequestGroup {
  productId: string;
  sku: string | null;
  title: string;
  stockQuantity: number | null;
  isActive: boolean | null;
  waiters: number;
  totalRequests: number;
  latestRequestAt: string;
  requests: RestockWaiter[];
}

export interface RestockRequestsResponse {
  totalProducts: number;
  totalWaiters: number;
  products: RestockRequestGroup[];
}

export interface CreateProductPayload {
  sku: string;
  slug: string;
  categorySlug: string;
  typeSlug: string;
  chakra?: string;
  price: number;
  originalPrice?: number;
  stockQuantity: number;
  weightKg?: number;
  diameterCm?: number;
  metadata?: Record<string, any>;
  featured?: boolean;
  isActive?: boolean;
  translations: { language: string; title: string; description?: string; shortDescription?: string }[];
  media?: { mediaType: string; url: string; altText?: string; displayOrder?: number; isPrimary?: boolean }[];
}

@Injectable({
  providedIn: 'root'
})
export class AdminService {
  private readonly apiUrl = `${environment.apiUrl}/admin`;
  private readonly http = inject(HttpClient);

  getDashboard(): Observable<DashboardStats> {
    return this.http.get<DashboardStats>(`${this.apiUrl}/dashboard`);
  }

  getProducts(
    page: number = 1,
    limit: number = 20,
    search?: string,
    category?: string,
    type?: string
  ): Observable<AdminPaginatedResponse> {
    let params = new HttpParams()
      .set('page', page.toString())
      .set('limit', limit.toString());

    if (search?.trim()) {
      params = params.set('search', search.trim());
    }

    if (category) {
      params = params.set('category', category);
    }

    if (type) {
      params = params.set('type', type);
    }

    return this.http.get<AdminPaginatedResponse>(`${this.apiUrl}/products`, { params }).pipe(
      catchError(error => {
        console.error('Error fetching admin products:', error);
        return of({ data: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 0 } });
      })
    );
  }

  getProduct(id: string): Observable<AdminProduct> {
    return this.http.get<AdminProduct>(`${this.apiUrl}/products/${id}`);
  }

  createProduct(payload: CreateProductPayload): Observable<AdminProduct> {
    return this.http.post<AdminProduct>(`${this.apiUrl}/products`, payload);
  }

  updateProduct(id: string, payload: Partial<CreateProductPayload>): Observable<AdminProduct> {
    return this.http.patch<AdminProduct>(`${this.apiUrl}/products/${id}`, payload);
  }

  /** Upload a media file (image/audio/video) to storage; returns its public URL. */
  uploadMedia(file: File): Observable<{ url: string; key: string; mediaType: 'image' | 'audio' | 'video' }> {
    const form = new FormData();
    form.append('file', file);
    // Multipart body — Angular sets the correct Content-Type; the interceptor adds auth.
    return this.http.post<{ url: string; key: string; mediaType: 'image' | 'audio' | 'video' }>(
      `${this.apiUrl}/media`,
      form,
    );
  }

  /** Delete a previously uploaded media file from storage (no-op for non-managed URLs). */
  deleteMedia(url: string): Observable<{ success: boolean }> {
    return this.http.delete<{ success: boolean }>(`${this.apiUrl}/media`, { body: { url } });
  }

  deleteProduct(id: string): Observable<{ message: string }> {
    return this.http.delete<{ message: string }>(`${this.apiUrl}/products/${id}`);
  }

  toggleFeatured(id: string): Observable<{ featured: boolean }> {
    return this.http.patch<{ featured: boolean }>(`${this.apiUrl}/products/${id}/toggle-featured`, {});
  }

  toggleActive(id: string): Observable<{ isActive: boolean }> {
    return this.http.patch<{ isActive: boolean }>(`${this.apiUrl}/products/${id}/toggle-active`, {});
  }

  // ─── Orders ──────────────────────────────────────────

  getOrders(filters: OrderFilters = {}): Observable<AdminOrdersResponse> {
    let params = new HttpParams();
    if (filters.page) params = params.set('page', filters.page.toString());
    if (filters.limit) params = params.set('limit', filters.limit.toString());
    if (filters.status) params = params.set('status', filters.status);
    if (filters.search?.trim()) params = params.set('search', filters.search.trim());
    if (filters.dateFrom) params = params.set('dateFrom', filters.dateFrom);
    if (filters.dateTo) params = params.set('dateTo', filters.dateTo);

    return this.http.get<AdminOrdersResponse>(`${this.apiUrl}/orders`, { params }).pipe(
      catchError(error => {
        console.error('Error fetching admin orders:', error);
        return of({ data: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 0 } });
      })
    );
  }

  getOrder(id: string): Observable<AdminOrder> {
    return this.http.get<AdminOrder>(`${this.apiUrl}/orders/${id}`);
  }

  updateOrderStatus(id: string, payload: { status: string; trackingNumber?: string; carrier?: string; adminNotes?: string }): Observable<AdminOrder> {
    return this.http.patch<AdminOrder>(`${this.apiUrl}/orders/${id}/status`, payload);
  }

  // ─── Users ───────────────────────────────────────────

  getUsers(filters: UserFilters = {}): Observable<AdminUsersResponse> {
    let params = new HttpParams();
    if (filters.page) params = params.set('page', filters.page.toString());
    if (filters.limit) params = params.set('limit', filters.limit.toString());
    if (filters.search?.trim()) params = params.set('search', filters.search.trim());

    return this.http.get<AdminUsersResponse>(`${this.apiUrl}/users`, { params }).pipe(
      catchError(error => {
        console.error('Error fetching admin users:', error);
        return of({ data: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 0 } });
      })
    );
  }

  /** All newsletter opt-in email addresses (across every page) for copying. */
  getMarketingEmails(): Observable<{ count: number; emails: string[] }> {
    return this.http.get<{ count: number; emails: string[] }>(`${this.apiUrl}/users/marketing-emails`);
  }

  // ─── Restock requests ("notify me when back in stock") ─────────────────

  /** "Notify me" demand grouped by product. Read-only — the shop never auto-emails. */
  getRestockRequests(): Observable<RestockRequestsResponse> {
    return this.http.get<RestockRequestsResponse>(`${this.apiUrl}/restock-requests`).pipe(
      catchError(error => {
        console.error('Error fetching restock requests:', error);
        return of({ totalProducts: 0, totalWaiters: 0, products: [] });
      })
    );
  }
}
