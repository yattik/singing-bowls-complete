import { Component, Injectable, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslateModule } from '@ngx-translate/core';
import { Router, RouterLink } from '@angular/router';
import { BehaviorSubject, Observable } from 'rxjs';
import { map, tap } from 'rxjs/operators';
import { HttpClient } from '@angular/common/http';
import { AuthService } from '../services/auth.service';
import { ToastService } from '../services/toast.service';
import { environment } from '../../environments/environment';

// Global PayPal declaration
declare global {
  interface Window {
    paypal?: any;
  }
}

export interface CartItem {
  id: string; // This is the cartItemId from backend
  productId?: string; // The actual product ID
  title: string;
  price: number;
  quantity: number;
  image: string;
  weightKg?: number;
  stockQuantity?: number;
}

@Injectable({
  providedIn: 'root'
})
export class CartService {
  private apiUrl = environment.apiUrl;
  private _items: CartItem[] = [];
  private cartItemsSubject = new BehaviorSubject<CartItem[]>([]);
  
  // Observable that components can subscribe to
  public cartItems$ = this.cartItemsSubject.asObservable();
  
  private readonly FREE_SHIPPING_THRESHOLD = 200;
  private readonly SHIPPING_COST = 8.50;
  private previousAuthState = false;
  
  constructor(
    private http: HttpClient,
    private authService: AuthService,
    private toastService: ToastService
  ) {
    // Load cart when service initializes
    this.loadCart();
    
    // Handle cart merge when user logs in
    this.authService.isAuthenticated$.subscribe(isAuth => {
      if (isAuth && !this.previousAuthState) {
        // User just logged in - merge guest cart first, then load
        this.mergeGuestCart().subscribe({
          next: () => this.loadCart(),
          error: () => this.loadCart() // Still load cart even if merge fails
        });
      } else if (isAuth) {
        this.loadCart();
      }
      this.previousAuthState = isAuth;
    });
  }
  
  // Getter for items that returns the current value
  get items(): CartItem[] {
    return this._items;
  }
  
