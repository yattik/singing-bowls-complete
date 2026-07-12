import { Injectable } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { BehaviorSubject, Observable, tap, firstValueFrom } from 'rxjs';
import { Router } from '@angular/router';
import { environment } from '../../environments/environment';

export interface User {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  displayName?: string;
  photoURL?: string;
  isAdmin: boolean;
  emailVerified: boolean;
  createdAt: Date;
  authProvider: 'email' | 'google';
  lastLogin: Date;
  acceptsMarketing?: boolean;
  acceptedTerms?: boolean;
}

export interface AuthResponse {
  success: boolean;
  user: User;
  accessToken: string;
  refreshToken: string;
  message?: string;
}

export interface PendingRegistrationResponse {
  message: string;
  email: string;
  pendingRegistrationId?: string;
}

export interface OtpVerificationResponse {
  user: User;
  accessToken: string;
  refreshToken: string;
  message: string;
}

@Injectable({
  providedIn: 'root'
})
export class AuthService {
  private apiUrl = environment.apiUrl;
  private currentUserSubject = new BehaviorSubject<User | null>(null);
  public currentUser$ = this.currentUserSubject.asObservable();
  
  private isAuthenticatedSubject = new BehaviorSubject<boolean>(false);
  public isAuthenticated$ = this.isAuthenticatedSubject.asObservable();
  private isCheckingAuth = false;

  constructor(
    private http: HttpClient,
    private router: Router
  ) {
    // Initialization now handled by APP_INITIALIZER
  }

  // New method for APP_INITIALIZER - returns a Promise
  async initializeAuthState(): Promise<void> {
    const token = localStorage.getItem('accessToken');
    const storedUser = localStorage.getItem('currentUser');
    
    if (token && storedUser) {
      try {
        // Restore user from localStorage immediately
        const user = JSON.parse(storedUser);
        this.currentUserSubject.next(user);
        this.isAuthenticatedSubject.next(true);
        
        // Optionally verify with backend in background (don't await)
        this.verifyAuthInBackground();
      } catch (error) {
        console.error('Error parsing stored user:', error);
        this.clearAuthData();
      }
    } else if (token) {
      // Token exists but no stored user - fetch from API
      try {
        await this.checkAuthStatus();
      } catch (error) {
        console.error('Auth initialization failed:', error);
        this.clearAuthData();
      }
    } else {
      // No token, ensure authenticated is false
      this.isAuthenticatedSubject.next(false);
    }
  }

  // Background verification - doesn't block app startup
  // This runs non-intrusively to update user data
  private verifyAuthInBackground(): void {
    this.getCurrentUserFromAPI().subscribe({
      next: (user) => {
        // Update with fresh data from backend
        this.currentUserSubject.next(user);
        localStorage.setItem('currentUser', JSON.stringify(user));
      },
      error: (error: HttpErrorResponse) => {
        // Clear auth data for authentication errors (401, 403)
        // Keep cached user for network errors (0) or server errors (5xx)
        if (error.status === 401 || error.status === 403) {
          console.warn('Token invalid or expired, clearing auth data');
          this.clearAuthData();
        } else {
          console.warn('Background auth verification failed (network/server issue), keeping cached user:', error.status, error.message);
        }
      }
    });
  }

  private async checkAuthStatus(): Promise<void> {
    // Prevent multiple simultaneous auth checks
    if (this.isCheckingAuth) {
      return;
    }

    const token = localStorage.getItem('accessToken');
    if (token) {
      this.isCheckingAuth = true;
      // Optimistically set authenticated to true while checking
      this.isAuthenticatedSubject.next(true);
      
      try {
        const user = await firstValueFrom(this.getCurrentUserFromAPI());
        this.currentUserSubject.next(user);
        this.isAuthenticatedSubject.next(true);
        localStorage.setItem('currentUser', JSON.stringify(user));
        this.isCheckingAuth = false;
      } catch (error: any) {
        this.isCheckingAuth = false;
        // Only clear auth data if we get a 401 or 403 (unauthorized/forbidden)
        if (error.status === 401 || error.status === 403) {
          this.clearAuthData();
          throw error;
        } else {
          // For other errors (network, 500, etc.), keep the tokens
          console.warn('Auth check failed, but keeping tokens:', error.status, error.message);
          this.isAuthenticatedSubject.next(true);
        }
      }
    } else {
      // No token, ensure authenticated is false
      this.isAuthenticatedSubject.next(false);
    }
  }

