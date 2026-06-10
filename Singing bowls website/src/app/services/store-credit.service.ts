import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

export interface StoreCreditTransaction {
  id: string;
  type: 'credit' | 'debit';
  amount: number;
  reason: 'return_refund' | 'admin_adjustment' | 'order_payment' | 'order_release';
  balanceAfter: number;
  currency: string;
  orderId: string | null;
  note: string | null;
  createdAt: string;
}

export interface StoreCreditSummary {
  balance: number;
  currency: string;
  transactions: StoreCreditTransaction[];
}

export interface IssueStoreCreditPayload {
  userId: string;
  amount: number;
  orderId?: string;
  note?: string;
}

@Injectable({
  providedIn: 'root'
})
export class StoreCreditService {
  private apiUrl = environment.apiUrl;

  constructor(private http: HttpClient) {}

  /** Current user's store-credit balance and transaction history. */
  getMine(): Observable<StoreCreditSummary> {
    return this.http.get<StoreCreditSummary>(`${this.apiUrl}/store-credit/me`);
  }

  /** Admin: issue store credit to a customer (e.g. for a returned item). */
  issueCredit(payload: IssueStoreCreditPayload): Observable<{ balance: number; transaction: StoreCreditTransaction }> {
    return this.http.post<{ balance: number; transaction: StoreCreditTransaction }>(
      `${this.apiUrl}/store-credit/issue`,
      payload
    );
  }
}
