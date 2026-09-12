import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { AdminService, RestockRequestGroup } from '../services/admin.service';

@Component({
  selector: 'app-admin-restock-requests',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './admin-restock-requests.html',
  styleUrl: './admin-restock-requests.css'
})
export class AdminRestockRequestsComponent implements OnInit {
  groups: RestockRequestGroup[] = [];
  totalProducts = 0;
  totalWaiters = 0;
  loading = true;

  /** productId whose "copied" feedback is currently showing. */
  copiedProductId: string | null = null;
  private copyTimer: any = null;

  constructor(private adminService: AdminService) {}

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading = true;
    this.adminService.getRestockRequests().subscribe({
      next: (res) => {
        this.groups = res.products;
        this.totalProducts = res.totalProducts;
        this.totalWaiters = res.totalWaiters;
        this.loading = false;
      },
      error: () => { this.loading = false; }
    });
  }

  /** Comma-separated waiter emails for one product (for the mailto / copy button). */
  emailsFor(group: RestockRequestGroup): string {
    return group.requests.map(r => r.email).join(', ');
  }

  /**
   * Copy this product's waiter emails so the admin can paste them into a mail
   * client and notify them personally (we deliberately don't auto-email).
   */
  async copyEmails(group: RestockRequestGroup): Promise<void> {
    const ok = await this.copyToClipboard(this.emailsFor(group));
    if (this.copyTimer) clearTimeout(this.copyTimer);
    if (ok) {
      this.copiedProductId = group.productId;
      this.copyTimer = setTimeout(() => (this.copiedProductId = null), 3000);
    }
  }

  /** Clipboard write with a legacy execCommand fallback for non-secure contexts. */
  private async copyToClipboard(text: string): Promise<boolean> {
    try {
      if (navigator.clipboard && (window as any).isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // fall through to the legacy path below
    }
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.top = '-1000px';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(textarea);
      return ok;
    } catch {
      return false;
    }
  }
}
