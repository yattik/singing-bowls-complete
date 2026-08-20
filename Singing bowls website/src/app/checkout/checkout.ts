import { Component, OnInit, ViewChild, ElementRef, AfterViewInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { Router, RouterLink } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { Subscription } from 'rxjs';
import { loadStripe, Stripe, StripeElements } from '@stripe/stripe-js';
import { CartService, CartItem } from '../cart/cart';
import { AuthService } from '../services/auth.service';
import { UserService, UserAddress } from '../services/user.service';
import { StoreCreditService } from '../services/store-credit.service';
import { OrderService } from '../services/order.service';
import { ToastService } from '../services/toast.service';
import { environment } from '../../environments/environment';

declare global {
  interface Window {
    paypal?: any;
  }
}

interface AddressForm {
  fullName: string;
  email: string;
  phone: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
}

interface AddressErrors {
  fullName?: string;
  email?: string;
  phone?: string;
  addressLine1?: string;
  city?: string;
  postalCode?: string;
  country?: string;
}

const EU_COUNTRIES = [
  { code: 'FR', name: 'France' },
  { code: 'DE', name: 'Germany' },
  { code: 'ES', name: 'Spain' },
  { code: 'IT', name: 'Italy' },
  { code: 'BE', name: 'Belgium' },
  { code: 'NL', name: 'Netherlands' },
  { code: 'PT', name: 'Portugal' },
  { code: 'AT', name: 'Austria' },
  { code: 'CH', name: 'Switzerland' },
  { code: 'LU', name: 'Luxembourg' },
  { code: 'IE', name: 'Ireland' },
  { code: 'GB', name: 'United Kingdom' },
  { code: 'DK', name: 'Denmark' },
  { code: 'SE', name: 'Sweden' },
  { code: 'FI', name: 'Finland' },
  { code: 'NO', name: 'Norway' },
  { code: 'PL', name: 'Poland' },
  { code: 'CZ', name: 'Czech Republic' },
  { code: 'GR', name: 'Greece' },
  { code: 'RO', name: 'Romania' },
  { code: 'HU', name: 'Hungary' },
  { code: 'HR', name: 'Croatia' },
  { code: 'BG', name: 'Bulgaria' },
  { code: 'SK', name: 'Slovakia' },
  { code: 'SI', name: 'Slovenia' },
  { code: 'LT', name: 'Lithuania' },
  { code: 'LV', name: 'Latvia' },
  { code: 'EE', name: 'Estonia' },
  { code: 'MT', name: 'Malta' },
  { code: 'CY', name: 'Cyprus' },
  { code: 'US', name: 'United States' },
  { code: 'CA', name: 'Canada' },
];

// In-store pickup location — collection by appointment (RDV) only. Shown on the
// checkout when the customer chooses pickup. The backend is authoritative for
// the persisted order snapshot and forces the postage charge to 0.
const STORE_PICKUP_ADDRESS = {
  name: 'AumVibrations',
  addressLine1: '800 Avenue de la Libération',
  postalCode: '62780',
  city: 'Cucq',
  country: 'France',
};

@Component({
  selector: 'app-checkout',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslateModule, RouterLink],
  templateUrl: './checkout.html',
  styleUrl: './checkout.css'
})
export class CheckoutComponent implements OnInit, OnDestroy {
  // Steps
  currentStep = 1; // 1=Shipping, 2=Billing/Review, 3=Payment
  readonly totalSteps = 3;

  // Countries list
  countries = EU_COUNTRIES;

  // Saved addresses
  savedAddresses: UserAddress[] = [];
  selectedSavedAddressId: string | null = null;

  // Fulfilment method: 'delivery' (ship to the address, weight-based postage)
  // or 'pickup' (collect in store at Cucq, by appointment — no postage charge).
  deliveryMethod: 'delivery' | 'pickup' = 'delivery';
  readonly storePickup = STORE_PICKUP_ADDRESS;

  // Shipping address
  shipping: AddressForm = {
    fullName: '', email: '', phone: '',
    addressLine1: '', addressLine2: '',
    city: '', state: '', postalCode: '', country: 'FR'
  };
  shippingErrors: AddressErrors = {};
  shippingTouched = new Set<string>();

