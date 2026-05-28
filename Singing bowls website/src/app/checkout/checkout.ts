import { Component, OnInit, ViewChild, ElementRef, AfterViewInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslateModule } from '@ngx-translate/core';
import { Router, RouterLink } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { Subscription } from 'rxjs';
import { loadStripe, Stripe, StripeElements } from '@stripe/stripe-js';
import { CartService, CartItem } from '../cart/cart';
import { AuthService } from '../services/auth.service';
import { UserService, UserAddress } from '../services/user.service';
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
    private router: Router,
    private http: HttpClient,
    private toastService: ToastService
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
    if (this.currentStep > 1) this.currentStep--;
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
    return this.validateAddress(this.shipping, this.shippingErrors);
  }

  validateBilling(): boolean {
    return this.validateAddress(this.billing, this.billingErrors);
  }

  onShippingFieldBlur(field: string) {
    this.shippingTouched.add(field);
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

  // ── Place Order & Payment ──────────────────────────

  placeOrder(): void {
    // Final validation
    if (!this.validateShipping()) { this.currentStep = 1; return; }
    if (!this.sameAsShipping && !this.validateBilling()) { this.currentStep = 2; return; }
    if (this.isProcessing) return;

    this.isProcessing = true;
    this.paymentError = null;

    const billingAddr = this.sameAsShipping ? this.shipping : this.billing;

    const orderData: any = {
      items: this.cartService.items.map(item => ({
        productId: item.productId!,
        quantity: item.quantity
      })),
      shippingFullName: this.shipping.fullName.trim(),
      shippingEmail: this.shipping.email.trim(),
      shippingPhone: this.shipping.phone.trim() || undefined,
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
      discountCode: this.discountApplied ? this.discountCode.trim().toUpperCase() : undefined
    };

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
        this.paymentError = error.error?.message || 'Failed to create order. Please try again.';
      }
    });
  }

  private async initStripePayment(orderId: string) {
    try {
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
        return_url: window.location.origin + '/account',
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
            this.cartService.clearCart();
            this.toastService.success(`Payment successful! Order #${response!.orderNumber}`);
            this.router.navigate(['/account']);
          } else if (response!.status === 'REFUNDED') {
            this.paymentError = 'This item is no longer available. Your payment has been refunded.';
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
      onCancel: () => { this.paymentError = 'Payment was cancelled.'; },
      onError: () => { this.paymentError = 'An error occurred with PayPal. Please try again.'; },
      style: { layout: 'vertical', color: 'gold', shape: 'rect', label: 'paypal' }
    }).render(this.paypalButtonContainer.nativeElement);
  }

  closePaymentModal(): void {
    this.showPaymentForm = false;
    this.showPayPalButtons = false;
    this.paymentError = null;
    this.clientSecret = null;
  }

  // ── Auto-save address ──────────────────────────────

  private saveAddressIfNew(): void {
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
