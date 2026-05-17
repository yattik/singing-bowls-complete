import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { environment } from '../../environments/environment';
import { loadStripe, Stripe } from '@stripe/stripe-js';

@Injectable({
  providedIn: 'root'
})
export class PaymentService {
  private apiUrl = environment.apiUrl;
  private stripePromise: Promise<Stripe | null>;

  constructor(private http: HttpClient) {
    this.stripePromise = loadStripe(environment.stripePublishableKey);
  }

  createPaymentIntent(orderId: string): Observable<{ clientSecret: string; paymentIntentId: string }> {
    return this.http.post<{success: boolean, data: { clientSecret: string; paymentIntentId: string }}>(
      `${this.apiUrl}/payments/create-intent`,
      { orderId }
    ).pipe(
      map(response => response.data)
    );
  }

  async getStripe(): Promise<Stripe | null> {
    return this.stripePromise;
  }
}
