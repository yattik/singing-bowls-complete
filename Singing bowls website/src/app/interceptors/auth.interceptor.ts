import { Injectable } from '@angular/core';
import {
  HttpRequest,
  HttpHandler,
  HttpEvent,
  HttpInterceptor,
  HttpErrorResponse
} from '@angular/common/http';
import { Observable, throwError, BehaviorSubject } from 'rxjs';
import { catchError, filter, take, switchMap } from 'rxjs/operators';
import { Router } from '@angular/router';
import { AuthService } from '../services/auth.service';

@Injectable()
export class AuthInterceptor implements HttpInterceptor {
  private isRefreshing = false;
  private refreshTokenSubject: BehaviorSubject<any> = new BehaviorSubject<any>(null);

  constructor(
    private router: Router,
    private authService: AuthService
  ) {}

  intercept(request: HttpRequest<unknown>, next: HttpHandler): Observable<HttpEvent<unknown>> {
    // Get token from localStorage
    const token = localStorage.getItem('accessToken');

    // Keep request language in sync with the UI language switcher.
    const language = this.resolveLanguage();

    // Clone request and add headers
    if (token) {
      request = this.addTokenHeader(request, token, language);
    } else {
      request = request.clone({
        setHeaders: {
          'Accept-Language': language
        }
      });
    }

    return next.handle(request).pipe(
      catchError((error: HttpErrorResponse) => {
        if (error.status === 401 && !request.url.includes('/auth/')) {
          // Try to refresh token
          return this.handle401Error(request, next);
        }
        
        if (error.status === 401) {
          // Auth endpoint failed, clear tokens and redirect
          localStorage.removeItem('accessToken');
          localStorage.removeItem('refreshToken');
          localStorage.removeItem('currentUser');
          this.router.navigate(['/signin']);
        }
        
        return throwError(() => error);
      })
    );
  }

  private addTokenHeader(request: HttpRequest<any>, token: string, language: string) {
    return request.clone({
      setHeaders: {
        Authorization: `Bearer ${token}`,
        'Accept-Language': language
      }
    });
  }

  private handle401Error(request: HttpRequest<any>, next: HttpHandler): Observable<HttpEvent<any>> {
    if (!this.isRefreshing) {
      this.isRefreshing = true;
      this.refreshTokenSubject.next(null);

      const refreshToken = localStorage.getItem('refreshToken');

      if (refreshToken) {
        return this.authService.refreshToken().pipe(
          switchMap((tokens: any) => {
            this.isRefreshing = false;
            this.refreshTokenSubject.next(tokens.accessToken);

            const language = this.resolveLanguage();
            return next.handle(this.addTokenHeader(request, tokens.accessToken, language));
          }),
          catchError((err) => {
            this.isRefreshing = false;
            // Emit 'REFRESH_FAILED' to unblock any other requests waiting on this subject.
            // Without this, concurrent requests that hit 401 while a refresh is in progress
            // would wait forever since the subject never emits a non-null value.
            this.refreshTokenSubject.next('REFRESH_FAILED' as any);
            localStorage.removeItem('accessToken');
            localStorage.removeItem('refreshToken');
            localStorage.removeItem('currentUser');
            this.router.navigate(['/signin']);
            return throwError(() => err);
          })
        );
      } else {
        // No refresh token available, clear auth and redirect
        this.isRefreshing = false;
        this.refreshTokenSubject.next('REFRESH_FAILED' as any);
        localStorage.removeItem('accessToken');
        localStorage.removeItem('refreshToken');
        localStorage.removeItem('currentUser');
        this.router.navigate(['/signin']);
        return throwError(() => new Error('No refresh token available'));
      }
    }

    // Another refresh is already in progress — wait for the new token.
    // If 'REFRESH_FAILED' is emitted, propagate an auth error to the caller.
    return this.refreshTokenSubject.pipe(
      filter(token => token !== null),
      take(1),
      switchMap((token) => {
        if (token === 'REFRESH_FAILED') {
          return throwError(() => new Error('Session expired'));
        }
        const language = this.resolveLanguage();
        return next.handle(this.addTokenHeader(request, token, language));
      })
    );
  }

  private resolveLanguage(): string {
    const raw =
      localStorage.getItem('lang') ||
      localStorage.getItem('language') ||
      navigator.language ||
      'en';
    const normalized = raw.toLowerCase();
    return normalized.startsWith('fr') ? 'fr' : 'en';
  }
}
