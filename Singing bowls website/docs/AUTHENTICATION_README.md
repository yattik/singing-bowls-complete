# Authentication System - User Guide

## Overview
This application now features a complete authentication system with user sign-in, sign-up, Google authentication (simulated), and order history tracking.

## Features Implemented

### 1. **User Authentication**
- Email/Password sign-in
- User registration
- Google authentication (simulated for testing)
- Session persistence (stays logged in across page refreshes)
- Secure logout functionality

### 2. **User Account Page**
- View profile information
- Complete order history
- Order tracking details
- Account statistics (total orders, completed orders, total spent)

### 3. **Order Management**
- Orders are automatically created when checkout is completed
- Order history shows all past purchases
- Order status tracking (pending, processing, shipped, delivered, cancelled)
- Shipping information and tracking numbers

### 4. **Protected Routes**
- Account page requires authentication
- Automatic redirect to sign-in if accessing protected routes
- Redirect back to intended page after successful login

### 5. **Internationalization**
- Full i18n support in English, French, German, and Spanish
- All authentication UI is translated

## Test Credentials

The system includes pre-configured test users in the mock database:

### Test User 1
- **Email**: `test@test.com`
- **Password**: `test`
- **Has**: 1 delivered order

### Test User 2
- **Email**: `john.doe@example.com`
- **Password**: `password123`
- **Has**: 2 orders (1 delivered, 1 shipped)

### Test User 3
- **Email**: `marie.dupont@example.fr`
- **Password**: `motdepasse123`
- **Has**: 1 processing order

## How to Use

### Signing In
1. Click the "Sign In" button in the header (top right)
2. Enter email and password
3. Or use the "Fill Test Credentials" button for quick testing
4. Click "Sign In" or use "Sign in with Google" (simulated)

### Creating a New Account
1. Go to the sign-in page
2. Click "Sign Up" at the bottom
3. Fill in your details (first name, last name, email, password)
4. Password must be at least 6 characters
5. Click "Create Account"

### Viewing Orders
1. Sign in to your account
2. Click on your name in the header to open the user menu
3. Select "My Account" or "My Orders"
4. View all your order history with detailed information

### Making a Purchase
1. Add items to your cart
2. Click the cart icon (🛒) in the header
3. Click "Checkout"
4. If not signed in, you'll be redirected to sign in
5. After signing in, an order will be created automatically
6. View your new order in the account page

### Signing Out
1. Click on your name in the header
2. Select "Sign Out" from the dropdown menu
3. Confirm logout

## Technical Details

### Architecture

#### Models
- **User Model** (`src/app/models/user.model.ts`)
  - User interface with authentication details
  - UserCredentials for login
  - UserRegistration for sign-up
  - AuthResponse for API responses

- **Order Model** (`src/app/models/order.model.ts`)
  - Order interface with items, status, shipping
  - OrderStatus type
  - ShippingAddress interface

#### Services

- **AuthService** (`src/app/services/auth.service.ts`)
  - Handles login, logout, registration
  - Google authentication simulation
  - Session management with localStorage
  - Observable streams for auth state

- **MockDatabaseService** (`src/app/services/mock-database.service.ts`)
  - Simulates backend database
  - Stores users and orders in localStorage
  - Validates credentials
  - Manages order history

- **CartService** (`src/app/cart/cart.ts`)
  - Enhanced to create orders for authenticated users
  - Automatically clears cart after order creation
  - Calculates shipping costs (free over €200)

#### Components

- **SignInComponent** (`src/app/signin/`)
  - Dual-mode: sign-in and sign-up
  - Form validation
  - Error/success messages
  - Test credentials helper

- **AccountComponent** (`src/app/account/`)
  - Profile information display
  - Order history with detailed views
  - Account statistics
  - Tab navigation (Orders/Profile)

#### Guards

- **AuthGuard** (`src/app/guards/auth.guard.ts`)
  - Protects authenticated routes
  - Redirects to sign-in if not authenticated
  - Stores intended URL for post-login redirect

### Data Persistence

All data is stored in localStorage:
- **auth_session**: Current user session
- **auth_token**: Authentication token
- **mock_users_db**: All registered users
- **mock_orders_db**: All orders
- **cart**: Shopping cart items

