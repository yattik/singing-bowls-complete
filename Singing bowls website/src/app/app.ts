import { Component, OnDestroy, OnInit } from '@angular/core';
import { RouterOutlet, RouterModule } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { FormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { CartService } from './cart/cart';
import { AuthService, User } from './services/auth.service';
import { ToastComponent } from './shared/toast/toast';
import { VersionCheckService } from './services/version-check.service';
import { Subscription } from 'rxjs';
import { environment } from '../environments/environment';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, TranslateModule, RouterModule, FormsModule, CommonModule, ToastComponent],
  templateUrl: './app.html',
  styleUrl: './app.css'
})
export class App implements OnInit, OnDestroy {
  private readonly supportedLanguages = new Set(['en', 'fr']);
  private readonly defaultLanguage = this.normalizeToSupported(environment.defaultLanguage);
  currentLang: string;
  cartCount: number = 0;
  currentUser: User | null = null;
  isAuthenticated = false;
  showUserMenu = false;
  
  private cartSubscription: Subscription;
  private authSubscription: Subscription;

  constructor(
    private translate: TranslateService,
    public cartService: CartService,
    public authService: AuthService,
    private versionCheck: VersionCheckService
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
  
  ngOnInit() {
    // Detect new deployments and auto-refresh stale clients (production only).
    this.versionCheck.start();
  }

  ngOnDestroy() {
    if (this.cartSubscription) {
      this.cartSubscription.unsubscribe();
    }
    if (this.authSubscription) {
      this.authSubscription.unsubscribe();
    }
  }

  switchLanguage(lang: string) {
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

  onNavClick() {
    document.querySelectorAll('.dropdown').forEach(el => el.classList.add('dropdown-closing'));
    setTimeout(() => {
      document.querySelectorAll('.dropdown').forEach(el => el.classList.remove('dropdown-closing'));
    }, 200);
    this.showUserMenu = false;
  }
  
  toggleUserMenu() {
    this.showUserMenu = !this.showUserMenu;
  }
  
  getUserInitials(): string {
    if (this.currentUser) {
      return `${this.currentUser.firstName.charAt(0)}${this.currentUser.lastName.charAt(0)}`.toUpperCase();
    }
    return '';
  }
}