  // Billing address
  sameAsShipping = true;
  billing: AddressForm = {
    fullName: '', email: '', phone: '',
    addressLine1: '', addressLine2: '',
    city: '', state: '', postalCode: '', country: 'FR'
  };
  billingErrors: AddressErrors = {};
  billingTouched = new Set<string>();

  // Discount / coupon – delegated to CartService so state persists across pages
  get discountCode(): string { return this.cartService.discountCode; }
  set discountCode(v: string) { this.cartService.discountCode = v; }
  get discountPercent(): number { return this.cartService.discountPercent; }
  get discountApplied(): boolean { return this.cartService.discountApplied; }
  discountError = '';
  discountValidating = false;

  // Store credit
  storeCreditBalance = 0;
  useStoreCredit = false;

  // Payment
  paymentMethod: 'stripe' | 'paypal' = 'stripe';
  showPaymentForm = false;
  showPayPalButtons = false;
  paymentError: string | null = null;
  stripe: Stripe | null = null;
  elements: StripeElements | null = null;
  clientSecret: string | null = null;
  private pendingOrderId: string | null = null;
  private paypalScriptLoaded = false;

  // General
  isProcessing = false;
  orderCreated = false;

  @ViewChild('paymentElement') paymentElement!: ElementRef;
  @ViewChild('paypalButtonContainer') paypalButtonContainer!: ElementRef;

  private cartSub!: Subscription;

  constructor(
    public cartService: CartService,
    private authService: AuthService,
    private userService: UserService,
    private storeCreditService: StoreCreditService,
    private orderService: OrderService,
    private router: Router,
    private http: HttpClient,
    private toastService: ToastService,
    private translate: TranslateService
  ) {}

  async ngOnInit() {
    // Redirect if cart empty or not authenticated
    if (this.cartService.items.length === 0) {
      this.router.navigate(['/cart']);
      return;
    }
    if (!this.authService.isAuthenticated()) {
      localStorage.setItem('redirectUrl', '/checkout');
      this.router.navigate(['/signin']);
      return;
    }

    // Re-fetch the cart from the backend so stockQuantity is current.
    // If anything is now out of stock, bounce back to /cart with a clear message
    // — we never want to take a payment for an item we can't fulfil.
    try {
      await this.cartService.refreshCart().toPromise();
    } catch {
      // If the refresh itself fails, fall through and let the existing
      // server-side validation catch any stock issues at order-create time.
    }

    if (this.cartService.items.length === 0) {
      this.router.navigate(['/cart']);
      return;
    }

    const outOfStock = this.cartService.getOutOfStockItems();
    if (outOfStock.length > 0) {
      const names = outOfStock.map(i => i.title).join(', ');
      this.toastService.error(
        `Some items are no longer available: ${names}. Please update your cart.`
      );
      this.router.navigate(['/cart']);
      return;
    }

    // Re-validate any applied discount code (it could have expired, hit
    // its global limit, or been used in a parallel session). If it's now
    // invalid, strip it and show a notice — the user pays the right price
    // and isn't surprised at the order-create step.
    if (this.cartService.discountApplied) {
      this.cartService.revalidateDiscount().subscribe(result => {
        if (!result.valid) {
          this.discountError = result.message || 'Your discount code is no longer valid and was removed.';
          this.toastService.warning(this.discountError);
        }
      });
    }

    // Pre-fill from user profile
    const user = this.authService.getCurrentUser();
    if (user) {
      this.shipping.fullName = `${user.firstName} ${user.lastName}`.trim();
      this.shipping.email = user.email;
    }

    // Load saved addresses for autofill
    this.userService.getAddresses().subscribe({
      next: (addresses) => {
        this.savedAddresses = addresses;
        // Auto-select default address if present
        const defaultAddr = addresses.find(a => a.isDefault) || addresses[0];
        if (defaultAddr) {
          this.selectedSavedAddressId = defaultAddr.id || null;
          this.applySavedAddress(defaultAddr);
        }
      },
      error: () => { /* silently ignore */ }
    });

    // Load the customer's store-credit balance so they can choose to apply it.
    this.storeCreditService.getMine().subscribe({
      next: (summary) => { this.storeCreditBalance = summary.balance || 0; },
      error: () => { this.storeCreditBalance = 0; }
    });

    // Load Stripe
    if (environment.stripePublishableKey) {
      this.stripe = await loadStripe(environment.stripePublishableKey);
    }
    // Load PayPal
    if ((environment as any).paypalClientId) {
      this.loadPayPalScript();
    }

    // Watch cart changes
    this.cartSub = this.cartService.cartItems$.subscribe(() => {
      if (this.cartService.items.length === 0 && !this.orderCreated) {
        this.router.navigate(['/cart']);
      }
    });
  }

