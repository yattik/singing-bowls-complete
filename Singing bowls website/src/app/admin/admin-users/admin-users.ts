import { Component, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subject, Subscription, debounceTime } from 'rxjs';
import { AdminService, AdminUser, UserFilters } from '../services/admin.service';

@Component({
  selector: 'app-admin-users',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './admin-users.html',
  styleUrl: './admin-users.css'
})
export class AdminUsersComponent implements OnInit, OnDestroy {
  users: AdminUser[] = [];
  loading = true;

  // Filters
  search = '';

  // Pagination
  currentPage = 1;
  pageSize = 20;
  totalUsers = 0;
  totalPages = 0;

  // Copy newsletter emails
  copying = false;
  copyFeedback = '';
  copyFeedbackOk = true;
  private copyFeedbackTimer: any = null;

  private searchChanged$ = new Subject<void>();
  private subscriptions = new Subscription();

  constructor(private adminService: AdminService) {}

  ngOnInit(): void {
    this.loadUsers();
    this.subscriptions.add(
      this.searchChanged$.pipe(debounceTime(400)).subscribe(() => {
        this.currentPage = 1;
        this.loadUsers();
      })
    );
  }

  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
    this.searchChanged$.complete();
    if (this.copyFeedbackTimer) clearTimeout(this.copyFeedbackTimer);
  }

  loadUsers(): void {
    this.loading = true;
    const filters: UserFilters = {
      page: this.currentPage,
      limit: this.pageSize,
    };
    if (this.search.trim()) filters.search = this.search;

    this.subscriptions.add(
      this.adminService.getUsers(filters).subscribe({
        next: (res) => {
          this.users = res.data;
          this.totalUsers = res.pagination.total;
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

  clearSearch(): void {
    this.search = '';
    this.onSearchChange();
  }

  goToPage(page: number): void {
    if (page >= 1 && page <= this.totalPages) {
      this.currentPage = page;
      this.loadUsers();
    }
  }

  getPageNumbers(): number[] {
    const pages: number[] = [];
    const start = Math.max(1, this.currentPage - 2);
    const end = Math.min(this.totalPages, this.currentPage + 2);
    for (let i = start; i <= end; i++) pages.push(i);
    return pages;
  }

  fullName(user: AdminUser): string {
    const name = `${user.firstName || ''} ${user.lastName || ''}`.trim();
    return name || user.displayName || '—';
  }

  /**
   * Fetch every newsletter opt-in email (all pages, not just the current one)
   * and copy them to the clipboard, comma-separated, ready to paste into an
   * email client's To/BCC field.
   */
  copyNewsletterEmails(): void {
    if (this.copying) return;
    this.copying = true;
    this.setFeedback('', true);

    this.subscriptions.add(
      this.adminService.getMarketingEmails().subscribe({
        next: async (res) => {
          this.copying = false;
          const emails = res?.emails ?? [];
          if (emails.length === 0) {
            this.setFeedback('No newsletter opt-ins to copy yet.', false);
            return;
          }
          const ok = await this.copyToClipboard(emails.join(', '));
          this.setFeedback(
            ok
              ? `Copied ${emails.length} email${emails.length !== 1 ? 's' : ''} to clipboard`
              : 'Copy failed — your browser blocked clipboard access.',
            ok
          );
        },
        error: () => {
          this.copying = false;
          this.setFeedback('Could not load newsletter emails. Try again.', false);
        }
      })
    );
  }

  private setFeedback(message: string, ok: boolean): void {
    this.copyFeedback = message;
    this.copyFeedbackOk = ok;
    if (this.copyFeedbackTimer) clearTimeout(this.copyFeedbackTimer);
    if (message) {
      this.copyFeedbackTimer = setTimeout(() => (this.copyFeedback = ''), 5000);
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