  private getCurrentUserFromAPI(): Observable<User> {
    return this.http.get<User>(`${this.apiUrl}/users/me`);
  }

  register(data: {
    email: string;
    password: string;
    confirmPassword: string;
    firstName: string;
    lastName: string;
    captchaToken: string;
    acceptedTerms: boolean;
    acceptsMarketing?: boolean;
    language?: string;
  }): Observable<PendingRegistrationResponse> {
    return this.http.post<PendingRegistrationResponse>(`${this.apiUrl}/auth/register`, data);
  }

  verifyOtp(email: string, otp: string): Observable<OtpVerificationResponse> {
    return this.http.post<OtpVerificationResponse>(`${this.apiUrl}/auth/verify-email`, { email, otp }).pipe(
      tap(response => {
        if (response.accessToken) {
          this.handleAuthSuccess({
            success: true,
            user: response.user,
            accessToken: response.accessToken,
            refreshToken: response.refreshToken,
            message: response.message
          });
        }
      })
    );
  }

  resendOtp(email: string): Observable<{message: string}> {
    return this.http.post<{message: string}>(`${this.apiUrl}/auth/resend-verification-otp`, { email });
  }

  login(email: string, password: string): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${this.apiUrl}/auth/login`, { email, password }).pipe(
      tap(response => {
        // Backend returns direct response, not wrapped in { success, data }
        this.handleAuthSuccess(response);
      })
    );
  }

  googleLogin(
    idToken: string,
    consent?: { acceptedTerms?: boolean; acceptsMarketing?: boolean; language?: string }
  ): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${this.apiUrl}/auth/google`, { idToken, ...consent }).pipe(
      tap(response => this.handleAuthSuccess(response))
    );
  }

  logout(): void {
    const refreshToken = localStorage.getItem('refreshToken');
    if (refreshToken) {
      this.http.post(`${this.apiUrl}/auth/logout`, { refreshToken }).subscribe();
    }
    
    this.clearAuthData();
    this.router.navigate(['/signin']);
  }

  private clearAuthData(): void {
    localStorage.removeItem('accessToken');
    localStorage.removeItem('refreshToken');
    localStorage.removeItem('currentUser');
    this.currentUserSubject.next(null);
    this.isAuthenticatedSubject.next(false);
  }

  forgotPassword(email: string): Observable<{message: string}> {
    return this.http.post<{message: string}>(`${this.apiUrl}/auth/forgot-password`, { email });
  }

  resetPassword(email: string, otp: string, password: string, confirmPassword: string): Observable<{message: string}> {
    return this.http.post<{message: string}>(`${this.apiUrl}/auth/reset-password`, {
      email,
      otp,
      password,
      confirmPassword
    });
  }

  refreshToken(): Observable<{ accessToken: string; refreshToken: string }> {
    const refreshToken = localStorage.getItem('refreshToken');
    return this.http.post<{ accessToken: string; refreshToken: string }>(
      `${this.apiUrl}/auth/refresh`,
      { refreshToken }
    ).pipe(
      tap(tokens => {
        localStorage.setItem('accessToken', tokens.accessToken);
        if (tokens.refreshToken) {
          localStorage.setItem('refreshToken', tokens.refreshToken);
        }
      })
    );
  }

  getCurrentUser(): User | null {
    return this.currentUserSubject.value;
  }

  isAuthenticated(): boolean {
    return !!localStorage.getItem('accessToken');
  }

  isAdmin(): boolean {
    return this.currentUserSubject.value?.isAdmin || false;
  }

  private handleAuthSuccess(response: AuthResponse): void {
    localStorage.setItem('accessToken', response.accessToken);
    localStorage.setItem('refreshToken', response.refreshToken);
    localStorage.setItem('currentUser', JSON.stringify(response.user));
    this.currentUserSubject.next(response.user);
    this.isAuthenticatedSubject.next(true);
  }
}
