import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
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
    return this.http.get<User>(`${this.apiUrl}/users/me`);
  }

  updateProfile(data: Partial<User>): Observable<User> {
    return this.http.patch<User>(`${this.apiUrl}/users/me`, data);
  }

  getAddresses(): Observable<UserAddress[]> {
    return this.http.get<UserAddress[]>(`${this.apiUrl}/users/me/addresses`);
  }

  createAddress(address: Omit<UserAddress, 'id'>): Observable<UserAddress> {
    return this.http.post<UserAddress>(`${this.apiUrl}/users/me/addresses`, address);
  }

  updateAddress(addressId: string, address: Partial<UserAddress>): Observable<UserAddress> {
    return this.http.patch<UserAddress>(`${this.apiUrl}/users/me/addresses/${addressId}`, address);
  }

  deleteAddress(addressId: string): Observable<any> {
    return this.http.delete(`${this.apiUrl}/users/me/addresses/${addressId}`);
  }
}
