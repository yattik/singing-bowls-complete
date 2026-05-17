# OTP-Based Email Verification Guide

## Overview

The authentication system has been updated to use **OTP (One-Time Password)** verification instead of link-based verification. Users now receive a **6-digit numeric code** via email that expires in **10 minutes**.

---

## Changes Made

### 1. **Email Verification Flow**

#### Registration
- When a user registers, they receive a 6-digit OTP via email
- The OTP is valid for 10 minutes
- Users must enter their email and OTP to verify their account

**Endpoint:** `POST /api/v1/auth/register`

**Response includes:**
```json
{
  "user": {
    "id": "uuid",
    "email": "user@example.com",
    "emailVerified": false,
    ...
  },
  "accessToken": "...",
  "refreshToken": "..."
}
```

**Email contains:**
- 6-digit OTP displayed prominently
- Expiration notice (10 minutes)

---

#### Verify Email with OTP
**Endpoint:** `POST /api/v1/auth/verify-email`

**Request Body:**
```json
{
  "email": "user@example.com",
  "otp": "123456"
}
```

**Response:**
```json
{
  "message": "Email verified successfully"
}
```

**Error Responses:**
- `400 Bad Request` - Invalid OTP
- `400 Bad Request` - OTP has expired
- `400 Bad Request` - User not found
- `400 Bad Request` - Email already verified

---

#### Resend Verification OTP
If the OTP expires, users can request a new one.

**Endpoint:** `POST /api/v1/auth/resend-verification-otp`

**Request Body:**
```json
{
  "email": "user@example.com"
}
```

**Response:**
```json
{
  "message": "Verification code sent successfully"
}
```

**Rate Limit:** 3 requests per 5 minutes

---

### 2. **Password Reset Flow**

#### Request Password Reset
**Endpoint:** `POST /api/v1/auth/forgot-password`

**Request Body:**
```json
{
  "email": "user@example.com"
}
```

**Response:**
```json
{
  "message": "If an account exists, you will receive reset instructions."
}
```

**Email contains:**
- 6-digit OTP displayed prominently
- Expiration notice (10 minutes)

---

#### Reset Password with OTP
**Endpoint:** `POST /api/v1/auth/reset-password`

**Request Body:**
```json
{
  "email": "user@example.com",
  "otp": "123456",
  "password": "NewSecurePass123!",
  "confirmPassword": "NewSecurePass123!"
}
```

**Response:**
```json
{
  "message": "Password reset successful"
}
```

**Error Responses:**
- `400 Bad Request` - Invalid OTP
- `400 Bad Request` - OTP has expired
- `400 Bad Request` - Passwords do not match
- `400 Bad Request` - User not found

---

## Database Schema Changes

### New Fields in `users` Table:

```typescript
emailVerificationOtp: string | null          // 6-digit OTP for email verification
emailVerificationOtpExpires: Date | null     // OTP expiration timestamp
passwordResetOtp: string | null              // 6-digit OTP for password reset
```

**Note:** The original `emailVerificationToken` and `passwordResetToken` fields are retained for backward compatibility but are no longer used for primary authentication.

---

## Email Templates Updated

### 1. **verification.hbs**
- Now displays a 6-digit OTP in a prominent styled box
- Removed verification link
- Shows "10 minutes" expiration notice

### 2. **password-reset.hbs**
- Now displays a 6-digit OTP in a prominent styled box
- Removed reset link
- Shows "10 minutes" expiration notice

---

## Security Features

✅ **Short Expiration:** OTPs expire in 10 minutes (vs 24 hours for links)
✅ **Rate Limiting:** Resend OTP endpoint limited to 3 requests per 5 minutes
✅ **Single Use:** OTPs are cleared after successful verification
✅ **Email-Based:** Requires both email and OTP for verification
✅ **Error Handling:** All email failures are caught and logged without crashing the server

---

## Developer Notes

### OTP Generation
```typescript
const otp = Math.floor(100000 + Math.random() * 900000).toString();
// Generates: "123456" to "999999"
```

### OTP Validation
- Must be exactly 6 digits
- Case-insensitive comparison
- Checked against expiration timestamp
- Cleared after successful verification

### Error Handling
All email sending operations are wrapped in try-catch blocks:
- Registration succeeds even if email fails
- Password reset tokens are saved even if email fails
- Errors are logged but don't crash the server

---

## Frontend Integration

### Registration Flow
1. User submits registration form
2. Backend returns success + JWT tokens
3. Frontend shows OTP input screen
4. User checks email and enters 6-digit OTP
5. Frontend submits email + OTP to verify endpoint
6. Backend verifies and marks email as verified

### Password Reset Flow
1. User submits forgot password form with email
2. Backend sends OTP via email
3. Frontend shows OTP + new password input screen
4. User enters email, OTP, and new password
5. Backend verifies OTP and updates password

### UI Recommendations
- Use 6 separate input boxes for OTP (better UX)
- Show countdown timer (10:00 → 0:00)
- Provide "Resend OTP" button
- Auto-submit when all 6 digits entered
- Show clear error messages for invalid/expired OTPs

---

## Testing in Development

When email is not configured (DEV MODE), OTPs are logged to console:

```
📧 [DEV MODE] Verification email would be sent to: user@example.com
🔢 Verification OTP: 123456
```

This allows testing without SMTP configuration.

---

## Migration from Link-Based to OTP

No migration needed for existing users:
- Old `emailVerificationToken` field remains for backward compatibility
- New users automatically get OTP-based verification
- System uses OTP fields if present, falls back gracefully

---

## API Summary

| Endpoint | Method | Purpose | Rate Limit |
|----------|--------|---------|------------|
| `/auth/register` | POST | Register new user | 5/5min |
| `/auth/verify-email` | POST | Verify email with OTP | None |
| `/auth/resend-verification-otp` | POST | Resend verification OTP | 3/5min |
| `/auth/forgot-password` | POST | Request password reset OTP | 3/5min |
| `/auth/reset-password` | POST | Reset password with OTP | None |

---

## Example Email Output

### Verification Email
```
Welcome to AUMSHOP!

Hello John,

Thank you for registering with AUMSHOP. Please verify your email address by entering the OTP code below:

┌─────────────────────────────┐
│  Your Verification Code:    │
│                              │
│      1  2  3  4  5  6       │
└─────────────────────────────┘

This code will expire in 10 minutes.
```

### Password Reset Email
```
Password Reset Request

Hello John,

We received a request to reset your AUMSHOP password. Please use the OTP code below to reset your password:

┌─────────────────────────────┐
│  Your Password Reset Code:  │
│                              │
│      6  5  4  3  2  1       │
└─────────────────────────────┘

This code will expire in 10 minutes.
```