  ngOnDestroy() {
    this.cartSub?.unsubscribe();
  }

  // ── Saved Address Autofill ─────────────────────────

  applySavedAddress(addr: UserAddress): void {
    this.selectedSavedAddressId = addr.id || null;
    this.shipping.fullName = addr.fullName;
    this.shipping.addressLine1 = addr.addressLine1;
    this.shipping.addressLine2 = addr.addressLine2 || '';
    this.shipping.city = addr.city;
    this.shipping.state = addr.state || '';
    this.shipping.postalCode = addr.postalCode;
    this.shipping.country = addr.country;
    this.shipping.phone = addr.phone || '';
    // Clear validation errors after autofill
    this.shippingErrors = {};
    this.shippingTouched.clear();
  }

  // ── Navigation ─────────────────────────────────────

  goToStep(step: number) {
    if (step < this.currentStep) {
      // Going back to edit — abandon any order created for this checkout so a
      // fresh one reflecting the changes is created on the next "Place Order".
      if (this.pendingOrderId) this.discardPendingOrder();
      this.currentStep = step;
      return;
    }
    // Can only go forward if current step is valid
    if (step === 2 && !this.validateShipping()) return;
    if (step === 3) {
      if (!this.validateShipping()) return;
      if (!this.sameAsShipping && !this.validateBilling()) return;
    }
    this.currentStep = step;
  }

  nextStep() {
    this.goToStep(this.currentStep + 1);
  }

  prevStep() {
    if (this.currentStep > 1) {
      if (this.pendingOrderId) this.discardPendingOrder();
      this.currentStep--;
    }
  }

  // ── Validation ─────────────────────────────────────

  private validateAddress(addr: AddressForm, errors: AddressErrors, touchAll = true): boolean {
    if (touchAll) {
      // Mark all fields as touched
      ['fullName', 'email', 'addressLine1', 'city', 'postalCode', 'country'].forEach(f =>
        this.currentStep === 1 ? this.shippingTouched.add(f) : this.billingTouched.add(f)
      );
    }
    let valid = true;
    // Clear
    Object.keys(errors).forEach(k => delete (errors as any)[k]);

    if (!addr.fullName.trim()) {
      errors.fullName = 'Full name is required';
      valid = false;
    } else if (addr.fullName.trim().length < 2) {
      errors.fullName = 'Name must be at least 2 characters';
      valid = false;
    }

    if (!addr.email.trim()) {
      errors.email = 'Email is required';
      valid = false;
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(addr.email.trim())) {
      errors.email = 'Please enter a valid email address';
      valid = false;
    }

    if (addr.phone && !/^[+\d\s\-()]{6,20}$/.test(addr.phone.trim())) {
      errors.phone = 'Please enter a valid phone number';
      valid = false;
    }

    if (!addr.addressLine1.trim()) {
      errors.addressLine1 = 'Address is required';
      valid = false;
    } else if (addr.addressLine1.trim().length < 5) {
      errors.addressLine1 = 'Please enter a complete address';
      valid = false;
    }

    if (!addr.city.trim()) {
      errors.city = 'City is required';
      valid = false;
    }

    if (!addr.postalCode.trim()) {
      errors.postalCode = 'Postal code is required';
      valid = false;
    } else if (!/^[\w\s\-]{3,10}$/.test(addr.postalCode.trim())) {
      errors.postalCode = 'Please enter a valid postal code';
      valid = false;
    }

    if (!addr.country) {
      errors.country = 'Country is required';
      valid = false;
    }

    return valid;
  }

  validateShipping(): boolean {
    // Pickup needs only contact details — there's no delivery address.
    if (this.isPickup) {
      return this.validatePickupContact(true);
    }
    return this.validateAddress(this.shipping, this.shippingErrors);
  }

  validateBilling(): boolean {
    return this.validateAddress(this.billing, this.billingErrors);
  }