  private getSessionId(): string {
    let sessionId = localStorage.getItem('guestSessionId');
    if (!sessionId) {
      sessionId = `guest_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
      localStorage.setItem('guestSessionId', sessionId);
    }
    return sessionId;
  }
  
  private loadCart(): void {
    if (this.authService.isAuthenticated()) {
      // Load from backend for authenticated users
      this.http.get<{items: any[], subtotal: number, itemCount: number}>(`${this.apiUrl}/cart`, {
        params: { sessionId: this.getSessionId() }
      }).subscribe({
        next: (response) => {
          const items = response.items || [];
          this._items = items.map((item: any) => ({
            id: item.id,
            productId: item.productId,
            title: item.product?.title || item.title || '',
            price: item.price,
            quantity: item.quantity,
            image: item.product?.image || '',
            weightKg: item.product?.weightKg || 0.5, // Default to 0.5kg
            stockQuantity: item.product?.stockQuantity // Load stock quantity
          }));
          this.cartItemsSubject.next(this._items);
        },
        error: (error) => {
          console.error('Error loading cart from backend', error);
          this._items = [];
          this.cartItemsSubject.next(this._items);
        }
      });
    } else {
      // Load from localStorage for guests
      const savedCart = localStorage.getItem('cart');
      if (savedCart) {
        try {
          this._items = JSON.parse(savedCart);
          this.cartItemsSubject.next(this._items);
        } catch (e) {
          console.error('Error loading cart from localStorage', e);
          this._items = [];
          this.cartItemsSubject.next(this._items);
        }
      }
    }
  }
  
  private saveCartLocally(): void {
    localStorage.setItem('cart', JSON.stringify(this._items));
    this.cartItemsSubject.next(this._items);
  }
  
  addToCart(product: any): void {
    if (this.authService.isAuthenticated()) {
      // Optimistically add to local cart
      const existingItem = this._items.find(item => item.productId === product.id);
      if (existingItem) {
        if (product.stockQuantity && existingItem.quantity >= product.stockQuantity) return;
        existingItem.quantity += 1;
      } else {
        this._items.push({
          id: `pending_${Date.now()}`,
          productId: product.id,
          title: product.title || product.name,
          price: product.price,
          quantity: 1,
          image: (product.images && product.images.length > 0) ? product.images[0] : '',
          weightKg: product.weightKg || (product.weight ? product.weight / 1000 : 0.5),
          stockQuantity: product.stockQuantity
        });
      }
      this.cartItemsSubject.next([...this._items]);
      
      // Sync with backend
      this.http.post<{success: boolean, data: {item: any}}>(`${this.apiUrl}/cart`, {
        productId: product.id,
        quantity: 1,
        sessionId: this.getSessionId()
      }).subscribe({
        next: (response) => {
          // Update the item ID with the real one from backend
          const item = this._items.find(i => i.productId === product.id);
          if (item && response?.data?.item?.id) {
            item.id = response.data.item.id;
            this.cartItemsSubject.next([...this._items]);
          } else if (!item && response?.data?.item?.id) {
            // Item was removed locally while the POST was in-flight (user clicked − quickly).
            // Now that we have the real backend ID, fire the DELETE.
            this.http.delete(`${this.apiUrl}/cart/${response.data.item.id}`, {
              params: { sessionId: this.getSessionId() }
            }).subscribe({
              error: () => this.loadCart()
            });
          }
        },
        error: (error) => {
          console.error('Error adding to cart', error);
          this.toastService.error('Failed to add item to cart. Please try again.');
          // Revert optimistic update on error
          this.loadCart();
        }
      });
    } else {
      // Add to localStorage for guests
      const existingItem = this._items.find(item => item.productId === product.id);
      
      if (existingItem) {
        // Don't exceed stock quantity
        if (product.stockQuantity && existingItem.quantity >= product.stockQuantity) return;
        existingItem.quantity += 1;
      } else {
        this._items.push({
          id: `temp_${Date.now()}`,
          productId: product.id,
          title: product.title || product.name,
          price: product.price,
          quantity: 1,
          image: (product.images && product.images.length > 0) ? product.images[0] : '',
          weightKg: product.weightKg || (product.weight ? product.weight / 1000 : 0.5),
          stockQuantity: product.stockQuantity
        });
      }
      
      this.saveCartLocally();
    }
  }
  
  removeItem(productId: string): void {
    if (this.authService.isAuthenticated()) {
      const cartItem = this._items.find(item => item.productId === productId);
      if (cartItem) {
        // Optimistically remove from local cart
        this._items = this._items.filter(item => item.productId !== productId);
        this.cartItemsSubject.next([...this._items]);

        // If the item still has a pending ID, the addToCart POST hasn't returned yet.
        // Skip the DELETE now — the addToCart success handler will fire it once the real ID arrives.
        if (cartItem.id.startsWith('pending_')) {
          return;
        }

        // Sync with backend
        this.http.delete(`${this.apiUrl}/cart/${cartItem.id}`, {
          params: { sessionId: this.getSessionId() }
        }).subscribe({
          error: (error) => {
            console.error('Error removing from cart', error);
            // Reload cart from backend to get true state (avoids false reverts)
            this.loadCart();
          }
        });
      }
    } else {
      // Remove from localStorage
      this._items = this._items.filter(item => item.productId !== productId);
      this.saveCartLocally();
    }
  }
  
  updateQuantity(productId: string, quantity: number): void {
    if (this.authService.isAuthenticated()) {
      const cartItem = this._items.find(item => item.productId === productId);
      if (cartItem) {
        // Store previous quantity for rollback
        const previousQuantity = cartItem.quantity;
        
        // Optimistically update local cart
        if (quantity <= 0) {
          this.removeItem(productId);
          return;
        }
        cartItem.quantity = quantity;
        this.cartItemsSubject.next([...this._items]);
        
        // Sync with backend
        this.http.patch<any>(`${this.apiUrl}/cart/${cartItem.id}`, {
          quantity
        }, {
          params: { sessionId: this.getSessionId() }
        }).subscribe({
          error: (error) => {
            console.error('Error updating cart', error);
            this.toastService.error('Failed to update quantity. Please try again.');
            // Revert optimistic update on error
            cartItem.quantity = previousQuantity;
            this.cartItemsSubject.next([...this._items]);
          }
        });
      }
    } else {
      // Update localStorage
      const item = this._items.find(item => item.productId === productId);
      if (item) {
        if (quantity <= 0) {
          this.removeItem(productId);
        } else {
          item.quantity = quantity;
          this.saveCartLocally();
        }
      }
    }
  }
  
  clearCart(): void {
    if (this.authService.isAuthenticated()) {
      // Clear backend cart
      this.http.delete(`${this.apiUrl}/cart`, {
        params: { sessionId: this.getSessionId() }
      }).subscribe({
        next: () => {
          this._items = [];
          this.cartItemsSubject.next(this._items);
        },
        error: (error) => {
          console.error('Error clearing cart', error);
        }
      });
    } else {
      // Clear localStorage
      this._items = [];
      this.saveCartLocally();
    }
  }
  
  mergeGuestCart(): Observable<any> {
    const guestCart = localStorage.getItem('cart');
    if (!guestCart) {
      return new Observable(observer => {
        observer.next({ success: true });
        observer.complete();
      });
    }
    
    try {
      const guestItems: CartItem[] = JSON.parse(guestCart);
      if (guestItems.length === 0) {
        return new Observable(observer => {
          observer.next({ success: true });
          observer.complete();
        });
      }
      
      // Merge guest cart with user cart
      const sessionId = this.getSessionId();
      return this.http.post<{success: boolean}>(`${this.apiUrl}/cart/merge`, {
        sessionId: sessionId
      }).pipe(
        tap(() => {
          localStorage.removeItem('cart');
          localStorage.removeItem('guestSessionId');
          this.loadCart(); // Reload cart after merge
        })
      );
    } catch (e) {
      console.error('Error parsing guest cart', e);
      return new Observable(observer => {
        observer.next({ success: false });
        observer.complete();
      });
    }
  }
  
  getTotal(): number {
    return this._items.reduce((sum, item) => sum + (item.price * item.quantity), 0);
  }
  
  getItemCount(): number {
    return this._items.reduce((count, item) => count + item.quantity, 0);
  }
  
  getShippingCost(): number {
    const total = this.getTotal();
    if (total >= this.FREE_SHIPPING_THRESHOLD) {
      return 0;
    }
    
    // Calculate total weight in kg
    const totalWeightKg = this._items.reduce((sum, item) => sum + ((item.weightKg || 0.5) * item.quantity), 0);
    
    // Apply Colissimo slabs
    if (totalWeightKg < 1) return 7;
    if (totalWeightKg >= 1 && totalWeightKg < 3) return 12;
    if (totalWeightKg >= 3 && totalWeightKg <= 5) return 15;
    return 25; // more than 5kg
  }
  
  getFinalTotal(): number {
    return this.getTotal() + this.getShippingCost();
  }
  
  getDiscountedTotal(discountPercent: number): number {
    const subtotal = this.getTotal();
    const discount = Math.round(subtotal * (discountPercent / 100) * 100) / 100;
    return subtotal - discount + this.getShippingCost();
  }
  
  getDiscountAmount(discountPercent: number): number {
    const subtotal = this.getTotal();
    return Math.round(subtotal * (discountPercent / 100) * 100) / 100;
  }

  // ── Shared discount state ──────────────────────────
  discountCode = '';
  discountPercent = 0;
  discountApplied = false;

  applyDiscount(code: string, percent: number): void {
    this.discountCode = code;
    this.discountPercent = percent;
    this.discountApplied = true;
  }

  removeDiscount(): void {
    this.discountCode = '';
    this.discountPercent = 0;
    this.discountApplied = false;
  }
  
}

@Component({
  selector: 'app-cart',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslateModule, RouterLink],
  templateUrl: './cart.html',
  styleUrl: './cart.css'
})
export class CartComponent implements OnInit {
  // Discount code (local UI state only)
  discountError = '';
  discountValidating = false;

  constructor(
    public cartService: CartService,
    private authService: AuthService,
    private router: Router,
    private http: HttpClient
  ) {}

  async ngOnInit() {
  }

  incrementQuantity(productId: string): void {
    const item = this.cartService.items.find(item => item.productId === productId);
    if (item) {
      if (item.stockQuantity !== undefined && item.quantity >= item.stockQuantity) {
        return; // Prevent exceeding stock
      }
      this.cartService.updateQuantity(productId, item.quantity + 1);
    }
  }
  
  decrementQuantity(productId: string): void {
    const item = this.cartService.items.find(item => item.productId === productId);
    if (item && item.quantity > 1) {
      this.cartService.updateQuantity(productId, item.quantity - 1);
    }
  }
  
  removeItem(productId: string): void {
    this.cartService.removeItem(productId);
  }
  
  get discountCode(): string { return this.cartService.discountCode; }
  set discountCode(v: string) { this.cartService.discountCode = v; }
  get discountPercent(): number { return this.cartService.discountPercent; }
  get discountApplied(): boolean { return this.cartService.discountApplied; }

  applyDiscountCode(): void {
    if (!this.discountCode.trim()) {
      this.discountError = 'Please enter a discount code';
      return;
    }
    
    if (!this.authService.isAuthenticated()) {
      this.discountError = 'Please sign in to use a discount code';
      return;
    }
    
    this.discountError = '';
    this.discountValidating = true;
    
    this.http.post<{ valid: boolean; discountPercent: number; discountAmount: number; message?: string }>(
      `${environment.apiUrl}/discount-codes/validate`,
      { code: this.discountCode.trim(), subtotal: this.cartService.getTotal() }
    ).subscribe({
      next: (res) => {
        this.discountValidating = false;
        if (res.valid) {
          this.cartService.applyDiscount(this.discountCode.trim(), res.discountPercent);
          this.discountError = '';
        } else {
          this.cartService.removeDiscount();
          this.discountError = res.message || 'Invalid code';
        }
      },
      error: () => {
        this.discountValidating = false;
        this.discountError = 'Failed to validate code. Please try again.';
      }
    });
  }
  
  removeDiscount(): void {
    this.cartService.removeDiscount();
    this.discountError = '';
  }
  
  checkout(): void {
    // Check if user is authenticated
    if (!this.authService.isAuthenticated()) {
      // Store redirect URL
      localStorage.setItem('redirectUrl', '/checkout');
      this.router.navigate(['/signin']);
      return;
    }

    if (this.cartService.items.length === 0) {
      return;
    }

    // Navigate to the checkout page
    this.router.navigate(['/checkout']);
  }
}