### Mock Database Features

The mock database initializes with:
- 3 test users with different credentials
- 4 sample orders with various statuses
- Realistic order data (tracking numbers, delivery dates, etc.)

### Future Backend Integration

The system is designed to easily integrate with a real backend:

1. **Replace MockDatabaseService** with actual API calls
2. **Update AuthService** to call real authentication endpoints
3. **Add JWT token handling** for secure authentication
4. **Implement real Google OAuth** flow
5. **Connect to real database** for persistent storage

### Security Notes

⚠️ **IMPORTANT**: This is a mock implementation for testing:
- Passwords are stored in plain text in localStorage
- No real encryption is used
- Google authentication is simulated
- Token generation is simplified

For production:
- Implement proper password hashing (bcrypt)
- Use secure JWT tokens
- Integrate real OAuth providers
- Use HTTPS for all communications
- Implement CSRF protection
- Add rate limiting for authentication attempts

## Testing Checklist

- [x] Sign in with test credentials
- [x] Register new user
- [x] Google sign-in (simulated)
- [x] View order history
- [x] Create order from cart
- [x] Protected route (account page)
- [x] Auto-redirect after login
- [x] Sign out functionality
- [x] Session persistence
- [x] Multi-language support

## Additional Features

### Sub-features Added
1. **Test Credentials Helper**: Quick-fill button for testing
2. **User Menu**: Dropdown menu in header when logged in
3. **User Avatar**: Displays user initials or photo
4. **Account Statistics**: Visual dashboard of order stats
5. **Order Status Badges**: Color-coded status indicators
6. **Responsive Design**: Mobile-friendly authentication pages
7. **Loading States**: Spinner animations during async operations
8. **Error Handling**: User-friendly error messages
9. **Success Feedback**: Confirmation messages for actions
10. **Breadcrumb Navigation**: Easy navigation through auth flow

## File Structure

```
src/app/
├── models/
│   ├── user.model.ts           # User & auth interfaces
│   └── order.model.ts          # Order interfaces
├── services/
│   ├── auth.service.ts         # Authentication service
│   └── mock-database.service.ts # Mock backend database
├── guards/
│   └── auth.guard.ts           # Route protection
├── signin/
│   ├── signin.ts               # Sign-in component
│   ├── signin.html             # Sign-in template
│   └── signin.css              # Sign-in styles
├── account/
│   ├── account.ts              # Account component
│   ├── account.html            # Account template
│   └── account.css             # Account styles
└── cart/
    └── cart.ts                 # Enhanced cart with orders

assets/i18n/
├── en.json                     # English translations
├── fr.json                     # French translations
├── de.json                     # German translations
└── es.json                     # Spanish translations
```

## API (Mock) Reference

### AuthService Methods

```typescript
// Login with email/password
login(credentials: UserCredentials): Observable<AuthResponse>

// Register new user
register(registration: UserRegistration): Observable<AuthResponse>

// Google authentication (simulated)
loginWithGoogle(): Observable<AuthResponse>

// Logout
logout(): void

// Get current user
getCurrentUser(): User | null

// Check authentication status
isAuthenticated(): boolean
```

### MockDatabaseService Methods

```typescript
// Validate login credentials
validateCredentials(email: string, password: string): User | null

// Create new user
createUser(email, password, firstName, lastName): User

// Get user orders
getUserOrders(userId: string): Order[]

// Create new order
createOrder(order: Order): Order

// Reset to initial data
resetDatabase(): void
```

## Troubleshooting

### Can't sign in
- Check that email and password are correct
- Try using test credentials: test@test.com / test
- Clear localStorage and try again

### Orders not showing
- Make sure you're signed in
- Refresh the account page
- Check that orders exist for the logged-in user

### Session not persisting
- Check browser localStorage is enabled
- Clear browser cache
- Check for console errors

### Cart not creating orders
- Ensure you're signed in before checkout
- Make sure cart has items
- Check console for errors

## Support

For questions or issues with the authentication system, please review:
1. This README
2. Browser console for error messages
3. Code comments in service files
4. Translation files for UI text customization