  /**
   * Validate the contact fields needed for an in-store pickup (name + email,
   * optional phone). Mirrors validateAddress's touch behaviour but skips all
   * address fields, which are hidden in pickup mode.
   */
  private validatePickupContact(touchAll = true): boolean {
    const addr = this.shipping;
    const errors = this.shippingErrors;
    if (touchAll) {
      ['fullName', 'email'].forEach(f => this.shippingTouched.add(f));
    }
    Object.keys(errors).forEach(k => delete (errors as any)[k]);

    let valid = true;
    if (!addr.fullName.trim()) {
      errors.fullName = 'Full name is required';
      valid = false;
    } else if (addr.fullName.trim().length < 2) {
      errors.fullName = 'Name must be at least 2 characters';
      valid = false;
    }
    if (!addr.email.trim()) {
      errors.email = 'Email is required';
      valid = false;
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(addr.email.trim())) {
      errors.email = 'Please enter a valid email address';
      valid = false;
    }
    if (addr.phone && !/^[+\d\s\-()]{6,20}$/.test(addr.phone.trim())) {
      errors.phone = 'Please enter a valid phone number';
      valid = false;
    }
    return valid;
  }

  onShippingFieldBlur(field: string) {
    this.shippingTouched.add(field);
    if (this.isPickup) {
      this.validatePickupContact(false);
      return;
    }
    this.validateAddress(this.shipping, this.shippingErrors, false);
  }

  onBillingFieldBlur(field: string) {
    this.billingTouched.add(field);
    this.validateAddress(this.billing, this.billingErrors, false);
  }

  // ── Discount Code ──────────────────────────────────

