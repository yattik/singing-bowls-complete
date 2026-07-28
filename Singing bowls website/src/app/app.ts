import { Component, ElementRef, HostListener, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { NavigationEnd, Router, RouterModule, RouterOutlet } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { FormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { CartService } from './cart/cart';
import { AuthService, User } from './services/auth.service';
import { ToastComponent } from './shared/toast/toast';
import { VersionCheckService } from './services/version-check.service';
import { buildNavCategories, NavCategory } from './products/product-catalog';
import { Subscription } from 'rxjs';
import { environment } from '../environments/environment';

@Component({
  selector: 'app-root',
  imports: [
    RouterOutlet,
    TranslateModule,
    RouterModule,
    FormsModule,
    CommonModule,
    ToastComponent
  ],
  templateUrl: './app.html',
  styleUrl: './app.css'
})
export class App implements OnInit, OnDestroy {
  @ViewChild('mobileMenuTrigger')
  private mobileMenuTrigger?: ElementRef<HTMLButtonElement>;

  @ViewChild('mobileMenuPanel')
  private mobileMenuPanel?: ElementRef<HTMLElement>;

  private readonly supportedLanguages = new Set(['en', 'fr']);
  private readonly defaultLanguage = this.normalizeToSupported(environment.defaultLanguage);
  currentLang: string;
  cartCount: number = 0;
  currentUser: User | null = null;
  isAuthenticated = false;
  isAdminRoute = false;
  showUserMenu = false;
  showMobileMenu = false;

  /** Category menu (4 categories + their public sub-categories) for the header and drawer. */
  readonly navCategories: NavCategory[] = buildNavCategories();

  private cartSubscription: Subscription;
  private authSubscription: Subscription;
  private routerSubscription?: Subscription;

  constructor(
    private translate: TranslateService,
    public cartService: CartService,
    public authService: AuthService,
    private versionCheck: VersionCheckService,
    private router: Router
  ) {
    const saved = localStorage.getItem('lang') as string | null;
    const initial = this.normalizeLanguage(saved || navigator.language || this.defaultLanguage);
    translate.setDefaultLang(this.defaultLanguage);
    translate.use(initial);
    this.currentLang = initial;

    // Subscribe to cart changes
    this.cartCount = this.cartService.getItemCount();
    this.cartSubscription = this.cartService.cartItems$.subscribe(() => {
      this.cartCount = this.cartService.getItemCount();
    });

    // Subscribe to auth changes
    this.authSubscription = this.authService.currentUser$.subscribe(user => {
      this.currentUser = user;
      this.isAuthenticated = !!user;
    });
  }

  ngOnInit(): void {
    // Detect new deployments and auto-refresh stale clients (production only).
    this.versionCheck.start();

    // Never carry an open mobile drawer into a newly activated route.
    this.routerSubscription = this.router.events.subscribe(event => {
      if (event instanceof NavigationEnd) {
        const routePath = event.urlAfterRedirects.split(/[?#]/)[0];
        this.isAdminRoute = routePath === '/admin' || routePath.startsWith('/admin/');
        this.closeMobileMenu();
      }
    });
  }

  ngOnDestroy(): void {
    this.setMobileMenuEnvironment(false);
    this.cartSubscription.unsubscribe();
    this.authSubscription.unsubscribe();
    this.routerSubscription?.unsubscribe();
  }

  toggleMobileMenu(): void {
    if (this.showMobileMenu) {
      this.closeMobileMenu();
      return;
    }

    // Only one mobile overlay may be active at once.
    document
      .querySelector<HTMLButtonElement>('.filters.filters-open .close-filters')
      ?.click();

    this.showMobileMenu = true;
    this.showUserMenu = false;
    this.setMobileMenuEnvironment(true);
    setTimeout(() => this.focusMobileMenuStart());
  }

  closeMobileMenu(restoreFocus = true): void {
    const wasOpen = this.showMobileMenu;
    this.showMobileMenu = false;
    this.setMobileMenuEnvironment(false);

    if (wasOpen && restoreFocus) {
      setTimeout(() => this.mobileMenuTrigger?.nativeElement.focus());
    }
  }

  private setMobileMenuEnvironment(isOpen: boolean): void {
    document.body.classList.toggle('mobile-menu-open', isOpen);

    const backgroundSelector = [
      '.mobile-menu-toggle',
      '.top-info-bar',
      '.brand-area',
      '.nav-menu',
      '.nav-right',
      'main',
      '.site-footer',
      'app-toast'
    ].join(',');

    document.querySelectorAll<HTMLElement>(backgroundSelector).forEach(element => {
      element.toggleAttribute('inert', isOpen);
    });
  }

  @HostListener('document:keydown', ['$event'])
  onDocumentKeydown(event: KeyboardEvent): void {
    if (!this.showMobileMenu) {
      return;
    }

    if (event.key === 'Escape') {
      event.preventDefault();
      this.closeMobileMenu();
      return;
    }

    if (event.key !== 'Tab') {
      return;
    }

    const panel = this.mobileMenuPanel?.nativeElement;
    const focusable = this.getMobileMenuFocusableElements();
    if (!panel || focusable.length === 0) {
      return;
    }

    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement;

    if (!panel.contains(active)) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
      return;
    }

    if (event.shiftKey && active === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  @HostListener('window:resize')
  onWindowResize(): void {
    if (window.innerWidth > 920 && this.showMobileMenu) {
      this.closeMobileMenu(false);
      setTimeout(() => document.querySelector<HTMLElement>('.brand')?.focus());
    }
  }

  switchLanguage(lang: string): void {
    const safeLang = this.normalizeLanguage(lang);
    localStorage.setItem('lang', safeLang);
    localStorage.setItem('language', safeLang); // keep legacy key in sync for older consumers
    this.translate.use(safeLang);
    this.currentLang = safeLang;
  }

  private normalizeLanguage(lang: string): string {
    const normalized = lang.toLowerCase();
    if (normalized.startsWith('fr')) {
      return 'fr';
    }

    return this.supportedLanguages.has(normalized) ? normalized : this.defaultLanguage;
  }

  private normalizeToSupported(lang: string): string {
    const normalized = (lang || '').toLowerCase();
    if (normalized.startsWith('fr')) {
      return 'fr';
    }

    return this.supportedLanguages.has(normalized) ? normalized : 'en';
  }

  private focusMobileMenuStart(): void {
    if (!this.showMobileMenu) {
      return;
    }

    this.getMobileMenuFocusableElements()[0]?.focus();
  }

  private getMobileMenuFocusableElements(): HTMLElement[] {
    const panel = this.mobileMenuPanel?.nativeElement;
    if (!panel) {
      return [];
    }

    const selector = [
      'a[href]',
      'button:not([disabled])',
      'input:not([disabled])',
      'select:not([disabled])',
      'textarea:not([disabled])',
      '[tabindex]:not([tabindex="-1"])'
    ].join(',');

    return Array.from(panel.querySelectorAll<HTMLElement>(selector)).filter(
      element => element.getClientRects().length > 0
    );
  }

  onNavClick(): void {
    document.querySelectorAll('.dropdown').forEach(el => el.classList.add('dropdown-closing'));
    setTimeout(() => {
      document.querySelectorAll('.dropdown').forEach(el => el.classList.remove('dropdown-closing'));
    }, 200);
    this.showUserMenu = false;
  }

  toggleUserMenu(): void {
    this.showUserMenu = !this.showUserMenu;
    if (this.showUserMenu) {
      this.closeMobileMenu(false);
    }
  }

  getUserInitials(): string {
    if (this.currentUser) {
      return `${this.currentUser.firstName.charAt(0)}${this.currentUser.lastName.charAt(0)}`.toUpperCase();
    }
    return '';
  }
}
