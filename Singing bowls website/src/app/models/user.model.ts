export interface User {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  displayName?: string;
  photoURL?: string;
  isAdmin: boolean;
  emailVerified: boolean;
  authProvider: 'email' | 'google';
  createdAt: Date;
  lastLogin: Date;
}

export interface UserCredentials {
  email: string;
  password: string;
}

export interface AuthResponse {
  success: boolean;
  user?: User;
  token?: string;
  message?: string;
}

export interface UserRegistration extends UserCredentials {
  firstName: string;
  lastName: string;
  confirmPassword: string;
  /** Mandatory acceptance of Terms & Conditions + Privacy Policy (GDPR/French law). */
  acceptedTerms: boolean;
  /** Optional opt-in to marketing emails / newsletter. */
  acceptsMarketing: boolean;
}
