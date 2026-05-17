# Frontend-Backend Integration Guide
## Connecting Angular Frontend to NestJS Backend

This guide contains all the code changes needed to integrate your Angular frontend with the NestJS backend.

---

## 📋 Overview

**Backend API URL:** `http://localhost:3000/api/v1`
**Frontend URL:** `http://localhost:4200`

The backend is already configured for CORS and ready to accept requests from your Angular app.

---

## 🔧 Step 1: Update Angular Environment Files

### File: `src/environments/environment.ts`

Replace the entire file with:

```typescript
export const environment = {
  production: false,
  apiUrl: 'http://localhost:3000/api/v1',
  stripePublishableKey: 'pk_test_your_key_here', // Add when you configure Stripe
};
```

### File: `src/environments/environment.prod.ts`

Replace the entire file with:

```typescript
export const environment = {
  production: true,
  apiUrl: 'https://your-production-api.com/api/v1', // Update when you deploy
  stripePublishableKey: 'pk_live_your_key_here',
};
```

---

## 🔐 Step 2: Create HTTP Interceptor for JWT Tokens

### File: `src/app/interceptors/auth.interceptor.ts` (CREATE NEW)

```typescript
import { Injectable } from '@angular/core';
import {
  HttpRequest,
  HttpHandler,
  HttpEvent,
  HttpInterceptor,
  HttpErrorResponse
} from '@angular/common/http';
import { Observable, throwError } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { Router } from '@angular/router';

@Injectable()
export class AuthInterceptor implements HttpInterceptor {
  constructor(private router: Router) {}

  intercept(request: HttpRequest<unknown>, next: HttpHandler): Observable<HttpEvent<unknown>> {
    // Get token from localStorage
    const token = localStorage.getItem('accessToken');
    
    // Get language preference
    const language = localStorage.getItem('language') || 'en';

    // Clone request and add headers
    if (token) {
      request = request.clone({
        setHeaders: {
          Authorization: `Bearer ${token}`,
          'Accept-Language': language
        }
      });
    } else {
      request = request.clone({
        setHeaders: {
          'Accept-Language': language
        }
      });
    }

    return next.handle(request).pipe(
      catchError((error: HttpErrorResponse) => {
        if (error.status === 401) {
          // Token expired or invalid
          localStorage.removeItem('accessToken');
          localStorage.removeItem('refreshToken');
          this.router.navigate(['/signin']);
        }
        return throwError(() => error);
      })
    );
  }
}
```

### Update `app.config.ts` or `app.module.ts`

Add the interceptor to providers:

```typescript
import { HTTP_INTERCEPTORS } from '@angular/common/http';
import { AuthInterceptor } from './interceptors/auth.interceptor';

// In providers array, add:
{
  provide: HTTP_INTERCEPTORS,
  useClass: AuthInterceptor,
  multi: true
}
```

---

## 🔄 Step 3: Update AuthService

### File: `src/app/services/auth.service.ts`

Replace the entire file with:

