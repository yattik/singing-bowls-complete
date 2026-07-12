import { Component, OnInit, ViewChild, PLATFORM_ID, Inject } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { AuthService } from '../services/auth.service';
import { CartService } from '../cart/cart';
import { UserCredentials, UserRegistration } from '../models/user.model';
import { OtpVerificationComponent } from '../otp-verification/otp-verification';
import { environment } from '../../environments/environment';

declare const google: any;
declare const grecaptcha: any;

@Component({
  selector: 'app-signin',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, TranslateModule, OtpVerificationComponent],
  templateUrl: './signin.html',
  styleUrls: ['./signin.css']
})
export class SignInComponent implements OnInit {
  @ViewChild(OtpVerificationComponent) otpComponent?: OtpVerificationComponent;
  
  mode: 'signin' | 'signup' | 'otp-verification' | 'forgot-password' | 'reset-password' = 'signin';
  pendingEmail: string = '';
  forgotPasswordEmail: string = '';
  showResetPasswordFields: boolean = false;
  newPassword: string = '';
  confirmNewPassword: string = '';
  resetOtp: string = '';
  
  // Sign in form
  signInCredentials: UserCredentials = {
    email: '',
    password: ''
  };

  // Sign up form
  signUpData: UserRegistration = {
    email: '',
    password: '',
    confirmPassword: '',
    firstName: '',
    lastName: '',
    acceptedTerms: false,
    acceptsMarketing: false
  };

  errorMessage = '';
  successMessage = '';
  termsError = '';
  isLoading = false;
  showPassword = false;
  showConfirmPassword = false;

  // reCAPTCHA
  captchaToken: string = '';
  captchaError: string = '';
  private recaptchaWidgetId: number | null = null;

  constructor(
    private authService: AuthService,
    private cartService: CartService,
    private router: Router,
    private translate: TranslateService,
    @Inject(PLATFORM_ID) private platformId: Object
  ) {}

  /** Current UI language normalized to a supported consent language ('en' | 'fr'). */
  private get consentLanguage(): 'en' | 'fr' {
    const lang = (this.translate.currentLang || this.translate.defaultLang || 'en').toLowerCase();
    return lang.startsWith('fr') ? 'fr' : 'en';
  }

  ngOnInit(): void {
    // Don't redirect here - let the auth guard handle redirects
    // This prevents infinite redirect loops when tokens are invalid
    
    // Initialize Google Sign-In
    if (isPlatformBrowser(this.platformId)) {
      this.loadGoogleSignIn();
      this.initRecaptcha();
    }
  }

  private initRecaptcha(): void {
    // Wait for reCAPTCHA script to load, then render when in signup mode
    const checkRecaptcha = () => {
      if (typeof grecaptcha !== 'undefined' && grecaptcha.render) {
        this.renderRecaptcha();
      } else {
        setTimeout(checkRecaptcha, 200);
      }
    };
    checkRecaptcha();
  }

  private renderRecaptcha(): void {
    if (typeof grecaptcha === 'undefined' || !grecaptcha.render) {
      return;
    }
    const container = document.getElementById('signup-recaptcha');
    // Only render into an empty host element. The host <div> is destroyed and
    // recreated by *ngIf every time we leave and return to signup mode (e.g.
    // cancelling OTP, or toggling signin<->signup), so a freshly recreated
    // element holds no widget even though recaptchaWidgetId may still point at
    // the previous, now-removed one. Keying off the live DOM avoids that stale
    // id while still preventing a double render into the same element.
    if (!container || container.childElementCount > 0) {
      return;
    }
    this.captchaToken = '';
    this.recaptchaWidgetId = grecaptcha.render('signup-recaptcha', {
      sitekey: environment.recaptchaSiteKey,
      callback: (token: string) => {
        this.captchaToken = token;
        this.captchaError = '';
      },
      'expired-callback': () => {
        this.captchaToken = '';
      }
    });
  }

  private loadGoogleSignIn(): void {
    // Load Google Identity Services script
    if (typeof google === 'undefined') {
      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.defer = true;
      script.onload = () => {
        this.initializeGoogleSignIn();
      };
      document.head.appendChild(script);
    } else {
      this.initializeGoogleSignIn();
    }
  }

