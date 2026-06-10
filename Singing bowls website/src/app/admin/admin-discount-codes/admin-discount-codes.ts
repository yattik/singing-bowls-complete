import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';

export interface DiscountCode {
  id: string;
  code: string;
  percentage: number;
  partnerName: string | null;
  minimumOrderAmount: number;
  maxTotalUses: number | null;
  maxUsesPerCustomer: number;
  totalUsed: number;
  expiresAt: string | null;
  isActive: boolean;
  createdAt: string;
}

@Component({
  selector: 'app-admin-discount-codes',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './admin-discount-codes.html',
  styleUrl: './admin-discount-codes.css'
})
export class AdminDiscountCodesComponent implements OnInit {
  codes: DiscountCode[] = [];
  loading = true;

  // Form state
  showForm = false;
  editingId: string | null = null;
  formCode = '';
  formPercentage: number | null = null;
  formPartnerName = '';
  formMinimumOrderAmount: number | null = null;
  formMaxTotalUses: number | null = null;
  formMaxUsesPerCustomer: number | null = 1;
  formExpiresAt = '';
  formIsActive = true;
  formError = '';
  saving = false;

  // Delete modal
  showDeleteModal = false;
  codeToDelete: DiscountCode | null = null;
  deleting = false;

  private apiUrl = environment.apiUrl;

  constructor(private http: HttpClient) {}

  ngOnInit(): void {
    this.loadCodes();
  }

  loadCodes(): void {
    this.loading = true;
    this.http.get<DiscountCode[]>(`${this.apiUrl}/discount-codes`).subscribe({
      next: (codes) => {
        this.codes = codes;
        this.loading = false;
      },
      error: () => {
        this.loading = false;
      }
    });
  }

  openCreateForm(): void {
    this.editingId = null;
    this.formCode = '';
    this.formPercentage = null;
    this.formPartnerName = '';
    this.formMinimumOrderAmount = null;
    this.formMaxTotalUses = null;
    this.formMaxUsesPerCustomer = 1;
    this.formExpiresAt = '';
    this.formIsActive = true;
    this.formError = '';
    this.showForm = true;
  }

  openEditForm(code: DiscountCode): void {
    this.editingId = code.id;
    this.formCode = code.code;
    this.formPercentage = code.percentage;
    this.formPartnerName = code.partnerName || '';
    this.formMinimumOrderAmount = code.minimumOrderAmount || null;
    this.formMaxTotalUses = code.maxTotalUses;
    this.formMaxUsesPerCustomer = code.maxUsesPerCustomer;
    this.formExpiresAt = code.expiresAt ? code.expiresAt.slice(0, 16) : '';
    this.formIsActive = code.isActive;
    this.formError = '';
    this.showForm = true;
  }

  closeForm(): void {
    this.showForm = false;
  }

  saveCode(): void {
    this.formError = '';

    if (!this.formCode.trim()) {
      this.formError = 'Code is required';
      return;
    }
    if (!this.formPercentage || this.formPercentage < 1 || this.formPercentage > 50) {
      this.formError = 'Percentage must be between 1 and 50';
      return;
    }

    this.saving = true;

    // Fields shared between create and update. `code` is intentionally omitted
    // from the update payload — it's immutable post-creation, and the backend
    // ValidationPipe runs with `forbidNonWhitelisted: true`, so sending an
    // unknown property would 400 with "property code should not exist".
    const sharedPayload = {
      percentage: this.formPercentage,
      partnerName: this.formPartnerName.trim() || null,
      minimumOrderAmount: this.formMinimumOrderAmount || 0,
      maxTotalUses: this.formMaxTotalUses || null,
      maxUsesPerCustomer: this.formMaxUsesPerCustomer || 1,
      expiresAt: this.formExpiresAt || null,
      isActive: this.formIsActive,
    };

    if (this.editingId) {
      this.http.patch<DiscountCode>(`${this.apiUrl}/discount-codes/${this.editingId}`, sharedPayload).subscribe({
        next: () => {
          this.saving = false;
          this.showForm = false;
          this.loadCodes();
        },
        error: (err) => {
          this.saving = false;
          this.formError = err.error?.message || 'Failed to update discount code';
        }
      });
    } else {
      const createPayload = {
        code: this.formCode.trim().toUpperCase(),
        ...sharedPayload,
      };
      this.http.post<DiscountCode>(`${this.apiUrl}/discount-codes`, createPayload).subscribe({
        next: () => {
          this.saving = false;
          this.showForm = false;
          this.loadCodes();
        },
        error: (err) => {
          this.saving = false;
          this.formError = err.error?.message || 'Failed to create discount code';
        }
      });
    }
  }

  confirmDelete(code: DiscountCode): void {
    this.codeToDelete = code;
    this.showDeleteModal = true;
  }

  cancelDelete(): void {
    this.showDeleteModal = false;
    this.codeToDelete = null;
  }

  deleteCode(): void {
    if (!this.codeToDelete) return;
    this.deleting = true;
    this.http.delete(`${this.apiUrl}/discount-codes/${this.codeToDelete.id}`).subscribe({
      next: () => {
        this.deleting = false;
        this.showDeleteModal = false;
        this.codeToDelete = null;
        this.loadCodes();
      },
      error: () => {
        this.deleting = false;
      }
    });
  }

  toggleActive(code: DiscountCode): void {
    this.http.patch<DiscountCode>(`${this.apiUrl}/discount-codes/${code.id}`, {
      isActive: !code.isActive
    }).subscribe({
      next: () => this.loadCodes()
    });
  }

  isExpired(code: DiscountCode): boolean {
    return !!code.expiresAt && new Date(code.expiresAt) < new Date();
  }
}