```typescript
import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { BehaviorSubject, Observable, tap } from 'rxjs';
import { Router } from '@angular/router';
import { environment } from '../../environments/environment';

export interface User {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  displayName?: string;
  profilePhoto?: string;
  isAdmin: boolean;
  emailVerified: boolean;
  createdAt: Date;
}

export interface AuthResponse {
  user: User;
  accessToken: string;
  refreshToken: string;
}

@Injectable({
  providedIn: 'root'
})
export class AuthService {
  private apiUrl = environment.apiUrl;
  private currentUserSubject = new BehaviorSubject<User | null>(null);
  public currentUser$ = this.currentUserSubject.asObservable();

  constructor(
    private http: HttpClient,
    private router: Router
  ) {
    // Check if user is already logged in
    this.checkAuthStatus();
  }

  private checkAuthStatus(): void {
    const token = localStorage.getItem('accessToken');
    if (token) {
      this.getCurrentUser().subscribe({
        next: (user) => this.currentUserSubject.next(user),
        error: () => this.logout()
      });
    }
  }

  register(data: {
    email: string;
    password: string;
    confirmPassword: string;
    firstName: string;
    lastName: string;
  }): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${this.apiUrl}/auth/register`, data).pipe(
      tap(response => this.handleAuthSuccess(response))
    );
  }

  login(email: string, password: string): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${this.apiUrl}/auth/login`, { email, password }).pipe(
      tap(response => this.handleAuthSuccess(response))
    );
  }

  googleLogin(idToken: string): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${this.apiUrl}/auth/google`, { idToken }).pipe(
      tap(response => this.handleAuthSuccess(response))
    );
  }

  logout(): void {
    const refreshToken = localStorage.getItem('refreshToken');
    if (refreshToken) {
      this.http.post(`${this.apiUrl}/auth/logout`, { refreshToken }).subscribe();
    }
    
    localStorage.removeItem('accessToken');
    localStorage.removeItem('refreshToken');
    this.currentUserSubject.next(null);
    this.router.navigate(['/signin']);
  }

  forgotPassword(email: string): Observable<any> {
    return this.http.post(`${this.apiUrl}/auth/forgot-password`, { email });
  }

  resetPassword(token: string, password: string, confirmPassword: string): Observable<any> {
    return this.http.post(`${this.apiUrl}/auth/reset-password`, {
      token,
      password,
      confirmPassword
    });
  }

  refreshToken(): Observable<{ accessToken: string; refreshToken: string }> {
    const refreshToken = localStorage.getItem('refreshToken');
    return this.http.post<{ accessToken: string; refreshToken: string }>(
      `${this.apiUrl}/auth/refresh`,
      { refreshToken }
    ).pipe(
      tap(response => {
        localStorage.setItem('accessToken', response.accessToken);
        localStorage.setItem('refreshToken', response.refreshToken);
      })
    );
  }

  getCurrentUser(): Observable<User> {
    return this.http.get<User>(`${this.apiUrl}/users/me`);
  }

  isAuthenticated(): boolean {
    return !!localStorage.getItem('accessToken');
  }

  isAdmin(): boolean {
    return this.currentUserSubject.value?.isAdmin || false;
  }

  private handleAuthSuccess(response: AuthResponse): void {
    localStorage.setItem('accessToken', response.accessToken);
    localStorage.setItem('refreshToken', response.refreshToken);
    this.currentUserSubject.next(response.user);
  }
}
```

---

## 🛍️ Step 4: Update ProductCatalogService

### File: `src/app/products/product-catalog.ts`

Add these methods to your existing service (or replace if using mock data):

```typescript
import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

