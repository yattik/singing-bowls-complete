import { Component, Injectable, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { Router, RouterLink } from '@angular/router';
import { BehaviorSubject, Observable } from 'rxjs';
import { map, tap } from 'rxjs/operators';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { AuthService } from '../services/auth.service';
import { ToastService } from '../services/toast.service';
import { environment } from '../../environments/environment';
import { calculateShipping, SHIPPING_MAX_WEIGHT_KG } from '../shared/shipping';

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
  private previousAuthState = false;
  
  constructor(
    private http: HttpClient,
    private authService: AuthService,
    private toastService: ToastService,
    private translate: TranslateService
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
    this.refreshCart().subscribe({
      error: (error) => console.error('Error loading cart', error)
    });
  }

  /**
   * Refresh the cart from the backend (or localStorage for guests) and return
   * an Observable that emits the loaded items. Use this when fresh stock data
   * is needed (e.g. before transitioning to checkout / payment).
   */
  refreshCart(): Observable<CartItem[]> {
    return new Observable<CartItem[]>(observer => {
      if (this.authService.isAuthenticated()) {
        this.http.get<{ items: any[], subtotal: number, itemCount: number }>(`${this.apiUrl}/cart`, {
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
              weightKg: item.product?.weightKg || 0.5,
              stockQuantity: item.product?.stockQuantity
            }));
            this.cartItemsSubject.next(this._items);
            observer.next(this._items);
            observer.complete();
          },
          error: (error) => {
            console.error('Error loading cart from backend', error);
            this._items = [];
            this.cartItemsSubject.next(this._items);
            observer.error(error);
          }
        });
      } else {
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
        observer.next(this._items);
        observer.complete();
      }
    });
  }

  /**
   * Returns cart items whose requested quantity exceeds the latest known stock.
   * Items with no stockQuantity field are ignored (backend will validate).
   */
  getOutOfStockItems(): CartItem[] {
    return this._items.filter(item =>
      item.stockQuantity !== undefined &&
      item.stockQuantity !== null &&
      item.quantity > item.stockQuantity
    );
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
      
      // Sync with backend. The API returns the CartItem entity directly
      // (no {success, data} envelope) — read the id straight off the response.
      this.http.post<{ id: string }>(`${this.apiUrl}/cart`, {
        productId: product.id,
        quantity: 1,
        sessionId: this.getSessionId()
      }).subscribe({
        next: (response) => {
          // Update the item ID with the real one from backend
          const item = this._items.find(i => i.productId === product.id);
          if (item && response?.id) {
            item.id = response.id;
            this.cartItemsSubject.next([...this._items]);
          } else if (!item && response?.id) {
            // Item was removed locally while the POST was in-flight (user clicked − quickly).
            // Now that we have the real backend ID, fire the DELETE.
            this.http.delete(`${this.apiUrl}/cart/${response.id}`, {
              params: { sessionId: this.getSessionId() }
            }).subscribe({
              error: () => this.loadCart()
            });
          }
        },
        error: (error) => {
          console.error('Error adding to cart', error);
          this.toastService.error(this.translateOrFallback('CART.ADD_ERROR', 'Failed to add item to cart. Please try again.'));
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

        // The item's real backend id hasn't arrived yet (addToCart POST still
        // in-flight) — skip the network call. loadCart() will reconcile once
        // the pending POST/DELETE settle, same guard as removeItem().
        if (cartItem.id.startsWith('pending_')) {
          return;
        }
        
        // Sync with backend
        this.http.patch<any>(`${this.apiUrl}/cart/${cartItem.id}`, {
          quantity
        }, {
          params: { sessionId: this.getSessionId() }
        }).subscribe({
          error: (error: HttpErrorResponse) => {
            console.error('Error updating cart', error);
            this.toastService.error(this.resolveQuantityErrorMessage(error));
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
  
  /**
   * Clear the cart. Local items + discount state are wiped synchronously
   * (optimistic) so the UI reflects the empty cart immediately. The backend
   * DELETE is fired in the background; failures are logged but do not roll
   * back the local clear (the next loadCart will reconcile).
   *
   * Returns an Observable that completes once the backend DELETE is done,
   * for callers that want to wait (e.g. before navigating after payment).
   * For guests, completes synchronously.
   */
  clearCart(): Observable<void> {
    // Optimistic local clear — UI updates immediately, navigation is safe.
    this._items = [];
    this.cartItemsSubject.next(this._items);
    this.removeDiscount();

    return new Observable<void>(observer => {
      if (this.authService.isAuthenticated()) {
        this.http.delete(`${this.apiUrl}/cart`, {
          params: { sessionId: this.getSessionId() }
        }).subscribe({
          next: () => {
            observer.next();
            observer.complete();
          },
          error: (error) => {
            console.error('Error clearing cart on backend', error);
            // Local cart is already empty; complete successfully so the UI
            // flow doesn't hang on a backend hiccup. The next loadCart will
            // reconcile if needed.
            observer.next();
            observer.complete();
          }
        });
      } else {
        // Guest cart lives in localStorage — wipe it.
        localStorage.removeItem('cart');
        observer.next();
        observer.complete();
      }
    });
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
  
  /** Total order weight in kg (defaults a missing product weight to 0.5 kg, as the backend does). */
  getTotalWeightKg(): number {
    return this._items.reduce((sum, item) => sum + ((item.weightKg || 0.5) * item.quantity), 0);
  }

  /**
   * Estimate shipping, mirroring the backend authority (`orders.service.ts` →
   * `shipping.util.ts`): weight tiers × destination zone. Free shipping (above
   * `FREE_SHIPPING_THRESHOLD`) applies to mainland France ONLY. `countryCode` is
   * optional because the cart page is shown before a delivery address exists — in that
   * case we assume France (most customers) so the teaser matches what they'll usually
   * see. Once a real address is known (checkout), the selected country is passed so
   * international zones price correctly. Returns the full result (cost + zone +
   * requiresQuote + free); the backend recomputes and is authoritative at order time.
   */
  getShippingEstimate(countryCode?: string, isPickup = false) {
    return calculateShipping({
      subtotal: this.getTotal(),
      totalWeightKg: this.getTotalWeightKg(),
      countryCode,
      isPickup,
      freeShippingThreshold: this.FREE_SHIPPING_THRESHOLD,
    });
  }

  /** Shipping cost only (EUR). See `getShippingEstimate` for zone/quote details. */
  getShippingCost(countryCode?: string, isPickup = false): number {
    return this.getShippingEstimate(countryCode, isPickup).cost;
  }

  /**
   * True when the cart exceeds the carrier's max weight (30 kg) and can't be shipped via
   * the standard matrix — the customer must request a custom quote. Independent of
   * destination; pickup is exempt (handled by the caller).
   */
  requiresShippingQuote(): boolean {
    return this.getTotalWeightKg() > SHIPPING_MAX_WEIGHT_KG;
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

  /**
   * Re-validate the currently-applied discount code against the current cart
   * subtotal. If the backend rejects (expired, used, minimum-order changed,
   * etc.) the discount is removed locally and the rejection message is
   * returned. If no discount is applied this is a no-op that resolves to
   * `{ valid: true }`.
   *
   * Use this:
   *   - on entering /checkout (so the user never proceeds with a stale code)
   *   - on cart subtotal changes (so the cart reflects the truth)
   *   - immediately before placing an order (last line of defence)
   */
  revalidateDiscount(): Observable<{ valid: boolean; message?: string }> {
    if (!this.discountApplied || !this.discountCode) {
      return new Observable(observer => {
        observer.next({ valid: true });
        observer.complete();
      });
    }

    if (!this.authService.isAuthenticated()) {
      // Guests can't have a code applied; keep this defensive clear.
      this.removeDiscount();
      return new Observable(observer => {
        observer.next({ valid: false, message: 'Please sign in to use a discount code.' });
        observer.complete();
      });
    }

    const code = this.discountCode;
    return new Observable<{ valid: boolean; message?: string }>(observer => {
      this.http.post<{ valid: boolean; discountPercent: number; message?: string }>(
        `${this.apiUrl}/discount-codes/validate`,
        { code, subtotal: this.getTotal() }
      ).subscribe({
        next: (res) => {
          if (res.valid) {
            // Refresh the percent in case admin updated it.
            this.applyDiscount(code, res.discountPercent);
            observer.next({ valid: true });
          } else {
            this.removeDiscount();
            observer.next({ valid: false, message: res.message || 'Discount code is no longer valid' });
          }
          observer.complete();
        },
        error: () => {
          // Network error — leave the code in place; the order endpoint will
          // do a final authoritative check.
          observer.next({ valid: true });
          observer.complete();
        }
      });
    });
  }

  /**
   * Turn a failed quantity-update PATCH into a user-facing message. The backend
   * throws a plain 400 with message 'Insufficient stock' when the requested
   * quantity exceeds what's in stock — surface that as a friendly, translated
   * "that's all we have" notice instead of a generic technical error.
   */
  private resolveQuantityErrorMessage(error: HttpErrorResponse): string {
    const backendMessage = error?.error?.message;
    if (error.status === 400 && typeof backendMessage === 'string' && backendMessage.includes('Insufficient stock')) {
      return this.translateOrFallback('CART.INSUFFICIENT_STOCK', "That's all we have in stock.");
    }
    return this.translateOrFallback('CART.UPDATE_ERROR', 'Failed to update quantity. Please try again.');
  }

  /** ngx-translate returns the key itself when it's missing — fall back to an English default in that case. */
  private translateOrFallback(key: string, fallback: string): string {
    const translated = this.translate.instant(key);
    return translated && translated !== key ? translated : fallback;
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

  // Stock-validation UI state
  isValidatingStock = false;
  stockError: string | null = null;

  constructor(
    public cartService: CartService,
    private authService: AuthService,
    private router: Router,
    private http: HttpClient,
    private toastService: ToastService
  ) {}

  async ngOnInit() {
    // Re-fetch the cart on entry so stockQuantity is current.
    this.cartService.refreshCart().subscribe();
  }

  incrementQuantity(productId: string): void {
    const item = this.cartService.items.find(item => item.productId === productId);
    if (item) {
      if (item.stockQuantity !== undefined && item.quantity >= item.stockQuantity) {
        return; // Prevent exceeding stock
      }
      this.cartService.updateQuantity(productId, item.quantity + 1);
      this.maybeRevalidateDiscount();
    }
  }

  decrementQuantity(productId: string): void {
    const item = this.cartService.items.find(item => item.productId === productId);
    if (item && item.quantity > 1) {
      this.cartService.updateQuantity(productId, item.quantity - 1);
      this.maybeRevalidateDiscount();
    }
  }

  removeItem(productId: string): void {
    this.cartService.removeItem(productId);
    this.maybeRevalidateDiscount();
  }

  /**
   * If a discount code is currently applied, re-validate it against the new
   * subtotal. Removes the code locally if it no longer qualifies (e.g. cart
   * dropped below a minimum-order threshold). Quietly no-ops when nothing
   * is applied.
   */
  private maybeRevalidateDiscount(): void {
    if (!this.cartService.discountApplied) return;
    // Slight debounce — backend HTTP is in-flight for the quantity update,
    // and the local subtotal reflects the new value already.
    this.cartService.revalidateDiscount().subscribe(result => {
      if (!result.valid) {
        this.discountError = result.message || 'Discount code no longer applies to this cart';
      }
    });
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

    if (this.isValidatingStock) return;

    // Refresh stock from the backend before letting the user proceed.
    // Prevents going to checkout/payment with items that are now out of stock.
    this.isValidatingStock = true;
    this.stockError = null;

    this.cartService.refreshCart().subscribe({
      next: () => {
        if (this.cartService.items.length === 0) {
          this.isValidatingStock = false;
          this.stockError = null;
          return;
        }

        const outOfStock = this.cartService.getOutOfStockItems();
        if (outOfStock.length > 0) {
          this.isValidatingStock = false;
          const names = outOfStock.map(i => i.title).join(', ');
          this.stockError = `Some items are no longer available in the requested quantity: ${names}. Please update your cart.`;
          this.toastService.error(this.stockError);
          return;
        }

        // Re-validate any applied discount before letting the user proceed.
        this.cartService.revalidateDiscount().subscribe({
          next: (result) => {
            this.isValidatingStock = false;
            if (!result.valid) {
              this.discountError = result.message || 'Your discount code is no longer valid and was removed.';
              this.toastService.warning(this.discountError);
              // Don't block — the cart is still checkoutable at full price.
              // Let the user see the cleared coupon state, then click again.
              return;
            }
            this.router.navigate(['/checkout']);
          },
          error: () => {
            // Network error on revalidate — proceed; checkout will re-check.
            this.isValidatingStock = false;
            this.router.navigate(['/checkout']);
          }
        });
      },
      error: () => {
        this.isValidatingStock = false;
        this.stockError = 'Could not verify stock. Please try again.';
        this.toastService.error(this.stockError);
      }
    });
  }
}
