import { inject } from '@angular/core';
import { Router, CanActivateFn } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { map, take, filter } from 'rxjs/operators';

export const authGuard: CanActivateFn = (route, state) => {
  const authService = inject(AuthService);
  const router = inject(Router);
  
  console.log('Auth guard: checking authentication status...');
  
  // If no token in localStorage, immediately reject
  if (!localStorage.getItem('accessToken')) {
    localStorage.setItem('redirectUrl', state.url);
    router.navigate(['/signin']);
    return false;
  }
  
  // Also check for stored user data for faster validation
  const storedUser = localStorage.getItem('currentUser');
  if (!storedUser) {
    console.log('Auth guard: no stored user data found');
  }
  
  console.log('Auth guard: token found, verifying...');
  
  // Wait for authentication state to be determined
  // The filter ensures we don't act on the initial false state
  // We wait for either true or for the auth check to complete
  return authService.isAuthenticated$.pipe(
    filter(isAuthenticated => isAuthenticated !== null),
    take(1),
    map(isAuthenticated => {
      if (isAuthenticated) {
        return true;
      }
      
      // Store the attempted URL for redirecting after login
      localStorage.setItem('redirectUrl', state.url);
      
      // Redirect to sign-in page
      router.navigate(['/signin']);
      return false;
    })
  );
};
