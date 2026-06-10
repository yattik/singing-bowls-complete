import { Component, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterModule, ActivatedRoute } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { Subject, takeUntil, distinctUntilChanged } from 'rxjs';
import { AuthService, User } from '../services/auth.service';
import { OrderService, Order } from '../services/order.service';
import { UserService, UserAddress } from '../services/user.service';
import { StoreCreditService, StoreCreditTransaction } from '../services/store-credit.service';
import { CartService } from '../cart/cart';
import { ConfirmationDialogComponent } from '../shared/confirmation-dialog/confirmation-dialog';

@Component({
  selector: 'app-account',
  standalone: true,
  imports: [CommonModule, RouterModule, TranslateModule, ConfirmationDialogComponent],
  templateUrl: './account.html',
  styleUrls: ['./account.css']
})
export class AccountComponent implements OnInit, OnDestroy {
  user: User | null = null;
  orders: Order[] = [];
  isLoading = true;
  activeTab: 'profile' | 'orders' = 'profile';
  showLogoutDialog = false;
  paymentSuccessMessage: string | null = null;
  highlightedOrderNumber: string | null = null;
  highlightedOrderId: string | null = null;
  private destroy$ = new Subject<void>();

  // Saved addresses
  savedAddresses: UserAddress[] = [];
  isLoadingAddresses = false;
  addressError: string | null = null;
  deletingAddressId: string | null = null;

  // Store credit
  storeCreditBalance = 0;
  storeCreditTransactions: StoreCreditTransaction[] = [];
  isLoadingStoreCredit = false;

  constructor(
    private authService: AuthService,
    private orderService: OrderService,
    private userService: UserService,
    private storeCreditService: StoreCreditService,
    private cartService: CartService,
    private router: Router,
    private route: ActivatedRoute
  ) {}

