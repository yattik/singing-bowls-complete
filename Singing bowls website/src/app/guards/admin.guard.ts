import { inject } from '@angular/core';
import { Router, CanActivateFn } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { map, take, filter, catchError } from 'rxjs/operators';
import { of } from 'rxjs';

export const adminGuard: CanActivateFn = (route, state) => {
  const authService = inject(AuthService);
  const router = inject(Router);

  // Must have token
  if (!localStorage.getItem('accessToken')) {
    router.navigate(['/signin']);
    return false;
  }

  // Wait for the actual user data from authentication service
  // This ensures we verify against backend-validated data
  return authService.currentUser$.pipe(
    filter(user => user !== undefined),
    take(1),
    map(user => {
      // Only trust the isAdmin flag from the API-validated user object
      if (user?.isAdmin === true) {
        return true;
      }
      console.warn('Admin access denied: user is not an admin');
      router.navigate(['/']);
      return false;
    }),
    catchError(() => {
      router.navigate(['/signin']);
      return of(false);
    })
  );
};