  private initializeGoogleSignIn(): void {
    if (typeof google !== 'undefined' && google.accounts) {
      // Initialize for ID token with popup
      google.accounts.id.initialize({
        client_id: environment.googleClientId,
        callback: (response: any) => this.handleGoogleCallback(response),
        auto_select: false,
        ux_mode: 'popup', // Use popup mode
        context: 'signin',
      });
    }
  }

  private handleGoogleCallback(response: any): void {
    if (response.credential) {
      this.isLoading = true;
      this.errorMessage = '';

      // Pass consent only when signing UP (new account). For returning users
      // signing in, the backend ignores it.
      const consent = this.mode === 'signup'
        ? {
            acceptedTerms: this.signUpData.acceptedTerms === true,
            acceptsMarketing: this.signUpData.acceptsMarketing === true,
            language: this.consentLanguage
          }
        : undefined;

      this.authService.googleLogin(response.credential, consent).subscribe({
        next: (authResponse) => {
          this.isLoading = false;
          this.successMessage = 'Google login successful!';
          
          const redirectUrl = localStorage.getItem('redirectUrl') || '/';
          localStorage.removeItem('redirectUrl');
          
          // Merge guest cart with user cart
          this.cartService.mergeGuestCart().subscribe({
            next: () => {
              console.log('Cart merged successfully');
            },
            error: (err) => {
              console.warn('Cart merge failed, but continuing:', err);
            }
          });
          
          setTimeout(() => {
            this.router.navigate([redirectUrl]);
          }, 500);
        },
        error: (error: any) => {
          this.isLoading = false;
          this.errorMessage = error.error?.message || error.message || 'Google login failed. Please try again.';
        }
      });
    }
  }

  switchMode(mode: 'signin' | 'signup'): void {
    this.mode = mode;
    this.errorMessage = '';
    this.successMessage = '';
    this.captchaError = '';
    this.termsError = '';

    // Render reCAPTCHA when switching to signup mode
    if (mode === 'signup') {
      setTimeout(() => this.renderRecaptcha(), 100);
    }
  }

  togglePasswordVisibility(): void {
    this.showPassword = !this.showPassword;
  }

  toggleConfirmPasswordVisibility(): void {
    this.showConfirmPassword = !this.showConfirmPassword;
  }

  onSignIn(): void {
    this.errorMessage = '';
    this.successMessage = '';
    this.isLoading = true;

    this.authService.login(this.signInCredentials.email, this.signInCredentials.password).subscribe({
      next: (response: any) => {
        this.isLoading = false;
        // Backend returns { user, accessToken, refreshToken } directly
        if (response.accessToken) {
          this.successMessage = 'Login successful!';
          
          // Check for redirect URL
          const redirectUrl = localStorage.getItem('redirectUrl') || '/';
          localStorage.removeItem('redirectUrl');
          
          // Merge guest cart with user cart (don't block navigation)
          this.cartService.mergeGuestCart().subscribe({
            next: () => {
              console.log('Cart merged successfully');
            },
            error: (err) => {
              console.warn('Cart merge failed, but continuing:', err);
            }
          });
          
          // Navigate immediately after login
          setTimeout(() => {
            this.router.navigate([redirectUrl]);
          }, 300);
        }
      },
      error: (error: any) => {
        this.isLoading = false;
        this.errorMessage = error.error?.message || error.message || 'Login failed. Please try again.';
      }
    });
  }

  
  onSignUp(): void {
    this.errorMessage = '';
    this.successMessage = '';
    this.captchaError = '';
    this.termsError = '';

    // Terms & Conditions + Privacy acceptance is mandatory (GDPR / French law).
    if (!this.signUpData.acceptedTerms) {
      this.termsError = this.translate.instant('AUTH.ACCEPT_TERMS_REQUIRED');
      return;
    }

    // Validate reCAPTCHA
    if (!this.captchaToken) {
      this.captchaError = 'Please complete the CAPTCHA verification.';
      return;
    }

    this.isLoading = true;

    console.log('📝 Submitting registration for:', this.signUpData.email);

    this.authService.register({
      ...this.signUpData,
      captchaToken: this.captchaToken,
      acceptsMarketing: this.signUpData.acceptsMarketing === true,
      language: this.consentLanguage
    }).subscribe({
      next: (response) => {
        console.log('✅ Registration API response:', response);
        console.log('📧 Email from response:', response.email);
        
        if (response.email) {
          this.pendingEmail = response.email;
          // Clear messages before showing OTP screen
          this.errorMessage = '';
          this.successMessage = '';
          this.isLoading = false;
          this.mode = 'otp-verification';
          console.log('🔐 Switched to OTP verification mode');
          console.log('📧 OTP sent to:', this.pendingEmail);
          console.log('✉️ Check your email for the verification code');
        } else {
          console.error('❌ Registration response missing email:', response);
          this.errorMessage = 'Registration failed. Invalid response from server.';
        }
      },
      error: (error: any) => {
        console.error('❌ Registration error:', error);
        console.error('Error details:', error.error);
        this.isLoading = false;
        this.errorMessage = error.error?.message || error.message || 'Registration failed. Please try again.';
        // Reset reCAPTCHA so user can try again
        this.resetRecaptcha();
      }
    });
  }

