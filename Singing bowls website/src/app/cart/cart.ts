import { Component, Injectable, ViewChild, ElementRef, OnInit, AfterViewInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslateModule } from '@ngx-translate/core';
import { Router, RouterLink } from '@angular/router';
import { BehaviorSubject, Observable } from 'rxjs';
import { map, tap } from 'rxjs/operators';
import { HttpClient } from '@angular/common/http';
import { loadStripe, Stripe, StripeElements } from '@stripe/stripe-js';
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
        const removedItem = { ...cartItem };
        this._items = this._items.filter(item => item.productId !== productId);
        this.cartItemsSubject.next([...this._items]);
        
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
  
}

@Component({
  selector: 'app-cart',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslateModule, RouterLink],
  templateUrl: './cart.html',
  styleUrl: './cart.css'
})
export class CartComponent implements OnInit {
  isCheckingOut: boolean = false;
  paymentMethod: 'stripe' | 'paypal' = 'stripe';
  showPaymentForm: boolean = false;
  showPayPalButtons: boolean = false;
  paymentError: string | null = null;
  stripe: Stripe | null = null;
  elements: StripeElements | null = null;
  clientSecret: string | null = null;
  private pendingOrderId: string | null = null;
  private paypalScriptLoaded: boolean = false;

  // Discount code state
  discountCode = '';
  discountPercent = 0;
  discountApplied = false;
  discountError = '';
  discountValidating = false;

  @ViewChild('paymentElement') paymentElement!: ElementRef;
  @ViewChild('paypalButtonContainer') paypalButtonContainer!: ElementRef;

  constructor(
    public cartService: CartService,
    private authService: AuthService,
    private router: Router,
    private http: HttpClient
  ) {}

  async ngOnInit() {
    // Only load if configured, which avoids errors if not set
    if (environment.stripePublishableKey) {
      this.stripe = await loadStripe(environment.stripePublishableKey);
    }
    
    // Load PayPal SDK if client ID is configured
    if ((environment as any).paypalClientId) {
      this.loadPayPalScript();
    }
  }
  
  private loadPayPalScript(): void {
    if (this.paypalScriptLoaded || window.paypal) {
      this.paypalScriptLoaded = true;
      return;
    }
    
    const script = document.createElement('script');
    script.src = `https://www.paypal.com/sdk/js?client-id=${(environment as any).paypalClientId}&currency=EUR`;
    script.async = true;
    script.onload = () => {
      this.paypalScriptLoaded = true;
    };
    document.body.appendChild(script);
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
          this.discountPercent = res.discountPercent;
          this.discountApplied = true;
          this.discountError = '';
        } else {
          this.discountApplied = false;
          this.discountPercent = 0;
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
    this.discountApplied = false;
    this.discountPercent = 0;
    this.discountCode = '';
    this.discountError = '';
  }
  
  checkout(): void {
    // Check if user is authenticated
    if (!this.authService.isAuthenticated()) {
      // Store redirect URL
      localStorage.setItem('redirectUrl', '/cart');
      this.router.navigate(['/signin']);
      return;
    }

    // Prevent double-click / multiple submissions
    if (this.isCheckingOut) return;
    
    if (this.cartService.items.length === 0) {
      alert('Your cart is empty!');
      return;
    }
    
    // For now, create a basic order with default shipping address
    // In a full implementation, you would:
    // 1. Navigate to a checkout page to collect shipping address
    // 2. Integrate payment gateway (Stripe)
    // 3. Then create the order
    
    const currentUser = this.authService.getCurrentUser();
    if (!currentUser) {
      alert('Please sign in to continue');
      return;
    }

    this.isCheckingOut = true;
    
    // Create order data from cart items
    const orderData = {
      items: this.cartService.items.map(item => ({
        productId: item.productId!,
        quantity: item.quantity
      })),
      shippingFullName: `${currentUser.firstName} ${currentUser.lastName}`,
      shippingEmail: currentUser.email,
      shippingAddressLine1: 'Default Address', // TODO: Get from user profile
      shippingCity: 'Default City',
      shippingPostalCode: '00000',
      shippingCountry: 'FR',
      customerNotes: 'Order created from cart',
      discountCode: this.discountApplied ? this.discountCode.trim().toUpperCase() : undefined
    };

    // Create order via backend API (backend returns the order entity directly)
    this.http.post<any>(`${environment.apiUrl}/orders`, orderData).subscribe({
      next: async (response) => {
        if (!response || !response.id) {
          this.isCheckingOut = false;
          alert('Failed to create order. Please try again.');
          return;
        }
        const orderId = response.id;
          
          if (this.paymentMethod === 'stripe' && this.stripe) {
            try {
              const piResponse = await this.http.post<any>(`${environment.apiUrl}/payments/create-intent`, { orderId }).toPromise();
              this.clientSecret = piResponse.clientSecret;
              this.showPaymentForm = true;
              this.isCheckingOut = false;
              
              // Give angular time to render the modal div
              setTimeout(() => {
                if (this.clientSecret && this.stripe) {
                  this.elements = this.stripe.elements({ clientSecret: this.clientSecret });
                  const paymentElement = this.elements.create('payment');
                  paymentElement.mount(this.paymentElement.nativeElement);
                }
              }, 100);
            } catch (err) {
              console.error('Error creating payment intent:', err);
              this.isCheckingOut = false;
              alert('Failed to initialize payment. Please try again.');
            }
          } else if (this.paymentMethod === 'paypal') {
            // PayPal checkout
            this.pendingOrderId = orderId;
            this.showPayPalButtons = true;
            this.isCheckingOut = false;
            
            // Wait for modal to render, then mount PayPal buttons
            setTimeout(() => {
              this.renderPayPalButtons();
            }, 100);
          } else {
            // Fallback for other payment methods
            this.isCheckingOut = false;
            alert('Payment method not supported.');
          }
      },
      error: (error) => {
        this.isCheckingOut = false;
        console.error('Error creating order:', error);
        alert(error.error?.message || 'Failed to create order. Please try again.');
      }
    });
  }