  applyDiscountCode(): void {
    if (!this.discountCode.trim()) {
      this.discountError = 'Please enter a discount code';
      return;
    }
    // Cannot combine discount codes with store credit.
    if (this.useStoreCredit) {
      this.discountError = 'Discount codes cannot be used together with store credit';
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

  // ── Delivery method / shipping ─────────────────────

  get isPickup(): boolean {
    return this.deliveryMethod === 'pickup';
  }

  /**
   * Effective postage: always 0 for in-store pickup, else the weight/zone estimate for
   * the currently selected shipping country (free shipping only applies to mainland
   * France — see `CartService.getShippingEstimate` / `shared/shipping.ts`).
   */
  get shippingCost(): number {
    return this.cartService.getShippingCost(this.shipping.country, this.isPickup);
  }

  /** True when the delivery destination qualifies for the free-shipping threshold (mainland France). */
  get isFranceShipping(): boolean {
    return !this.isPickup && this.shipping.country === 'FR';
  }

  /**
   * True when the cart is too heavy for the standard carrier matrix (> 30 kg) and the
   * customer must request a custom quote. Only blocks home delivery — pickup is exempt
   * (collected in person). Mirrors the backend guard in `orders.service.ts`.
   */
  get requiresShippingQuote(): boolean {
    return !this.isPickup && this.cartService.requiresShippingQuote();
  }

  /** Switch fulfilment method and clear now-irrelevant address validation. */
  setDeliveryMethod(method: 'delivery' | 'pickup'): void {
    if (this.deliveryMethod === method) return;
    this.deliveryMethod = method;
    // Address requirements differ between the two modes — clear stale errors so
    // the user isn't blocked by validation for fields that are now hidden.
    this.shippingErrors = {};
    this.shippingTouched.clear();
    // Abandon any pending order so shipping is recomputed for the new method.
    if (this.pendingOrderId) this.discardPendingOrder();
  }

  /** Order total before store credit (after discount + shipping/pickup). */
  get totalBeforeCredit(): number {
    const subtotal = this.cartService.getTotal();
    const discount = this.discountApplied
      ? this.cartService.getDiscountAmount(this.discountPercent)
      : 0;
    const total = subtotal - discount + this.shippingCost;
    return Math.round(total * 100) / 100;
  }

  // ── Store Credit ───────────────────────────────────

  /** How much store credit will actually be applied (clamped to total + balance). */
  get appliedStoreCredit(): number {
    if (!this.useStoreCredit || this.storeCreditBalance <= 0) return 0;
    const applied = Math.min(this.storeCreditBalance, this.totalBeforeCredit);
    return Math.round(applied * 100) / 100;
  }

  /** Remaining amount the customer pays by card/PayPal after store credit. */
  get amountDueAfterCredit(): number {
    const due = this.totalBeforeCredit - this.appliedStoreCredit;
    return Math.round(due * 100) / 100;
  }

  /** True when store credit covers the entire order (nothing left to pay). */
  get isFullyCoveredByCredit(): boolean {
    return this.useStoreCredit && this.appliedStoreCredit > 0 && this.amountDueAfterCredit <= 0;
  }

  toggleStoreCredit(): void {
    this.useStoreCredit = !this.useStoreCredit;
    // Store credit and discount codes are mutually exclusive.
    if (this.useStoreCredit && this.discountApplied) {
      this.removeDiscount();
    }
  }

  // ── Place Order & Payment ──────────────────────────

  placeOrder(): void {
    // Final validation
    if (!this.validateShipping()) { this.currentStep = 1; return; }
    if (!this.sameAsShipping && !this.validateBilling()) { this.currentStep = 2; return; }
    if (this.isProcessing) return;

    // Carts over the carrier weight limit can't be shipped via the standard matrix —
    // the customer must request a custom quote (the backend enforces this too). Pickup
    // is exempt, so switching to store pickup clears this block.
    if (this.requiresShippingQuote) {
      const message = this.translate.instant('CHECKOUT.OVERWEIGHT_QUOTE');
      this.paymentError = message;
      this.toastService.error(message);
      return;
    }

    // Defensive stock check immediately before submitting the order.
    // The backend will also enforce this, but a client-side block gives
    // a faster, clearer error and avoids a wasted /orders round-trip.
    const outOfStock = this.cartService.getOutOfStockItems();
    if (outOfStock.length > 0) {
      const names = outOfStock.map(i => i.title).join(', ');
      this.paymentError = `Some items are no longer available: ${names}. Please return to your cart.`;
      this.toastService.error(this.paymentError);
      return;
    }

    this.isProcessing = true;
    this.paymentError = null;

    // Reuse the order we already created in this checkout session instead of
    // creating a duplicate. This is the path when the user closed the payment
    // form and clicked "Place Order" again (e.g. retrying a payment that
    // failed or that they dismissed). Navigating back to edit the cart/address
    // discards the pending order (see discardPendingOrder), so any real change
    // still produces a fresh order.
    if (this.pendingOrderId) {
      this.resumePayment(this.pendingOrderId);
      return;
    }

    // Last-line-of-defence discount revalidation. If the code is no longer
    // valid (used in another tab, expired between cart and submit, etc.)
    // we strip it and tell the user — they can decide to proceed at full
    // price by clicking again, instead of getting a cryptic 400 from the
    // order endpoint.
    if (this.cartService.discountApplied) {
      this.cartService.revalidateDiscount().subscribe({
        next: (result) => {
          if (!result.valid) {
            this.isProcessing = false;
            this.discountError = result.message || 'Your discount code is no longer valid and was removed.';
            this.paymentError = this.discountError;
            this.toastService.warning(this.discountError);
            return;
          }
          this.submitOrder();
        },
        error: () => {
          // Network error — fall through to the order endpoint, which is the
          // authoritative check anyway.
          this.submitOrder();
        }
      });
    } else {
      this.submitOrder();
    }
  }

  private submitOrder(): void {
    const orderData: any = {
      items: this.cartService.items.map(item => ({
        productId: item.productId!,
        quantity: item.quantity
      })),
      // Only send deliveryMethod for pickup. Omitting it for delivery keeps the
      // payload backward-compatible with a backend that predates this field
      // (its whitelist validation would otherwise 400 on an unknown property),
      // so the delivery checkout keeps working during the backend rollout.
      deliveryMethod: this.isPickup ? 'pickup' : undefined,
      shippingFullName: this.shipping.fullName.trim(),
      shippingEmail: this.shipping.email.trim(),
      shippingPhone: this.shipping.phone.trim() || undefined,
      discountCode: this.discountApplied ? this.discountCode.trim().toUpperCase() : undefined,
      storeCreditAmount: this.useStoreCredit && this.appliedStoreCredit > 0 ? this.appliedStoreCredit : undefined
    };

    if (this.isPickup) {
      // No delivery address for pickup — the backend snapshots the store
      // address. Keep the customer's name/email on billing for the invoice.
      orderData.billingFullName = this.shipping.fullName.trim();
      orderData.billingEmail = this.shipping.email.trim();
      // Honour an explicit billing address if the customer entered one.
      if (!this.sameAsShipping) {
        Object.assign(orderData, {
          billingFullName: this.billing.fullName.trim(),
          billingEmail: this.billing.email.trim(),
          billingPhone: this.billing.phone.trim() || undefined,
          billingAddressLine1: this.billing.addressLine1.trim(),
          billingAddressLine2: this.billing.addressLine2.trim() || undefined,
          billingCity: this.billing.city.trim(),
          billingState: this.billing.state.trim() || undefined,
          billingPostalCode: this.billing.postalCode.trim(),
          billingCountry: this.billing.country,
        });
      }
    } else {
      const billingAddr = this.sameAsShipping ? this.shipping : this.billing;
      Object.assign(orderData, {
        shippingAddressLine1: this.shipping.addressLine1.trim(),
        shippingAddressLine2: this.shipping.addressLine2.trim() || undefined,
        shippingCity: this.shipping.city.trim(),
        shippingState: this.shipping.state.trim() || undefined,
        shippingPostalCode: this.shipping.postalCode.trim(),
        shippingCountry: this.shipping.country,
        billingFullName: billingAddr.fullName.trim(),
        billingEmail: billingAddr.email.trim(),
        billingPhone: billingAddr.phone.trim() || undefined,
        billingAddressLine1: billingAddr.addressLine1.trim(),
        billingAddressLine2: billingAddr.addressLine2.trim() || undefined,
        billingCity: billingAddr.city.trim(),
        billingState: billingAddr.state.trim() || undefined,
        billingPostalCode: billingAddr.postalCode.trim(),
        billingCountry: billingAddr.country,
      });
    }

    this.http.post<any>(`${environment.apiUrl}/orders`, orderData).subscribe({
      next: async (response) => {
        if (!response?.id) {
          this.isProcessing = false;
          this.paymentError = 'Failed to create order. Please try again.';
          return;
        }
        this.orderCreated = true;
        this.pendingOrderId = response.id;

        // Auto-save shipping address if it wasn't selected from saved addresses
        this.saveAddressIfNew();

        // If store credit fully covered the order, there's nothing to charge —
        // finalize it directly instead of opening a payment provider. We trust
        // the server-computed total on the created order, not the client guess.
        const serverTotal = Number(response.total ?? 0);
        const creditApplied = Number(response.storeCreditApplied ?? 0);
        if (serverTotal <= 0 && creditApplied > 0) {
          this.completeFreeOrder(response.id);
          return;
        }

        if (this.paymentMethod === 'stripe' && this.stripe) {
          await this.initStripePayment(response.id);
        } else if (this.paymentMethod === 'paypal') {
          this.showPayPalButtons = true;
          this.isProcessing = false;
          setTimeout(() => this.renderPayPalButtons(), 100);
        } else {
          this.isProcessing = false;
          this.paymentError = 'Payment method not supported.';
        }
      },
      error: (error) => {
        this.isProcessing = false;
        const message: string = error?.error?.message || '';

        // Backend rejected the discount code at order-create time. Strip
        // it locally so the next click goes through at full price, and
        // tell the user clearly.
        const looksLikeCouponError = /discount/i.test(message) || /coupon/i.test(message);
        if (this.cartService.discountApplied && looksLikeCouponError) {
          this.cartService.removeDiscount();
          this.discountError = message;
          this.paymentError = `${message} The code has been removed — try again to checkout at the regular price.`;
          this.toastService.warning(this.paymentError);
          return;
        }

        this.paymentError = message || 'Failed to create order. Please try again.';
      }
    });
  }

  /**
   * Re-open the payment step for an order already created in this checkout
   * session, instead of creating another order. Used when the user retries
   * payment (e.g. after closing the payment form). Mirrors the payment branch
   * in submitOrder().
   */
  private resumePayment(orderId: string): void {
    if (this.paymentMethod === 'stripe' && this.stripe) {
      this.initStripePayment(orderId);
    } else if (this.paymentMethod === 'paypal') {
      this.showPayPalButtons = true;
      this.isProcessing = false;
      setTimeout(() => this.renderPayPalButtons(), 100);
    } else {
      this.isProcessing = false;
      this.paymentError = 'Payment method not supported.';
    }
  }

  /**
   * Finalize an order that store credit fully paid for (€0 due). No card/PayPal
   * step — the backend deducts stock, marks it paid, and returns the order.
   */
  private completeFreeOrder(orderId: string): void {
    this.orderService.completeFreeOrder(orderId).subscribe({
      next: (order) => {
        this.isProcessing = false;
        this.cartService.clearCart().subscribe();
        this.toastService.success(`Order #${order.orderNumber} confirmed with store credit!`);
        this.router.navigate(['/account'], {
          queryParams: {
            tab: 'orders',
            orderNumber: order.orderNumber,
            orderId: order.id,
          }
        });
      },
      error: (error) => {
        this.isProcessing = false;
        // Stock ran out between order creation and settle — credit was returned
        // by the backend. Send the user back to the cart with a clear message.
        const message: string = error?.error?.message || '';
        this.orderCreated = false;
        this.pendingOrderId = null;
        this.paymentError = message ||
          'We could not complete your order. Your store credit has not been used.';
        this.toastService.error(this.paymentError);
      }
    });
  }

  private async initStripePayment(orderId: string) {    try {
      const piResponse = await this.http.post<any>(
        `${environment.apiUrl}/payments/create-intent`, { orderId }
      ).toPromise();
      this.clientSecret = piResponse.clientSecret;
      this.showPaymentForm = true;
      this.isProcessing = false;

      setTimeout(() => {
        if (this.clientSecret && this.stripe) {
          this.elements = this.stripe.elements({ clientSecret: this.clientSecret });
          const paymentElement = this.elements.create('payment');
          paymentElement.mount(this.paymentElement.nativeElement);
        }
      }, 100);
    } catch {
      this.isProcessing = false;
      this.paymentError = 'Failed to initialize payment. Please try again.';
    }
  }

  async confirmStripePayment() {
    if (!this.stripe || !this.elements) return;
    this.isProcessing = true;
    this.paymentError = null;

    const { error } = await this.stripe.confirmPayment({
      elements: this.elements,
      confirmParams: {
        return_url: `${window.location.origin}/account?tab=orders`,
      }
    });

    if (error) {
      this.paymentError = error.message || 'An unexpected error occurred.';
      this.isProcessing = false;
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
    script.onload = () => { this.paypalScriptLoaded = true; };
    document.body.appendChild(script);
  }

  private renderPayPalButtons(): void {
    if (!window.paypal || !this.paypalButtonContainer?.nativeElement) {
      this.paymentError = 'PayPal is not available. Please try again or use a different payment method.';
      return;
    }
    this.paypalButtonContainer.nativeElement.innerHTML = '';
    window.paypal.Buttons({
      createOrder: async () => {
        const response = await this.http.post<{ paypalOrderId: string; status: string }>(
          `${environment.apiUrl}/payments/paypal/create-order`,
          { orderId: this.pendingOrderId }
        ).toPromise();
        return response!.paypalOrderId;
      },
      onApprove: async (data: { orderID: string }) => {
        this.isProcessing = true;
        try {
          const response = await this.http.post<{ status: string; orderId: string; orderNumber: string }>(
            `${environment.apiUrl}/payments/paypal/capture-order`,
            { paypalOrderId: data.orderID }
          ).toPromise();
          if (response!.status === 'COMPLETED') {
            // Clear the cart (optimistically + backend) and the discount state
            // before navigating, so the user never sees stale items on /account.
            this.cartService.clearCart().subscribe();
            this.toastService.success(`Payment successful! Order #${response!.orderNumber}`);
            // Land on the Orders tab with this order highlighted, not the
            // generic profile page.
            this.router.navigate(['/account'], {
              queryParams: {
                tab: 'orders',
                orderNumber: response!.orderNumber,
                orderId: response!.orderId,
              }
            });
          } else if (response!.status === 'REFUNDED') {
            // Stock ran out between order creation and capture — backend
            // already refunded. Cart still has the item, so let the user
            // see the message on the cart page.
            this.cartService.clearCart().subscribe();
            this.toastService.error(
              'This item is no longer available. Your payment has been refunded.'
            );
            this.router.navigate(['/account'], {
              queryParams: {
                tab: 'orders',
                orderNumber: response!.orderNumber || undefined,
              }
            });
          } else if (response!.status === 'REFUND_FAILED') {
            this.paymentError = 'This item is no longer available. Please contact support for a refund.';
          } else {
            this.paymentError = 'Payment was not completed. Please try again.';
          }
        } catch {
          this.paymentError = 'Failed to process payment. Please try again.';
        }
        this.isProcessing = false;
      },
      onCancel: () => {
        // The customer backed out of PayPal before approving — no capture
        // happened. Cancel the dangling pending order (which releases any
        // reserved store credit and restores stock) instead of leaving it as
        // "pending" in the admin dashboard. The next "Place Order" click
        // creates a fresh order.
        this.discardPendingOrder();
        this.toastService.info('Payment cancelled — your order was not placed. You can try again when you are ready.');
      },
      onError: () => {
        // PayPal errored before any capture could complete. Treat it like a
        // cancel: drop the dangling pending order so it doesn't linger, and let
        // the customer retry with a fresh order.
        this.discardPendingOrder();
        this.toastService.error('An error occurred with PayPal. Please try again.');
      },
      style: { layout: 'vertical', color: 'gold', shape: 'rect', label: 'paypal' }
    }).render(this.paypalButtonContainer.nativeElement);
  }

  closePaymentModal(): void {
    // Closing the PayPal panel abandons that payment attempt, so cancel the
    // dangling pending order — otherwise it lingers as "pending" in the admin
    // dashboard. Stripe is deliberately left alone here: its charge may still be
    // completing via the webhook/verify flow, and cancelling a just-paid order
    // would wrongly restore stock / release credit.
    if (this.showPayPalButtons) {
      this.discardPendingOrder();
      return;
    }
    this.showPaymentForm = false;
    this.paymentError = null;
    this.clientSecret = null;
  }

  /**
   * Abandon the pending order created earlier in this checkout session and reset
   * the payment UI back to the "Place Order" state. Called when the user
   * navigates back to change the cart/address, or when they cancel / close / hit
   * an error on the PayPal payment step — so we never charge a stale order
   * snapshot and never leave the order dangling as "pending" in the admin
   * dashboard. The next "Place Order" click creates a fresh order. The cancel is
   * best-effort (the backend releases any reserved store credit / discount slot
   * and restores stock); errors (e.g. a guest order) are ignored.
   */
  private discardPendingOrder(): void {
    const orderId = this.pendingOrderId;
    this.pendingOrderId = null;
    this.orderCreated = false;
    this.showPaymentForm = false;
    this.showPayPalButtons = false;
    this.paymentError = null;
    this.clientSecret = null;
    this.elements = null;
    this.isProcessing = false;
    if (orderId) {
      this.http
        .patch(`${environment.apiUrl}/orders/${orderId}/cancel`, {})
        .subscribe({ error: () => {} });
    }
  }

  // ── Auto-save address ──────────────────────────────

  private saveAddressIfNew(): void {
    // Pickup orders have no delivery address to save.
    if (this.isPickup) return;
    // Check if the current shipping address is already saved
    const isAlreadySaved = this.selectedSavedAddressId !== null;
    if (isAlreadySaved) return;

    const newAddr: Omit<UserAddress, 'id'> = {
      fullName: this.shipping.fullName.trim(),
      addressLine1: this.shipping.addressLine1.trim(),
      addressLine2: this.shipping.addressLine2.trim() || undefined,
      city: this.shipping.city.trim(),
      state: this.shipping.state.trim() || undefined,
      postalCode: this.shipping.postalCode.trim(),
      country: this.shipping.country,
      phone: this.shipping.phone.trim() || undefined,
      isDefault: this.savedAddresses.length === 0, // first address becomes default
    };

    this.userService.createAddress(newAddr).subscribe({
      next: (saved) => {
        this.savedAddresses.push(saved);
        this.selectedSavedAddressId = saved.id || null;
      },
      error: () => { /* silently ignore — order still succeeded */ }
    });
  }

  // ── Helpers ────────────────────────────────────────

  getCountryName(code: string): string {
    return this.countries.find(c => c.code === code)?.name || code;
  }
}