  private resetRecaptcha(): void {
    if (this.recaptchaWidgetId !== null && typeof grecaptcha !== 'undefined') {
      grecaptcha.reset(this.recaptchaWidgetId);
      this.captchaToken = '';
    }
  }

  onOtpVerified(otp: string): void {
    console.log('🔍 Verifying OTP:', otp, 'for email:', this.pendingEmail);
    
    this.authService.verifyOtp(this.pendingEmail, otp).subscribe({
      next: (response) => {
        console.log('✅ OTP verification response:', response);
        
        if (response.accessToken) {
          // Show success in OTP component
          this.otpComponent?.setSuccess('✓ Registration successful! Logging you in...');
          console.log('🎉 User registered and logged in');
          
          // Merge guest cart with user cart
          this.cartService.mergeGuestCart().subscribe({
            next: () => {
              console.log('🛒 Cart merged successfully');
              setTimeout(() => {
                console.log('➡️ Redirecting to account page');
                this.router.navigate(['/account']);
              }, 2000);
            },
            error: (err) => {
              console.warn('⚠️ Cart merge failed but continuing:', err);
              setTimeout(() => {
                this.router.navigate(['/account']);
              }, 2000);
            }
          });
        } else {
          console.error('❌ Verification succeeded but no token received');
          this.otpComponent?.setError('Verification incomplete. Please try again.');
          this.otpComponent?.resetVerifyingState();
        }
      },
      error: (error: any) => {
        console.error('❌ OTP verification error:', error);
        const errorMsg = error.error?.message || error.message || 'Invalid OTP. Please try again.';
        this.otpComponent?.setError(errorMsg);
        this.otpComponent?.resetVerifyingState();
      }
    });
  }

  onResendOtp(): void {
    this.authService.resendOtp(this.pendingEmail).subscribe({
      next: (response) => {
        // Backend returns { message } directly
        this.successMessage = response.message || 'Verification code resent to your email.';
        setTimeout(() => this.successMessage = '', 3000);
      },
      error: (error: any) => {
        this.errorMessage = error.error?.message || 'Failed to resend code. Please try again.';
      }
    });
  }

  // Resend during the *password reset* flow. This must re-request a password
  // reset (which regenerates the account's passwordResetOtp) rather than the
  // registration verification OTP — otherwise the resent code targets the
  // pending-registration table and never matches /auth/reset-password.
  onResendResetOtp(): void {
    if (!this.pendingEmail) {
      return;
    }
    this.authService.forgotPassword(this.pendingEmail).subscribe({
      next: (response) => {
        // Backend returns { message } directly
        this.successMessage = response.message || 'Password reset code resent to your email.';
        setTimeout(() => this.successMessage = '', 3000);
      },
      error: (error: any) => {
        this.errorMessage = error.error?.message || 'Failed to resend code. Please try again.';
      }
    });
  }

  onCancelOtp(): void {
    this.mode = 'signup';
    this.pendingEmail = '';
    this.errorMessage = '';
    this.successMessage = '';
    this.captchaError = '';
    this.isLoading = false;
    // Reset form to allow re-registration. Consent is intentionally reset to
    // false so the user must actively re-accept the terms (GDPR / French law).
    this.signUpData = {
      email: this.signUpData.email, // Keep email for convenience
      password: '',
      confirmPassword: '',
      firstName: this.signUpData.firstName,
      lastName: this.signUpData.lastName,
      acceptedTerms: false,
      acceptsMarketing: false
    };
    this.termsError = '';
    // The signup form (and its reCAPTCHA host element) was destroyed when we
    // switched to the OTP screen. Re-render the widget once Angular recreates
    // the host element on the next change-detection pass.
    setTimeout(() => this.renderRecaptcha(), 100);
  }

