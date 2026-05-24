import { Component, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterModule, ActivatedRoute } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { Subject, takeUntil, distinctUntilChanged } from 'rxjs';
import { AuthService, User } from '../services/auth.service';
import { OrderService, Order } from '../services/order.service';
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
  activeTab: 'profile' | 'orders' = 'orders';
  showLogoutDialog = false;
  paymentSuccessMessage: string | null = null;
  private destroy$ = new Subject<void>();

  constructor(
    private authService: AuthService,
    private orderService: OrderService,
    private cartService: CartService,
    private router: Router,
    private route: ActivatedRoute
  ) {}

  ngOnInit(): void {
    // Handle Stripe redirect after payment
    const params = this.route.snapshot.queryParamMap;
    const paymentIntentId = params.get('payment_intent');
    const redirectStatus = params.get('redirect_status');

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
              this.cartService.clearCart();
              this.paymentSuccessMessage = `Order #${result.orderNumber} confirmed! Thank you for your purchase.`;
            } else if (isPaid) {
              this.cartService.clearCart();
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
              this.cartService.clearCart();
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
        },
        error: (error: any) => {
          console.error('Error loading orders:', error);
          this.orders = [];
          this.isLoading = false;
        }
      });
  }

  switchTab(tab: 'profile' | 'orders'): void {
    this.activeTab = tab;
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