export interface Product {
  id: string;
  sku: string;
  slug: string;
  category: string;
  type: string;
  chakra?: string;
  title: string;
  description: string;
  shortDescription?: string;
  price: number;
  originalPrice?: number;
  discount: number;
  stockQuantity: number;
  inStock: boolean;
  weight?: number;
  diameter?: number;
  metadata?: any;
  featured: boolean;
  images: string[];
  audio: string[];
  videos: string[];
  primaryImage: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface ProductsResponse {
  data: Product[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

@Injectable({
  providedIn: 'root'
})
export class ProductCatalogService {
  private apiUrl = environment.apiUrl;

  constructor(private http: HttpClient) {}

  getProducts(filters?: {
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
    sort?: string;
    order?: 'asc' | 'desc';
  }): Observable<ProductsResponse> {
    let params = new HttpParams();
    
    if (filters) {
      Object.keys(filters).forEach(key => {
        const value = filters[key as keyof typeof filters];
        if (value !== undefined && value !== null) {
          params = params.set(key, value.toString());
        }
      });
    }

    return this.http.get<ProductsResponse>(`${this.apiUrl}/products`, { params });
  }

  getProductById(id: string): Observable<Product> {
    return this.http.get<Product>(`${this.apiUrl}/products/${id}`);
  }

  getFeaturedProducts(limit: number = 10): Observable<Product[]> {
    return this.http.get<Product[]>(`${this.apiUrl}/products/featured?limit=${limit}`);
  }

  searchProducts(query: string, page: number = 1, limit: number = 20): Observable<ProductsResponse> {
    const params = new HttpParams()
      .set('q', query)
      .set('page', page.toString())
      .set('limit', limit.toString());

    return this.http.get<ProductsResponse>(`${this.apiUrl}/products/search`, { params });
  }

  getProductsByIds(productIds: string[]): Observable<Product[]> {
    return this.http.post<Product[]>(`${this.apiUrl}/products/bulk`, { productIds });
  }
}
```

---

## 🛒 Step 5: Update CartService

### File: `src/app/cart/cart.ts`

Replace with:

```typescript
import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { BehaviorSubject, Observable, tap } from 'rxjs';
import { environment } from '../../environments/environment';
import { v4 as uuidv4 } from 'uuid';

export interface CartItem {
  id: string;
  productId: string;
  quantity: number;
  price: number;
  product: {
    id: string;
    title: string;
    image: string;
    stockQuantity: number;
  };
}

export interface Cart {
  items: CartItem[];
  subtotal: number;
  itemCount: number;
}

@Injectable({
  providedIn: 'root'
})
export class CartService {
  private apiUrl = environment.apiUrl;
  private sessionId: string;
  private cartSubject = new BehaviorSubject<Cart>({ items: [], subtotal: 0, itemCount: 0 });
  public cart$ = this.cartSubject.asObservable();

  constructor(private http: HttpClient) {
    // Get or create session ID for guest users
    this.sessionId = localStorage.getItem('sessionId') || uuidv4();
    localStorage.setItem('sessionId', this.sessionId);
    
    this.loadCart();
  }

  private loadCart(): void {
    this.getCart().subscribe({
      next: (cart) => this.cartSubject.next(cart),
      error: () => this.cartSubject.next({ items: [], subtotal: 0, itemCount: 0 })
    });
  }

  getCart(): Observable<Cart> {
    const params = new HttpParams().set('sessionId', this.sessionId);
    return this.http.get<Cart>(`${this.apiUrl}/cart`, { params });
  }

  addToCart(productId: string, quantity: number = 1): Observable<any> {
    return this.http.post(`${this.apiUrl}/cart`, {
      productId,
      quantity,
      sessionId: this.sessionId
    }).pipe(
      tap(() => this.loadCart())
    );
  }

  updateCartItem(cartItemId: string, quantity: number): Observable<any> {
    const params = new HttpParams().set('sessionId', this.sessionId);
    return this.http.patch(`${this.apiUrl}/cart/${cartItemId}`, { quantity }, { params }).pipe(
      tap(() => this.loadCart())
    );
  }

  removeFromCart(cartItemId: string): Observable<any> {
    const params = new HttpParams().set('sessionId', this.sessionId);
    return this.http.delete(`${this.apiUrl}/cart/${cartItemId}`, { params }).pipe(
      tap(() => this.loadCart())
    );
  }

  clearCart(): Observable<any> {
    const params = new HttpParams().set('sessionId', this.sessionId);
    return this.http.delete(`${this.apiUrl}/cart`, { params }).pipe(
      tap(() => this.loadCart())
    );
  }

  mergeGuestCart(): Observable<any> {
    return this.http.post(`${this.apiUrl}/cart/merge`, { sessionId: this.sessionId }).pipe(
      tap(() => this.loadCart())
    );
  }

  getItemCount(): number {
    return this.cartSubject.value.itemCount;
  }

  getSubtotal(): number {
    return this.cartSubject.value.subtotal;
  }
}
```

**Note:** Install uuid if not already installed:
```bash
npm install uuid
npm install --save-dev @types/uuid
```

---

## 📦 Step 6: Create OrderService

### File: `src/app/services/order.service.ts` (CREATE NEW)

```typescript
import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

export interface OrderItem {
  productId: string;
  quantity: number;
}

export interface ShippingAddress {
  shippingFullName: string;
  shippingEmail: string;
  shippingPhone?: string;
  shippingAddressLine1: string;
  shippingAddressLine2?: string;
  shippingCity: string;
  shippingState?: string;
  shippingPostalCode: string;
  shippingCountry: string;
}

export interface CreateOrderData extends ShippingAddress {
  items: OrderItem[];
  customerNotes?: string;
}

export interface Order {
  id: string;
  orderNumber: string;
  status: string;
  subtotal: number;
  shippingCost: number;
  tax: number;
  discount: number;
  total: number;
  currency: string;
  items: any[];
  shippingFullName: string;
  shippingEmail: string;
  shippingAddressLine1: string;
  shippingCity: string;
  shippingPostalCode: string;
  shippingCountry: string;
  trackingNumber?: string;
  carrier?: string;
  createdAt: Date;
  updatedAt: Date;
}

@Injectable({
  providedIn: 'root'
})
export class OrderService {
  private apiUrl = environment.apiUrl;

  constructor(private http: HttpClient) {}

  createOrder(orderData: CreateOrderData): Observable<Order> {
    return this.http.post<Order>(`${this.apiUrl}/orders`, orderData);
  }

  getOrders(): Observable<Order[]> {
    return this.http.get<Order[]>(`${this.apiUrl}/orders`);
  }

  getOrderById(orderId: string): Observable<Order> {
    return this.http.get<Order>(`${this.apiUrl}/orders/${orderId}`);
  }

  cancelOrder(orderId: string): Observable<Order> {
    return this.http.patch<Order>(`${this.apiUrl}/orders/${orderId}/cancel`, {});
  }
}
```

---

## 💳 Step 7: Create PaymentService

### File: `src/app/services/payment.service.ts` (CREATE NEW)

```typescript
import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { loadStripe, Stripe, StripeElements } from '@stripe/stripe-js';

@Injectable({
  providedIn: 'root'
})
export class PaymentService {
  private apiUrl = environment.apiUrl;
  private stripePromise: Promise<Stripe | null>;

  constructor(private http: HttpClient) {
    this.stripePromise = loadStripe(environment.stripePublishableKey);
  }

  createPaymentIntent(orderId: string): Observable<{ clientSecret: string; paymentIntentId: string }> {
    return this.http.post<{ clientSecret: string; paymentIntentId: string }>(
      `${this.apiUrl}/payments/create-intent`,
      { orderId }
    );
  }

  async getStripe(): Promise<Stripe | null> {
    return this.stripePromise;
  }
}
```

**Install Stripe:**
```bash
npm install @stripe/stripe-js
```

---

## 👤 Step 8: Create UserService

### File: `src/app/services/user.service.ts` (CREATE NEW)

```typescript
import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { User } from './auth.service';

export interface UserAddress {
  id?: string;
  fullName: string;
  addressLine1: string;
  addressLine2?: string;
  city: string;
  state?: string;
  postalCode: string;
  country: string;
  phone?: string;
  isDefault: boolean;
}

@Injectable({
  providedIn: 'root'
})
export class UserService {
  private apiUrl = environment.apiUrl;

  constructor(private http: HttpClient) {}

  getProfile(): Observable<User> {
    return this.http.get<User>(`${this.apiUrl}/users/me`);
  }

  updateProfile(data: Partial<User>): Observable<User> {
    return this.http.patch<User>(`${this.apiUrl}/users/me`, data);
  }

  getAddresses(): Observable<UserAddress[]> {
    return this.http.get<UserAddress[]>(`${this.apiUrl}/users/me/addresses`);
  }

  createAddress(address: UserAddress): Observable<UserAddress> {
    return this.http.post<UserAddress>(`${this.apiUrl}/users/me/addresses`, address);
  }

  updateAddress(addressId: string, address: Partial<UserAddress>): Observable<UserAddress> {
    return this.http.patch<UserAddress>(`${this.apiUrl}/users/me/addresses/${addressId}`, address);
  }

  deleteAddress(addressId: string): Observable<any> {
    return this.http.delete(`${this.apiUrl}/users/me/addresses/${addressId}`);
  }
}
```

---

## 🔒 Step 9: Update Auth Guard

### File: `src/app/guards/auth.guard.ts`

Replace with:

```typescript
import { Injectable } from '@angular/core';
import { Router, UrlTree } from '@angular/router';
import { Observable } from 'rxjs';
import { AuthService } from '../services/auth.service';

@Injectable({
  providedIn: 'root'
})
export class AuthGuard {
  constructor(
    private authService: AuthService,
    private router: Router
  ) {}

  canActivate(): Observable<boolean | UrlTree> | Promise<boolean | UrlTree> | boolean | UrlTree {
    if (this.authService.isAuthenticated()) {
      return true;
    }
    
    return this.router.createUrlTree(['/signin']);
  }
}
```

---

## 🎨 Step 10: Update Sign-In Component

### File: `src/app/signin/signin.component.ts`

Update the login method:

```typescript
onSubmit(): void {
  if (this.signinForm.valid) {
    this.isLoading = true;
    const { email, password } = this.signinForm.value;

    this.authService.login(email, password).subscribe({
      next: (response) => {
        // Merge guest cart if exists
        this.cartService.mergeGuestCart().subscribe();
        
        // Navigate to home or intended route
        const returnUrl = this.route.snapshot.queryParams['returnUrl'] || '/';
        this.router.navigate([returnUrl]);
      },
      error: (error) => {
        this.isLoading = false;
        this.errorMessage = error.error?.message || 'Login failed. Please check your credentials.';
      }
    });
  }
}
```

---

## 📝 Step 11: Example Checkout Flow

### File: `src/app/checkout/checkout.component.ts`

Here's how to implement a complete checkout:

```typescript
import { Component, OnInit } from '@angular/core';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { CartService } from '../cart/cart';
import { OrderService, CreateOrderData } from '../services/order.service';
import { PaymentService } from '../services/payment.service';

@Component({
  selector: 'app-checkout',
  templateUrl: './checkout.component.html'
})
export class CheckoutComponent implements OnInit {
  checkoutForm!: FormGroup;
  cart: any;
  isProcessing = false;

  constructor(
    private fb: FormBuilder,
    private cartService: CartService,
    private orderService: OrderService,
    private paymentService: PaymentService,
    private router: Router
  ) {}

  ngOnInit(): void {
    this.cartService.cart$.subscribe(cart => this.cart = cart);
    
    this.checkoutForm = this.fb.group({
      shippingFullName: ['', Validators.required],
      shippingEmail: ['', [Validators.required, Validators.email]],
      shippingPhone: [''],
      shippingAddressLine1: ['', Validators.required],
      shippingAddressLine2: [''],
      shippingCity: ['', Validators.required],
      shippingState: [''],
      shippingPostalCode: ['', Validators.required],
      shippingCountry: ['', Validators.required],
      customerNotes: ['']
    });
  }

  async onSubmit(): Promise<void> {
    if (this.checkoutForm.valid && this.cart.items.length > 0) {
      this.isProcessing = true;

      // Prepare order data
      const orderData: CreateOrderData = {
        ...this.checkoutForm.value,
        items: this.cart.items.map((item: any) => ({
          productId: item.productId,
          quantity: item.quantity
        }))
      };

      // Create order
      this.orderService.createOrder(orderData).subscribe({
        next: async (order) => {
          // Create payment intent
          this.paymentService.createPaymentIntent(order.id).subscribe({
            next: async (paymentIntent) => {
              // Initialize Stripe
              const stripe = await this.paymentService.getStripe();
              
              if (stripe) {
                // Redirect to Stripe checkout or handle payment
                // You can implement Stripe Elements here
                console.log('Payment intent created:', paymentIntent);
                
                // For now, navigate to order confirmation
                this.router.navigate(['/orders', order.id]);
              }
            },
            error: (error) => {
              this.isProcessing = false;
              console.error('Payment error:', error);
            }
          });
        },
        error: (error) => {
          this.isProcessing = false;
          console.error('Order creation error:', error);
        }
      });
    }
  }
}
```

---

## ✅ Step 12: Testing the Integration

### 1. Start Both Servers

**Terminal 1 - Backend:**
```powershell
cd "D:\WebDev\Singing bowls website backend\singing-bowls-backend"
.\scripts\start-server.ps1
```

**Terminal 2 - Frontend:**
```powershell
cd your-frontend-directory
ng serve
```

### 2. Test the Flow

1. **Register a new user:**
   - Visit http://localhost:4200/signin
   - Create an account
   - Check browser DevTools Network tab to see API calls

2. **Browse products:**
   - Products will load from the backend
   - Check console for any errors

3. **Add to cart:**
   - Add items and verify they persist
   - Cart should work for both guest and logged-in users

4. **Complete checkout:**
   - Fill shipping information
   - Order should be created in backend

### 3. Verify in Browser DevTools

Check Network tab for:
- ✅ API calls to `http://localhost:3000/api/v1`
- ✅ Authorization headers with JWT tokens
- ✅ Successful responses (200, 201 status codes)

---

## 🚨 Common Issues & Solutions

### Issue: CORS Errors
**Solution:** Backend is already configured for CORS. Make sure backend is running on port 3000.

### Issue: 401 Unauthorized
**Solution:** Token might be expired. Try logging in again.

### Issue: Connection Refused
**Solution:** Make sure backend server is running:
```powershell
curl http://localhost:3000/api/v1/products
```

### Issue: Products not loading
**Solution:** You need to add products to the database first. Use the admin API or run SQL inserts.

---

## 📚 Additional Resources

- **Backend API Docs:** http://localhost:3000/api/docs
- **Test with Swagger:** http://localhost:3000/api/docs (try endpoints without frontend)
- **Backend logs:** Check the terminal running the backend

---

## 🎯 Quick Checklist

- [ ] Updated environment files with API URL
- [ ] Created and registered AuthInterceptor
- [ ] Updated AuthService with HTTP calls
- [ ] Updated ProductCatalogService
- [ ] Updated CartService  
- [ ] Created OrderService
- [ ] Created PaymentService
- [ ] Created UserService
- [ ] Updated AuthGuard
- [ ] Tested registration and login
- [ ] Tested product loading
- [ ] Tested cart functionality

---

## 🚀 Next Steps

1. **Add Products:** Use the backend Swagger UI to add products
2. **Configure Stripe:** Add your Stripe keys to test payments
3. **Setup Email:** Configure Brevo SMTP for email notifications
4. **Deploy:** When ready, deploy both frontend and backend to production

---

**Your Angular frontend is now fully integrated with the NestJS backend! 🎉**

All API calls will go to the backend, user authentication works with JWT tokens, and the cart syncs between guest and logged-in users.
