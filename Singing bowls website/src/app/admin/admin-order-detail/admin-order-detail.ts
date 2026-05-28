import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule, ActivatedRoute, Router } from '@angular/router';
import { AdminService, AdminOrder } from '../services/admin.service';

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

  constructor(
    private adminService: AdminService,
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

  getStatusClass(status: string): string {
    const map: Record<string, string> = {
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
