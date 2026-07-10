import { Component, OnInit, PLATFORM_ID, Inject } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../environments/environment';
import { AuthService } from '../services/auth.service';

declare const grecaptcha: any;

interface ContactForm {
  name: string;
  email: string;
  message: string;
}

@Component({
  selector: 'app-contact',
  imports: [CommonModule, FormsModule, TranslateModule, RouterModule],
  templateUrl: './contact.html',
  styleUrl: './contact.css'
})
export class Contact implements OnInit {
  form: ContactForm = {
    name: '',
    email: '',
    message: ''
  };

  isSubmitting = false;
  successMessage = '';
  errorMessage = '';

  // reCAPTCHA
  captchaToken = '';
  captchaError = '';
  private recaptchaWidgetId: number | null = null;

  constructor(
    private http: HttpClient,
    private translate: TranslateService,
    private route: ActivatedRoute,
    private authService: AuthService,
    @Inject(PLATFORM_ID) private platformId: Object
  ) {}

  ngOnInit(): void {
    if (isPlatformBrowser(this.platformId)) {
      this.initRecaptcha();
    }
    this.prefillFromQueryParams();
  }

  private prefillFromQueryParams(): void {
    const reason = this.route.snapshot.queryParamMap.get('reason');
    if (reason === 'product-request') {
      const subject = this.translate.instant('PRODUCTS.REQUEST_SUBJECT');
      const message = this.translate.instant('PRODUCTS.REQUEST_MESSAGE');
      this.form.message = `[${subject}]\n\n${message}`;

      // Pre-fill user info if authenticated
      this.authService.currentUser$.subscribe((user) => {
        if (user) {
          this.form.name = `${user.firstName || ''} ${user.lastName || ''}`.trim();
          this.form.email = user.email || '';
        }
      });
    }
  }

  private initRecaptcha(): void {
    // Wait for the reCAPTCHA script (loaded in index.html) to be ready.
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
    const container = document.getElementById('contact-recaptcha');
    // Only render into an empty host element to avoid a double render.
    if (!container || container.childElementCount > 0) {
      return;
    }
    this.captchaToken = '';
    this.recaptchaWidgetId = grecaptcha.render('contact-recaptcha', {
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

  private resetRecaptcha(): void {
    if (this.recaptchaWidgetId !== null && typeof grecaptcha !== 'undefined') {
      grecaptcha.reset(this.recaptchaWidgetId);
      this.captchaToken = '';
    }
  }

  onSubmit(): void {
    if (!this.form.name || !this.form.email || !this.form.message) {
      this.errorMessage = 'Please fill in all fields';
      return;
    }

    if (!this.captchaToken) {
      this.captchaError = this.translate.instant('CONTACT.CAPTCHA_REQUIRED');
      return;
    }

    this.isSubmitting = true;
    this.successMessage = '';
    this.errorMessage = '';
    this.captchaError = '';

    this.http
      .post(`${environment.apiUrl}/contact`, { ...this.form, captchaToken: this.captchaToken })
      .subscribe({
        next: () => {
          this.successMessage = 'Message sent successfully! We will get back to you soon.';
          this.form = { name: '', email: '', message: '' };
          this.isSubmitting = false;
          this.resetRecaptcha();
        },
        error: (error) => {
          console.error('Error sending message:', error);
          this.errorMessage = 'Failed to send message. Please try again or email us directly.';
          this.isSubmitting = false;
          this.resetRecaptcha();
        }
      });
  }
}
