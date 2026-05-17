import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { environment } from '../../environments/environment';
import { User } from './auth.service';

export interface UserAddress {
  id?: string;
  fullName: string;
  addressLine1: string;
  addressLine2?: string;
  city: string;
  state?: string;
  postalCode: string;
  country: string;
  phone?: string;
  isDefault: boolean;
}

@Injectable({
  providedIn: 'root'
})
export class UserService {
  private apiUrl = environment.apiUrl;

  constructor(private http: HttpClient) {}

  getProfile(): Observable<User> {
    return this.http.get<{success: boolean, data: User}>(`${this.apiUrl}/users/me`).pipe(
      map(response => response.data)
    );
  }

  updateProfile(data: Partial<User>): Observable<User> {
    return this.http.patch<{success: boolean, data: User}>(`${this.apiUrl}/users/me`, data).pipe(
      map(response => response.data)
    );
  }

  getAddresses(): Observable<UserAddress[]> {
    return this.http.get<{success: boolean, data: {addresses: UserAddress[]}}>(`${this.apiUrl}/users/me/addresses`).pipe(
      map(response => response.data.addresses)
    );
  }

  createAddress(address: UserAddress): Observable<UserAddress> {
    return this.http.post<{success: boolean, data: {address: UserAddress}}>(`${this.apiUrl}/users/me/addresses`, address).pipe(
      map(response => response.data.address)
    );
  }

  updateAddress(addressId: string, address: Partial<UserAddress>): Observable<UserAddress> {
    return this.http.patch<{success: boolean, data: {address: UserAddress}}>(`${this.apiUrl}/users/me/addresses/${addressId}`, address).pipe(
      map(response => response.data.address)
    );
  }

  deleteAddress(addressId: string): Observable<any> {
    return this.http.delete(`${this.apiUrl}/users/me/addresses/${addressId}`);
  }
}
