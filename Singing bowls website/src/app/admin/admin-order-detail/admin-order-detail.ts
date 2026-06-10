import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule, ActivatedRoute, Router } from '@angular/router';
import { AdminService, AdminOrder } from '../services/admin.service';
import { StoreCreditService } from '../../services/store-credit.service';

const STATUS_TRANSITIONS: Record<string, string[]> = {
  pending: ['paid', 'cancelled'],
  paid: ['processing', 'cancelled', 'refunded'],
  processing: ['shipped', 'cancelled'],
  shipped: ['delivered'],
  delivered: [],
  cancelled: [],
  refunded: [],
  payment_failed: ['cancelled'],
};

@Component({
  selector: 'app-admin-order-detail',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './admin-order-detail.html',
  styleUrl: './admin-order-detail.css'
})
export class AdminOrderDetailComponent implements OnInit {
  order: AdminOrder | null = null;
  loading = true;
  error = '';

  // Status update
  showStatusModal = false;
  newStatus = '';
  trackingNumber = '';
  carrier = '';
  adminNotes = '';
  updatingStatus = false;
  statusError = '';
  availableStatuses: string[] = [];

  // Issue store credit (e.g. for a returned item)
  showCreditModal = false;
  creditAmount: number | null = null;
  creditNote = '';
  issuingCredit = false;
  creditError = '';
  creditSuccess = '';

  constructor(
    private adminService: AdminService,
    private storeCreditService: StoreCreditService,
    private route: ActivatedRoute,
    private router: Router
  ) {}

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id');
    if (id) {
      this.loadOrder(id);
    }
  }

  loadOrder(id: string): void {
    this.loading = true;
    this.adminService.getOrder(id).subscribe({
      next: (order) => {
        this.order = order;
        this.availableStatuses = STATUS_TRANSITIONS[order.status] || [];
        this.trackingNumber = order.trackingNumber || '';
        this.carrier = order.carrier || '';
        this.adminNotes = order.adminNotes || '';
        this.loading = false;
      },
      error: (err) => {
        this.error = 'Failed to load order details.';
        this.loading = false;
        console.error(err);
      }
    });
  }

  openStatusModal(): void {
    this.newStatus = this.availableStatuses[0] || '';
    this.statusError = '';
    this.showStatusModal = true;
  }

  closeStatusModal(): void {
    this.showStatusModal = false;
    this.statusError = '';
  }

  updateStatus(): void {
    if (!this.order || !this.newStatus) return;
    this.updatingStatus = true;
    this.statusError = '';

    const payload: any = { status: this.newStatus };
    if (this.newStatus === 'shipped') {
      payload.trackingNumber = this.trackingNumber.trim() || undefined;
      payload.carrier = this.carrier.trim() || undefined;
    }
    if (this.adminNotes.trim()) {
      payload.adminNotes = this.adminNotes.trim();
    }

    this.adminService.updateOrderStatus(this.order.id, payload).subscribe({
      next: (updated) => {
        this.order = { ...this.order!, ...updated };
        this.availableStatuses = STATUS_TRANSITIONS[updated.status] || [];
        this.updatingStatus = false;
        this.showStatusModal = false;
      },
      error: (err) => {
        this.statusError = err.error?.message || 'Failed to update status.';
        this.updatingStatus = false;
      }
    });
  }

  // ── Issue store credit ────────────────────────────

  get canIssueCredit(): boolean {
    // Only registered customers (not guest orders) can hold store credit.
    return !!this.order?.user?.id;
  }

  openCreditModal(): void {
    this.creditError = '';
    this.creditSuccess = '';
    // Pre-fill with the order total as a sensible default for a full return.
    this.creditAmount = this.order ? Number(this.order.total) : null;
    this.creditNote = this.order ? `Refund for returned order ${this.order.orderNumber}` : '';
    this.showCreditModal = true;
  }

  closeCreditModal(): void {
    this.showCreditModal = false;
    this.creditError = '';
  }

  issueCredit(): void {
    if (!this.order?.user?.id) {
      this.creditError = 'This order has no associated customer account.';
      return;
    }
    const amount = Number(this.creditAmount);
    if (!amount || amount <= 0) {
      this.creditError = 'Enter an amount greater than 0.';
      return;
    }
    if (amount > 100000) {
      this.creditError = 'Amount is unrealistically large. Please check the value.';
      return;
    }

    this.issuingCredit = true;
    this.creditError = '';
    this.creditSuccess = '';

    this.storeCreditService.issueCredit({
      userId: this.order.user.id,
      amount: Math.round(amount * 100) / 100,
      orderId: this.order.id,
      note: this.creditNote.trim() || undefined,
    }).subscribe({
      next: (res) => {
        this.issuingCredit = false;
        this.showCreditModal = false;
        this.creditSuccess = `€${(Math.round(amount * 100) / 100).toFixed(2)} store credit issued. New balance: €${res.balance.toFixed(2)}.`;
      },
      error: (err) => {
        this.issuingCredit = false;
        this.creditError = err.error?.message || 'Failed to issue store credit.';
      }
    });
  }

  getStatusClass(status: string): string {    const map: Record<string, string> = {
      pending: 'status-pending',
      paid: 'status-paid',
      processing: 'status-processing',
      shipped: 'status-shipped',
      delivered: 'status-delivered',
      cancelled: 'status-cancelled',
      refunded: 'status-refunded',
      payment_failed: 'status-failed',
      // Payment provider statuses
      succeeded: 'status-succeeded',
      failed: 'status-failed',
      requires_action: 'status-pending',
      requires_payment_method: 'status-failed',
      requires_capture: 'status-processing',
      completed: 'status-delivered',
      voided: 'status-cancelled',
    };
    return map[status] || 'status-pending';
  }

  formatStatus(status: string): string {
    return status.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
  }

  getItemImage(item: any): string {
    if (item.product?.media?.length) {
      const primary = item.product.media.find((m: any) => m.isPrimary);
      return primary?.url || item.product.media[0]?.url || '';
    }
    return '';
  }

  goBack(): void {
    this.router.navigate(['/admin/orders']);
  }
}
