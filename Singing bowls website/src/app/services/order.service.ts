import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

export interface OrderItem {
  productId: string;
  quantity: number;
}

export interface ShippingAddress {
  fullName: string;
  email: string;
  phone?: string;
  addressLine1: string;
  addressLine2?: string;
  city: string;
  state?: string;
  postalCode: string;
  country: string;
}

export interface CreateOrderData {
  items: OrderItem[];
  // 'pickup' = collect in store (Cucq, by appointment, no postage); omitted or
  // 'delivery' = ship to the address below. For pickup the address fields may
  // be omitted — the backend snapshots the store address.
  deliveryMethod?: 'delivery' | 'pickup';
  shippingFullName: string;
  shippingEmail: string;
  shippingPhone?: string;
  shippingAddressLine1?: string;
  shippingAddressLine2?: string;
  shippingCity?: string;
  shippingState?: string;
  shippingPostalCode?: string;
  shippingCountry?: string;
  billingFullName?: string;
  billingEmail?: string;
  billingPhone?: string;
  billingAddressLine1?: string;
  billingAddressLine2?: string;
  billingCity?: string;
  billingState?: string;
  billingPostalCode?: string;
  billingCountry?: string;
  customerNotes?: string;
  discountCode?: string;
  storeCreditAmount?: number;
}

export interface Order {
  id: string;
  orderNumber: string;
  status: string;
  deliveryMethod?: 'delivery' | 'pickup';
  subtotal: number;
  shippingCost: number;
  tax: number;
  discount: number;
  total: number;
  currency: string;
  storeCreditApplied?: number;
  items?: any[];
  shippingFullName: string;
  shippingEmail: string;
  shippingAddressLine1: string;
  shippingCity: string;
  shippingPostalCode: string;
  shippingCountry: string;
  trackingNumber?: string;
  carrier?: string;
  estimatedDelivery?: Date;
  createdAt: Date;
  updatedAt: Date;
}

@Injectable({
  providedIn: 'root'
})
export class OrderService {
  private apiUrl = environment.apiUrl;

  constructor(private http: HttpClient) {}

  createOrder(orderData: CreateOrderData): Observable<Order> {
    return this.http.post<Order>(`${this.apiUrl}/orders`, orderData);
  }

  getOrders(): Observable<Order[]> {
    return this.http.get<Order[]>(`${this.apiUrl}/orders`);
  }

  getOrderById(orderId: string): Observable<Order> {
    return this.http.get<Order>(`${this.apiUrl}/orders/${orderId}`);
  }

  cancelOrder(orderId: string): Observable<Order> {
    return this.http.patch<Order>(`${this.apiUrl}/orders/${orderId}/cancel`, {});
  }

  /** Finalize an order fully covered by store credit (nothing to pay). */
  completeFreeOrder(orderId: string): Observable<Order> {
    return this.http.post<Order>(`${this.apiUrl}/orders/${orderId}/complete-free`, {});
  }

  verifyPayment(paymentIntentId: string): Observable<{
    status: string;
    providerStatus?: string;
    orderStatus?: string | null;
    orderId: string | null;
    orderNumber: string | null;
  }> {
    return this.http.post<{
      status: string;
      providerStatus?: string;
      orderStatus?: string | null;
      orderId: string | null;
      orderNumber: string | null;
    }>(
      `${this.apiUrl}/payments/verify-intent`,
      { paymentIntentId }
    );
  }
}
