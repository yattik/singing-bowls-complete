import { Component, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { Subject, Subscription, debounceTime } from 'rxjs';
import { TranslateModule } from '@ngx-translate/core';
import { AdminService, AdminProduct } from '../services/admin.service';
import {
  CATEGORY_GROUPS,
  CATEGORY_ORDER,
  TYPE_MAP,
  taxonomyLabelKey
} from '../../products/product-catalog';

@Component({
  selector: 'app-admin-products',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, TranslateModule],
  templateUrl: './admin-products.html',
  styleUrl: './admin-products.css'
})
export class AdminProductsComponent implements OnInit, OnDestroy {
  products: AdminProduct[] = [];
  loading = true;
  search = '';

  // Pagination
  currentPage = 1;
  pageSize = 15;
  totalProducts = 0;
  totalPages = 0;

  // Delete confirmation
  showDeleteModal = false;
  productToDelete: AdminProduct | null = null;
  deleting = false;

  typeMap = TYPE_MAP;
  categoryGroups = CATEGORY_GROUPS;

  // Taxonomy filters
  readonly categories: string[] = [...CATEGORY_ORDER];
  categoryFilter = '';
  typeFilter = '';

  private searchChanged$ = new Subject<void>();
  private subscriptions = new Subscription();

  constructor(private adminService: AdminService) {}

  ngOnInit(): void {
    this.loadProducts();

    this.subscriptions.add(
      this.searchChanged$.pipe(debounceTime(400)).subscribe(() => {
        this.currentPage = 1;
        this.loadProducts();
      })
    );
  }

  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
    this.searchChanged$.complete();
  }

  loadProducts(): void {
    this.loading = true;
    this.subscriptions.add(
      this.adminService
        .getProducts(
          this.currentPage,
          this.pageSize,
          this.search,
          this.categoryFilter,
          this.typeFilter
        )
        .subscribe({
          next: (response) => {
            this.products = response.data;
            this.totalProducts = response.pagination.total;
            this.totalPages = response.pagination.totalPages;
            this.loading = false;
          },
          error: () => {
            this.loading = false;
          }
        })
    );
  }

  /** Sub-categories offered by the selected category (empty when browsing all categories). */
  get availableTypeFilters(): string[] {
    return this.categoryFilter ? (this.categoryGroups[this.categoryFilter] ?? []) : [];
  }

  onCategoryFilterChange(): void {
    // A sub-category from the previous category would return nothing.
    if (!this.availableTypeFilters.includes(this.typeFilter)) {
      this.typeFilter = '';
    }
    this.currentPage = 1;
    this.loadProducts();
  }

  onTypeFilterChange(): void {
    this.currentPage = 1;
    this.loadProducts();
  }

  clearFilters(): void {
    this.search = '';
    this.categoryFilter = '';
    this.typeFilter = '';
    this.currentPage = 1;
    this.loadProducts();
  }

  get hasActiveFilters(): boolean {
    return !!(this.search || this.categoryFilter || this.typeFilter);
  }

  onSearchChange(): void {
    this.searchChanged$.next();
  }

  goToPage(page: number): void {
    if (page >= 1 && page <= this.totalPages) {
      this.currentPage = page;
      this.loadProducts();
    }
  }

  toggleFeatured(product: AdminProduct): void {
    this.adminService.toggleFeatured(product.id).subscribe({
      next: (result) => {
        product.featured = result.featured;
      }
    });
  }

  toggleActive(product: AdminProduct): void {
    this.adminService.toggleActive(product.id).subscribe({
      next: (result) => {
        product.isActive = result.isActive;
      }
    });
  }

  confirmDelete(product: AdminProduct): void {
    this.productToDelete = product;
    this.showDeleteModal = true;
  }

  cancelDelete(): void {
    this.showDeleteModal = false;
    this.productToDelete = null;
  }

  deleteProduct(): void {
    if (!this.productToDelete) return;
    this.deleting = true;

    this.adminService.deleteProduct(this.productToDelete.id).subscribe({
      next: () => {
        this.showDeleteModal = false;
        this.productToDelete = null;
        this.deleting = false;
        this.loadProducts();
      },
      error: () => {
        this.deleting = false;
      }
    });
  }

  getPages(): number[] {
    const pages: number[] = [];
    const maxVisible = 5;
    let start = Math.max(1, this.currentPage - Math.floor(maxVisible / 2));
    let end = Math.min(this.totalPages, start + maxVisible - 1);
    start = Math.max(1, end - maxVisible + 1);

    for (let i = start; i <= end; i++) {
      pages.push(i);
    }
    return pages;
  }

  /** i18n key for a category/type slug (prettified slug for legacy values). */
  labelKey(slug: string): string {
    return taxonomyLabelKey(slug);
  }
}