  async confirmStripePayment() {
    if (!this.stripe || !this.elements) return;

    this.isCheckingOut = true;
    this.paymentError = null;

    const { error } = await this.stripe.confirmPayment({
      elements: this.elements,
      confirmParams: {
        // Return URL where stripe redirects the user after processing
        return_url: window.location.origin + '/account',
      }
    });

    // This code only runs if there's an immediate error (e.g. validation failure).
    // On success, the browser is redirected to /account before reaching here.
    if (error) {
      this.paymentError = error.message || 'An unexpected error occurred.';
      this.isCheckingOut = false;
    }
  }
  
  private renderPayPalButtons(): void {
    if (!window.paypal || !this.paypalButtonContainer?.nativeElement) {
      console.error('PayPal SDK not loaded or container not found');
      this.paymentError = 'PayPal is not available. Please try again or use a different payment method.';
      return;
    }

    // Clear any existing buttons
    this.paypalButtonContainer.nativeElement.innerHTML = '';

    window.paypal.Buttons({
      // Create PayPal order when button is clicked
      createOrder: async () => {
        try {
          const response = await this.http.post<{ paypalOrderId: string; status: string }>(
            `${environment.apiUrl}/payments/paypal/create-order`,
            { orderId: this.pendingOrderId }
          ).toPromise();
          
          return response!.paypalOrderId;
        } catch (err) {
          console.error('Error creating PayPal order:', err);
          throw err;
        }
      },
      // Capture the order when user approves payment
      onApprove: async (data: { orderID: string }) => {
        try {
          this.isCheckingOut = true;
          const response = await this.http.post<{ status: string; orderId: string; orderNumber: string }>(
            `${environment.apiUrl}/payments/paypal/capture-order`,
            { paypalOrderId: data.orderID }
          ).toPromise();
          
          if (response!.status === 'COMPLETED') {
            this.cartService.clearCart();
            this.showPayPalButtons = false;
            this.isCheckingOut = false;
            alert(`Payment successful! Order #${response!.orderNumber}`);
            this.router.navigate(['/account']);
          } else if (response!.status === 'REFUNDED') {
            this.paymentError = 'This item is no longer available. Your payment has been refunded.';
            this.isCheckingOut = false;
          } else if (response!.status === 'REFUND_FAILED') {
            this.paymentError = 'This item is no longer available. Please contact support so we can complete your refund.';
            this.isCheckingOut = false;
          } else {
            this.paymentError = 'Payment was not completed. Please try again.';
            this.isCheckingOut = false;
          }
        } catch (err) {
          console.error('Error capturing PayPal order:', err);
          this.paymentError = 'Failed to process payment. Please try again.';
          this.isCheckingOut = false;
        }
      },
      onCancel: () => {
        this.paymentError = 'Payment was cancelled.';
      },
      onError: (err: any) => {
        console.error('PayPal error:', err);
        this.paymentError = 'An error occurred with PayPal. Please try again.';
      },
      style: {
        layout: 'vertical',
        color: 'gold',
        shape: 'rect',
        label: 'paypal'
      }
    }).render(this.paypalButtonContainer.nativeElement);
  }
  
  closePaymentModal(): void {
    this.showPaymentForm = false;
    this.showPayPalButtons = false;
    this.paymentError = null;
    this.clientSecret = null;
    this.pendingOrderId = null;
  }
}
