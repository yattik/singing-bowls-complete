import { ApplicationConfig, provideZoneChangeDetection, APP_INITIALIZER, ErrorHandler } from '@angular/core';
import { provideRouter, withInMemoryScrolling } from '@angular/router';
import { provideHttpClient, withFetch, withInterceptorsFromDi, HTTP_INTERCEPTORS } from '@angular/common/http';
import { provideTranslateService } from '@ngx-translate/core';
import { provideTranslateHttpLoader } from '@ngx-translate/http-loader';
import { AuthInterceptor } from './interceptors/auth.interceptor';
import { AuthService } from './services/auth.service';
import { GlobalErrorHandler } from './core/global-error-handler';
import { APP_VERSION } from '../environments/version';
import { 
  SocialAuthServiceConfig, 
  GoogleLoginProvider, 
  SocialAuthService,
  SOCIAL_AUTH_CONFIG 
} from '@abacritt/angularx-social-login';
import { environment } from '../environments/environment';

import { routes } from './app.routes';

// Initialize auth service before app starts
export function initializeAuth(authService: AuthService) {
  return (): Promise<void> => {
    return authService.initializeAuthState();
  };
}

export const appConfig: ApplicationConfig = {
  providers: [
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideRouter(
      routes,
      withInMemoryScrolling({
        scrollPositionRestoration: 'top'
      })
    ),
    provideHttpClient(withFetch(), withInterceptorsFromDi()),
    {
      provide: HTTP_INTERCEPTORS,
      useClass: AuthInterceptor,
      multi: true
    },
    {
      provide: APP_INITIALIZER,
      useFactory: initializeAuth,
      deps: [AuthService],
      multi: true
    },
    {
      provide: SOCIAL_AUTH_CONFIG,
      useValue: {
        autoLogin: false,
        providers: [
          {
            id: GoogleLoginProvider.PROVIDER_ID,
            provider: new GoogleLoginProvider(
              environment.googleClientId,
              {
                oneTapEnabled: false,
                scopes: 'profile email'
              }
            )
          }
        ],
        onError: (err) => {
          console.error('Social auth error:', err);
        }
      } as SocialAuthServiceConfig,
    },
    SocialAuthService,
    { provide: ErrorHandler, useClass: GlobalErrorHandler },
    provideTranslateService({
      loader: provideTranslateHttpLoader({
        prefix: './assets/i18n/',
        // Cache-bust the (non-fingerprinted) translation files per build so a
        // freshly-loaded bundle never pairs with a stale cached JSON (which
        // renders raw keys like TRUST.SECURE_PAYMENT_TITLE).
        suffix: `.json?v=${APP_VERSION}`
      }),
      defaultLanguage: environment.defaultLanguage
    })
  ]
};