  showForgotPassword(): void {
    this.mode = 'forgot-password';
    this.errorMessage = '';
    this.successMessage = '';
  }

  onForgotPassword(): void {
    if (!this.forgotPasswordEmail) {
      this.errorMessage = 'Please enter your email address';
      return;
    }

    this.isLoading = true;
    this.authService.forgotPassword(this.forgotPasswordEmail).subscribe({
      next: (response) => {
        this.isLoading = false;
        // Backend returns { message } directly
        this.pendingEmail = this.forgotPasswordEmail;
        this.successMessage = response.message || 'Password reset code sent to your email.';
        this.mode = 'reset-password';
      },
      error: (error: any) => {
        this.isLoading = false;
        this.errorMessage = error.error?.message || 'Failed to send reset code. Please try again.';
      }
    });
  }

  onResetPasswordOtpVerified(otp: string): void {
    // Store OTP temporarily for password reset
    this.resetOtp = otp;
    
    // Show success in OTP component first
    this.otpComponent?.setSuccess('✓ Code verified!');
    
    // Then show password input fields after a brief delay
    setTimeout(() => {
      this.showResetPasswordFields = true;
      this.successMessage = 'Please enter your new password.';
    }, 1000);
  }

  onResetPasswordSubmit(): void {
    if (this.newPassword !== this.confirmNewPassword) {
      this.errorMessage = 'Passwords do not match';
      return;
    }

    if (this.newPassword.length < 8) {
      this.errorMessage = 'Password must be at least 8 characters';
      return;
    }

    this.isLoading = true;
    
    this.authService.resetPassword(this.pendingEmail, this.resetOtp, this.newPassword, this.confirmNewPassword).subscribe({
      next: (response) => {
        this.isLoading = false;
        // Backend returns { message } directly
        this.successMessage = response.message || 'Password reset successfully! You can now sign in with your new password.';
        setTimeout(() => {
          this.mode = 'signin';
          this.signInCredentials.email = this.pendingEmail;
          this.pendingEmail = '';
          this.forgotPasswordEmail = '';
        }, 2000);
      },
      error: (error: any) => {
        this.isLoading = false;
        this.errorMessage = error.error?.message || 'Failed to reset password. Please try again.';
      }
    });
  }

  cancelResetPassword(): void {
    this.mode = 'signin';
    this.pendingEmail = '';
    this.forgotPasswordEmail = '';
    this.errorMessage = '';
    this.successMessage = '';
    this.resetOtp = '';
    this.showResetPasswordFields = false;
    this.newPassword = '';
    this.confirmNewPassword = '';
  }

  onGoogleSignIn(): void {
    this.errorMessage = '';
    this.successMessage = '';
    this.termsError = '';

    // When signing UP with Google, Terms & Privacy acceptance is mandatory too.
    if (this.mode === 'signup' && !this.signUpData.acceptedTerms) {
      this.termsError = this.translate.instant('AUTH.ACCEPT_TERMS_REQUIRED');
      return;
    }

    if (typeof google !== 'undefined' && google.accounts) {
      // Use renderButton to create a proper popup experience
      // Create a temporary container for the button
      const buttonContainer = document.createElement('div');
      buttonContainer.style.position = 'absolute';
      buttonContainer.style.left = '-9999px';
      document.body.appendChild(buttonContainer);
      
      // Render Google button which handles popup properly
      google.accounts.id.renderButton(buttonContainer, {
        type: 'standard',
        size: 'large',
        text: 'signin_with',
        width: 250
      });
      
      // Trigger click on the button
      setTimeout(() => {
        const googleButton = buttonContainer.querySelector('div[role="button"]') as HTMLElement;
        if (googleButton) {
          googleButton.click();
        }
        // Clean up after a delay
        setTimeout(() => {
          document.body.removeChild(buttonContainer);
        }, 1000);
      }, 100);
    } else {
      this.errorMessage = 'Google Sign-In is not loaded yet. Please try again.';
      // Try to reload Google Sign-In
      this.loadGoogleSignIn();
    }
  }

}
