import { Component, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { Subject, Subscription, debounceTime } from 'rxjs';
import { AdminService, AdminOrder, OrderFilters } from '../services/admin.service';

const ORDER_STATUSES = [
  { value: '', label: 'All Statuses' },
  { value: 'pending', label: 'Pending' },
  { value: 'paid', label: 'Paid' },
  { value: 'processing', label: 'Processing' },
  { value: 'shipped', label: 'Shipped' },
  { value: 'delivered', label: 'Delivered' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'refunded', label: 'Refunded' },
  { value: 'payment_failed', label: 'Payment Failed' },
];

@Component({
  selector: 'app-admin-orders',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './admin-orders.html',
  styleUrl: './admin-orders.css'
})
export class AdminOrdersComponent implements OnInit, OnDestroy {
  orders: AdminOrder[] = [];
  loading = true;
  statuses = ORDER_STATUSES;

  // Filters
  search = '';
  statusFilter = '';
  dateFrom = '';
  dateTo = '';

  // Pagination
  currentPage = 1;
  pageSize = 20;
  totalOrders = 0;
  totalPages = 0;

  private searchChanged$ = new Subject<void>();
  private subscriptions = new Subscription();

  constructor(private adminService: AdminService) {}

  ngOnInit(): void {
    this.loadOrders();
    this.subscriptions.add(
      this.searchChanged$.pipe(debounceTime(400)).subscribe(() => {
        this.currentPage = 1;
        this.loadOrders();
      })
    );
  }

  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
    this.searchChanged$.complete();
  }

  loadOrders(): void {
    this.loading = true;
    const filters: OrderFilters = {
      page: this.currentPage,
      limit: this.pageSize,
    };
    if (this.statusFilter) filters.status = this.statusFilter;
    if (this.search.trim()) filters.search = this.search;
    if (this.dateFrom) filters.dateFrom = this.dateFrom;
    if (this.dateTo) filters.dateTo = this.dateTo;

    this.subscriptions.add(
      this.adminService.getOrders(filters).subscribe({
        next: (res) => {
          this.orders = res.data;
          this.totalOrders = res.pagination.total;
          this.totalPages = res.pagination.totalPages;
          this.loading = false;
        },
        error: () => { this.loading = false; }
      })
    );
  }

  onSearchChange(): void {
    this.searchChanged$.next();
  }

  onFilterChange(): void {
    this.currentPage = 1;
    this.loadOrders();
  }

  clearFilters(): void {
    this.search = '';
    this.statusFilter = '';
    this.dateFrom = '';
    this.dateTo = '';
    this.currentPage = 1;
    this.loadOrders();
  }

  get hasActiveFilters(): boolean {
    return !!(this.search || this.statusFilter || this.dateFrom || this.dateTo);
  }

  goToPage(page: number): void {
    if (page >= 1 && page <= this.totalPages) {
      this.currentPage = page;
      this.loadOrders();
    }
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
    };
    return map[status] || 'status-pending';
  }

  formatStatus(status: string): string {
    return status.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
  }

  getPageNumbers(): number[] {
    const pages: number[] = [];
    const start = Math.max(1, this.currentPage - 2);
    const end = Math.min(this.totalPages, this.currentPage + 2);
    for (let i = start; i <= end; i++) pages.push(i);
    return pages;
  }
}