  ngOnInit(): void {
    // Handle Stripe redirect after payment
    const params = this.route.snapshot.queryParamMap;
    const paymentIntentId = params.get('payment_intent');
    const redirectStatus = params.get('redirect_status');

    // Respect explicit tab query param (e.g. ?tab=orders from nav dropdown)
    const tabParam = params.get('tab');
    if (tabParam === 'orders' || tabParam === 'profile') {
      this.activeTab = tabParam;
    }

    // After a successful PayPal/Stripe payment we land here with the new
    // order's number (and id) so we can switch to the Orders tab, highlight
    // the new card, and show a confirmation banner.
    const orderNumberParam = params.get('orderNumber');
    const orderIdParam = params.get('orderId');
    if (orderNumberParam || orderIdParam) {
      this.activeTab = 'orders';
      this.highlightedOrderNumber = orderNumberParam;
      this.highlightedOrderId = orderIdParam;
      if (orderNumberParam) {
        this.paymentSuccessMessage = `Order #${orderNumberParam} confirmed! Thank you for your purchase.`;
      } else {
        this.paymentSuccessMessage = 'Payment successful! Thank you for your purchase.';
      }
      // Strip the query params from the URL so refresh doesn't re-trigger.
      this.router.navigate([], { replaceUrl: true, queryParams: {} });
    }

    if (paymentIntentId) {
      if (redirectStatus === 'succeeded') {
        // Verify with the backend to mark order as paid
        this.orderService.verifyPayment(paymentIntentId).subscribe({
          next: (result) => {
            const isPaid = result.status === 'succeeded' && result.orderStatus === 'paid';
            const isRefunded = result.status === 'refunded' || result.orderStatus === 'refunded';
            const isFailed = result.status === 'failed' || result.orderStatus === 'payment_failed';
            const isProcessing = result.providerStatus === 'processing';

            if (isPaid && result.orderNumber) {
              this.cartService.clearCart().subscribe();
              this.activeTab = 'orders';
              this.highlightedOrderNumber = result.orderNumber;
              this.highlightedOrderId = result.orderId;
              this.paymentSuccessMessage = `Order #${result.orderNumber} confirmed! Thank you for your purchase.`;
            } else if (isPaid) {
              this.cartService.clearCart().subscribe();
              this.activeTab = 'orders';
              this.paymentSuccessMessage = 'Payment successful! Thank you for your purchase.';
            } else if (isRefunded) {
              this.paymentSuccessMessage = result.orderNumber
                ? `Order #${result.orderNumber} could not be completed because an item is no longer available. The payment has been refunded.`
                : 'Payment was refunded because an item is no longer available.';
            } else if (isFailed) {
              this.paymentSuccessMessage = 'Payment could not be completed. Your cart has not been cleared.';
            } else if (isProcessing) {
              this.paymentSuccessMessage = 'Payment is being processed. Your order will be confirmed shortly.';
            } else {
              this.paymentSuccessMessage = 'Payment received. Your order is being processed.';
            }
            this.router.navigate([], { replaceUrl: true, queryParams: {} });
            this.loadOrders();
          },
          error: () => {
            this.paymentSuccessMessage = 'Payment received. Your order is being processed.';
            this.router.navigate([], { replaceUrl: true, queryParams: {} });
            this.loadOrders();
          }
        });
      } else if (redirectStatus === 'failed') {
        this.paymentSuccessMessage = 'Payment failed. Please try again from your cart.';
        this.router.navigate([], { replaceUrl: true, queryParams: {} });
        this.loadOrders();
      } else if (redirectStatus === 'processing') {
        this.paymentSuccessMessage = 'Payment is being processed. Your order will be confirmed shortly.';
        this.router.navigate([], { replaceUrl: true, queryParams: {} });
        this.loadOrders();
      } else {
        // Unknown status — verify with backend to be safe
        this.orderService.verifyPayment(paymentIntentId).subscribe({
          next: (result) => {
            if (result.status === 'succeeded' && result.orderStatus === 'paid') {
              this.cartService.clearCart().subscribe();
              this.activeTab = 'orders';
              this.highlightedOrderNumber = result.orderNumber;
              this.highlightedOrderId = result.orderId;
              this.paymentSuccessMessage = result.orderNumber
                ? `Order #${result.orderNumber} confirmed! Thank you for your purchase.`
                : 'Payment successful! Thank you for your purchase.';
            } else {
              this.paymentSuccessMessage = 'Payment received. Your order is being processed.';
            }
            this.router.navigate([], { replaceUrl: true, queryParams: {} });
            this.loadOrders();
          },
          error: () => {
            this.router.navigate([], { replaceUrl: true, queryParams: {} });
            this.loadOrders();
          }
        });
      }
    }

    // Subscribe to current user.
    // distinctUntilChanged by user ID prevents the background auth-verify from
    // triggering a second loadOrders() call when the same user is re-emitted.
    this.authService.currentUser$
      .pipe(
        takeUntil(this.destroy$),
        distinctUntilChanged((prev, curr) => prev?.id === curr?.id)
      )
      .subscribe(user => {
        this.user = user;
        if (user) {
          if (!paymentIntentId) {
            this.loadOrders();
          }
          this.loadAddresses();
          this.loadStoreCredit();
        } else if (!localStorage.getItem('accessToken')) {
          // Only redirect if there's no token at all
          // If there's a token but no user yet, we're still loading
          this.router.navigate(['/signin']);
        }
      });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  loadOrders(): void {
    if (!this.user) {
      this.isLoading = false;
      return;
    }
    this.isLoading = true;
    this.orderService.getOrders()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (orders: Order[]) => {
          this.orders = orders;
          this.isLoading = false;
          // Scroll the highlighted order into view once rendered.
          if (this.highlightedOrderId || this.highlightedOrderNumber) {
            setTimeout(() => this.scrollToHighlightedOrder(), 100);
          }
        },
        error: (error: any) => {
          console.error('Error loading orders:', error);
          this.orders = [];
          this.isLoading = false;
        }
      });
  }

  isHighlightedOrder(order: Order): boolean {
    if (this.highlightedOrderId && order.id === this.highlightedOrderId) return true;
    if (this.highlightedOrderNumber && order.orderNumber === this.highlightedOrderNumber) return true;
    return false;
  }

  private scrollToHighlightedOrder(): void {
    if (typeof document === 'undefined') return;
    const target = this.highlightedOrderId
      ? document.querySelector(`[data-order-id="${this.highlightedOrderId}"]`)
      : this.highlightedOrderNumber
        ? document.querySelector(`[data-order-number="${this.highlightedOrderNumber}"]`)
        : null;
    if (target && (target as HTMLElement).scrollIntoView) {
      (target as HTMLElement).scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  switchTab(tab: 'profile' | 'orders'): void {
    this.activeTab = tab;
  }

  loadAddresses(): void {
    this.isLoadingAddresses = true;
    this.addressError = null;
    this.userService.getAddresses()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (addresses) => {
          this.savedAddresses = addresses;
          this.isLoadingAddresses = false;
        },
        error: () => {
          this.addressError = 'Could not load saved addresses.';
          this.isLoadingAddresses = false;
        }
      });
  }

  loadStoreCredit(): void {
    this.isLoadingStoreCredit = true;
    this.storeCreditService.getMine()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (summary) => {
          this.storeCreditBalance = summary.balance || 0;
          this.storeCreditTransactions = summary.transactions || [];
          this.isLoadingStoreCredit = false;
        },
        error: () => {
          this.storeCreditBalance = 0;
          this.storeCreditTransactions = [];
          this.isLoadingStoreCredit = false;
        }
      });
  }

  storeCreditReasonLabel(reason: string): string {
    const keys: Record<string, string> = {
      return_refund: 'STORE_CREDIT.REASON_RETURN_REFUND',
      admin_adjustment: 'STORE_CREDIT.REASON_ADMIN_ADJUSTMENT',
      order_payment: 'STORE_CREDIT.REASON_ORDER_PAYMENT',
      order_release: 'STORE_CREDIT.REASON_ORDER_RELEASE',
    };
    return keys[reason] || reason;
  }

  setDefaultAddress(address: UserAddress): void {
    if (!address.id || address.isDefault) return;
    this.userService.updateAddress(address.id, { isDefault: true })
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: () => {
          this.savedAddresses.forEach(a => a.isDefault = false);
          address.isDefault = true;
        }
      });
  }

  deleteAddress(address: UserAddress): void {
    if (!address.id) return;
    this.deletingAddressId = address.id;
    this.userService.deleteAddress(address.id)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: () => {
          this.savedAddresses = this.savedAddresses.filter(a => a.id !== address.id);
          this.deletingAddressId = null;
        },
        error: () => {
          this.deletingAddressId = null;
          this.addressError = 'Could not delete address. Please try again.';
        }
      });
  }

  getCountryName(code: string): string {
    const countries: Record<string, string> = {
      FR: 'France', DE: 'Germany', ES: 'Spain', IT: 'Italy', BE: 'Belgium',
      NL: 'Netherlands', PT: 'Portugal', AT: 'Austria', CH: 'Switzerland',
      LU: 'Luxembourg', IE: 'Ireland', GB: 'United Kingdom', DK: 'Denmark',
      SE: 'Sweden', FI: 'Finland', NO: 'Norway', PL: 'Poland',
      CZ: 'Czech Republic', GR: 'Greece', RO: 'Romania', HU: 'Hungary',
      HR: 'Croatia', BG: 'Bulgaria', SK: 'Slovakia', SI: 'Slovenia',
      LT: 'Lithuania', LV: 'Latvia', EE: 'Estonia', MT: 'Malta',
      CY: 'Cyprus', US: 'United States', CA: 'Canada',
    };
    return countries[code] || code;
  }

  onSignOut(): void {
    this.showLogoutDialog = true;
  }

  confirmLogout(): void {
    this.showLogoutDialog = false;
    this.authService.logout();
    this.router.navigate(['/']);
  }

  cancelLogout(): void {
    this.showLogoutDialog = false;
  }

  getStatusClass(status: string): string {
    const statusClasses: Record<string, string> = {
      'pending': 'status-pending',
      'processing': 'status-processing',
      'paid': 'status-paid',
      'payment_failed': 'status-payment-failed',
      'shipped': 'status-shipped',
      'delivered': 'status-delivered',
      'cancelled': 'status-cancelled',
      'refunded': 'status-refunded'
    };
    return statusClasses[status] || '';
  }

  getStatusIcon(status: string): string {
    const icons: Record<string, string> = {
      'pending': 'fa-clock',
      'processing': 'fa-cog',
      'paid': 'fa-check',
      'payment_failed': 'fa-exclamation-circle',
      'shipped': 'fa-shipping-fast',
      'delivered': 'fa-check-circle',
      'cancelled': 'fa-times-circle',
      'refunded': 'fa-undo'
    };
    return icons[status] || 'fa-question-circle';
  }

  formatDate(date: Date | string | null | undefined): string {
    if (!date) return '';
    const d = new Date(date);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleDateString('fr-FR', {
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });
  }

  formatPrice(price: number | string | null | undefined): string {
    // TypeORM returns decimal columns as strings; coerce to number before calling toFixed
    const n = parseFloat(String(price ?? 0));
    return `€${(isNaN(n) ? 0 : n).toFixed(2)}`;
  }

  getItemImage(item: any): string {
    if (item.productImageUrl) return item.productImageUrl;
    const media = item.product?.media;
    if (media) {
      const primary = media.find((m: any) => m.mediaType === 'image' && m.isPrimary);
      if (primary?.url) return primary.url;
      if (media[0]?.url) return media[0].url;
    }
    return 'assets/images/placeholder.png';
  }

  private getTranslation(key: string): string {
    // Simple fallback - in production, use TranslateService
    return key;
  }

  getInitials(user: User): string {
    return `${user.firstName.charAt(0)}${user.lastName.charAt(0)}`.toUpperCase();
  }

  getTotalSpent(): number {
    return this.orders
      .filter(order => order.status !== 'cancelled')
      .reduce((sum, order) => sum + (parseFloat(String(order.total)) || 0), 0);
  }

  getCompletedOrdersCount(): number {
    return this.orders.filter(order => order.status === 'delivered').length;
  }
}
