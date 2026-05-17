# Backend Specification for Tibetan Singing Bowls E-commerce Website
## Part 3: API Endpoints & Routes

**Document Version:** 1.0  
**Created:** November 27, 2025  
**Prerequisites:** Read Part 1 (Overview) and Part 2 (Data Models)

---

## 📋 Table of Contents
1. [API Overview](#1-api-overview)
2. [Authentication Endpoints](#2-authentication-endpoints)
3. [Products Endpoints](#3-products-endpoints)
4. [Cart Endpoints](#4-cart-endpoints)
5. [Orders Endpoints](#5-orders-endpoints)
6. [User Account Endpoints](#6-user-account-endpoints)
7. [Payment Endpoints](#7-payment-endpoints)
8. [Admin Endpoints](#8-admin-endpoints)
9. [Miscellaneous Endpoints](#9-miscellaneous-endpoints)

---

## 1. API Overview

### 1.1 Base URL

```
Development: http://localhost:3000/api/v1
Production:  https://api.aumshop.com/api/v1
```

### 1.2 Global Headers

**All Requests:**
```
Content-Type: application/json
Accept-Language: en|fr|de|es  (optional, defaults to 'en')
```

**Authenticated Requests:**
```
Authorization: Bearer <JWT_TOKEN>
```

### 1.3 Standard Response Format

**Success Response:**
```json
{
  "success": true,
  "data": { ... },
  "message": "Operation successful",
  "timestamp": "2025-11-27T10:30:00.000Z"
}
```

**Error Response:**
```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid input data",
    "details": {
      "email": ["Email is required", "Email must be valid"]
    }
  },
  "timestamp": "2025-11-27T10:30:00.000Z"
}
```

### 1.4 Error Codes

```typescript
enum ErrorCode {
  // Validation
  VALIDATION_ERROR = 'VALIDATION_ERROR',
  INVALID_INPUT = 'INVALID_INPUT',
  
  // Authentication
  UNAUTHORIZED = 'UNAUTHORIZED',
  INVALID_CREDENTIALS = 'INVALID_CREDENTIALS',
  TOKEN_EXPIRED = 'TOKEN_EXPIRED',
  EMAIL_NOT_VERIFIED = 'EMAIL_NOT_VERIFIED',
  
  // Authorization
  FORBIDDEN = 'FORBIDDEN',
  INSUFFICIENT_PERMISSIONS = 'INSUFFICIENT_PERMISSIONS',
  
  // Resources
  NOT_FOUND = 'NOT_FOUND',
  PRODUCT_NOT_FOUND = 'PRODUCT_NOT_FOUND',
  ORDER_NOT_FOUND = 'ORDER_NOT_FOUND',
  USER_NOT_FOUND = 'USER_NOT_FOUND',
  
  // Business Logic
  OUT_OF_STOCK = 'OUT_OF_STOCK',
  INSUFFICIENT_STOCK = 'INSUFFICIENT_STOCK',
  PAYMENT_FAILED = 'PAYMENT_FAILED',
  ORDER_ALREADY_PROCESSED = 'ORDER_ALREADY_PROCESSED',
  
  // Server
  INTERNAL_ERROR = 'INTERNAL_ERROR',
  SERVICE_UNAVAILABLE = 'SERVICE_UNAVAILABLE'
}
```

---

## 2. Authentication Endpoints

### 2.1 Register with Email

**Endpoint:** `POST /auth/register`  
**Authentication:** Not required  
**Description:** Create a new user account with email and password

**Request Body:**
```json
{
  "email": "user@example.com",
  "password": "SecurePass123!",
  "confirmPassword": "SecurePass123!",
  "firstName": "John",
  "lastName": "Doe"
}
```

**Validation Rules:**
- Email: Valid format, unique, max 255 chars
- Password: Min 8 chars, at least 1 uppercase, 1 lowercase, 1 number
- confirmPassword: Must match password
- firstName: Min 2 chars, max 100 chars
- lastName: Min 2 chars, max 100 chars

**Success Response (201):**
```json
{
  "success": true,
  "data": {
    "user": {
      "id": "uuid",
      "email": "user@example.com",
      "firstName": "John",
      "lastName": "Doe",
      "displayName": "John Doe",
      "authProvider": "email",
      "emailVerified": false,
      "createdAt": "2025-11-27T10:30:00.000Z"
    },
    "accessToken": "eyJhbGc...",
    "refreshToken": "eyJhbGc..."
  },
  "message": "Registration successful. Please verify your email."
}
```

**Error Responses:**
- `400` - Validation error (invalid email, weak password, etc.)
- `409` - Email already exists

**Post-Registration:**
- Send verification email
- User can login but certain features require email verification

---

### 2.2 Login with Email

**Endpoint:** `POST /auth/login`  
**Authentication:** Not required  
**Description:** Authenticate user with email and password

**Request Body:**
```json
{
  "email": "user@example.com",
  "password": "SecurePass123!"
}
```

**Success Response (200):**
```json
{
  "success": true,
  "data": {
    "user": {
      "id": "uuid",
      "email": "user@example.com",
      "firstName": "John",
      "lastName": "Doe",
      "displayName": "John Doe",
      "photoURL": null,
      "authProvider": "email",
      "emailVerified": true,
      "isAdmin": false,
      "lastLogin": "2025-11-27T10:30:00.000Z"
    },
    "accessToken": "eyJhbGc...",
    "refreshToken": "eyJhbGc...",
    "expiresIn": 900  // seconds (15 minutes)
  },
  "message": "Login successful"
}
```

**Error Responses:**
- `401` - Invalid credentials
- `403` - Account disabled or not verified (depending on requirements)

---

### 2.3 Login with Google OAuth

**Endpoint:** `POST /auth/google`  
**Authentication:** Not required  
**Description:** Authenticate or register user with Google OAuth token

**Request Body:**
```json
{
  "idToken": "google-id-token-from-frontend"
}
```

**Process:**
1. Verify Google token with Google API
2. Extract user info (email, name, photo)
3. If user exists: Login
4. If user doesn't exist: Create account and login

**Success Response (200 or 201):**
```json
{
  "success": true,
  "data": {
    "user": {
      "id": "uuid",
      "email": "user@gmail.com",
      "firstName": "John",
      "lastName": "Doe",
      "displayName": "John Doe",
      "photoURL": "https://lh3.googleusercontent.com/...",
      "authProvider": "google",
      "emailVerified": true,
      "isAdmin": false,
      "lastLogin": "2025-11-27T10:30:00.000Z"
    },
    "accessToken": "eyJhbGc...",
    "refreshToken": "eyJhbGc...",
    "expiresIn": 900,
    "isNewUser": false  // true if account was just created
  },
  "message": "Login successful"
}
```

**Error Responses:**
- `400` - Invalid Google token
- `401` - Token verification failed

---

### 2.4 Refresh Access Token

**Endpoint:** `POST /auth/refresh`  
**Authentication:** Refresh token required  
**Description:** Get new access token using refresh token

**Request Body:**
```json
{
  "refreshToken": "eyJhbGc..."
}
```

**Success Response (200):**
```json
{
  "success": true,
  "data": {
    "accessToken": "eyJhbGc...",
    "expiresIn": 900
  }
}
```

**Error Responses:**
- `401` - Invalid or expired refresh token

---

### 2.5 Logout

**Endpoint:** `POST /auth/logout`  
**Authentication:** Required  
**Description:** Invalidate current session and tokens

**Request Body:**
```json
{
  "refreshToken": "eyJhbGc..."
}
```

**Success Response (200):**
```json
{
  "success": true,
  "message": "Logout successful"
}
```

**Implementation:**
- Blacklist refresh token
- Clear server-side session (if using)
- Frontend clears local storage

---

### 2.6 Request Password Reset

**Endpoint:** `POST /auth/forgot-password`  
**Authentication:** Not required  
**Description:** Send password reset email

**Request Body:**
```json
{
  "email": "user@example.com"
}
```

**Success Response (200):**
```json
{
  "success": true,
  "message": "If an account exists with this email, you will receive password reset instructions."
}
```

**Security Note:**
- Always return success even if email doesn't exist (prevent email enumeration)
- Generate time-limited reset token (1 hour expiry)
- Send email with reset link

---

### 2.7 Reset Password

**Endpoint:** `POST /auth/reset-password`  
**Authentication:** Not required (uses reset token)  
**Description:** Reset password using token from email

**Request Body:**
```json
{
  "token": "reset-token-from-email",
  "newPassword": "NewSecurePass123!",
  "confirmPassword": "NewSecurePass123!"
}
```

**Success Response (200):**
```json
{
  "success": true,
  "message": "Password reset successful. You can now login with your new password."
}
```

**Error Responses:**
- `400` - Invalid or expired token
- `400` - Password validation failed

---

### 2.8 Verify Email

**Endpoint:** `POST /auth/verify-email`  
**Authentication:** Not required  
**Description:** Verify user email address

**Request Body:**
```json
{
  "token": "verification-token-from-email"
}
```

**Success Response (200):**
```json
{
  "success": true,
  "message": "Email verified successfully"
}
```

**Error Responses:**
- `400` - Invalid or expired token

---

### 2.9 Resend Verification Email

**Endpoint:** `POST /auth/resend-verification`  
**Authentication:** Required  
**Description:** Resend email verification link

**Success Response (200):**
```json
{
  "success": true,
  "message": "Verification email sent"
}
```

---

## 3. Products Endpoints

### 3.1 List Products

**Endpoint:** `GET /products`  
**Authentication:** Not required  
**Description:** Get paginated list of products with filtering

**Query Parameters:**
```
page          - Page number (default: 1)
limit         - Items per page (default: 20, max: 100)
category      - Category slug (e.g., 'bowls', 'gongs')
type          - Product type (e.g., 'engraved', 'full_moon')
chakra        - Chakra type (e.g., 'heart', 'throat')
minPrice      - Minimum price filter
maxPrice      - Maximum price filter
inStock       - true/false (filter by stock availability)
featured      - true/false (filter featured products)
search        - Search query (searches title and description)
sort          - Sort field (price, title, createdAt, weight)
order         - Sort order (asc, desc, default: asc)
```

**Example Request:**
```
GET /products?category=bowls&type=engraved&chakra=heart&minPrice=100&maxPrice=300&page=1&limit=20&sort=price&order=asc
```

**Success Response (200):**
```json
{
  "success": true,
  "data": {
    "items": [
      {
        "id": "p1",
        "sku": "AUM-P1",
        "title": "Flower of Life Engraved Bowl 1.2kg",
        "category": "bowls",
        "type": "engraved",
        "chakra": "heart",
        "price": 240.00,
        "weight": 1.2,
        "stockQuantity": 5,
        "featured": true,
        "slug": "flower-of-life-engraved-bowl-1-2kg",
        "primaryImage": "https://cdn.aumshop.com/products/bowl-001.jpg",
        "backgroundGradient": "linear-gradient(135deg,#e6d3b1,#cbae82)"
      }
      // ... more products
    ],
    "pagination": {
      "currentPage": 1,
      "totalPages": 5,
      "totalItems": 95,
      "itemsPerPage": 20,
      "hasNextPage": true,
      "hasPreviousPage": false
    },
    "filters": {
      "appliedFilters": {
        "category": "bowls",
        "type": "engraved",
        "chakra": "heart",
        "priceRange": { "min": 100, "max": 300 }
      },
      "availableFilters": {
        "categories": [
          { "slug": "bowls", "name": "Singing Bowls", "count": 25 },
          { "slug": "gongs", "name": "Gongs", "count": 10 }
        ],
        "types": [
          { "slug": "engraved", "name": "Engraved", "count": 8 },
          { "slug": "plain", "name": "Plain", "count": 12 }
        ],
        "chakras": [
          { "slug": "heart", "name": "Heart Chakra", "count": 15 },
          { "slug": "throat", "name": "Throat Chakra", "count": 10 }
        ],
        "priceRanges": [
          { "min": 0, "max": 50, "count": 20 },
          { "min": 50, "max": 100, "count": 15 },
          { "min": 100, "max": 200, "count": 30 },
          { "min": 200, "max": 500, "count": 25 },
          { "min": 500, "max": null, "count": 5 }
        ]
      }
    }
  }
}
```

---

### 3.2 Get Product Details

**Endpoint:** `GET /products/:id`  
**Authentication:** Not required  
**Description:** Get detailed information about a specific product

**Path Parameters:**
- `id` - Product ID or slug

**Example Request:**
```
GET /products/p1
GET /products/flower-of-life-engraved-bowl-1-2kg
```

**Success Response (200):**
```json
{
  "success": true,
  "data": {
    "id": "p1",
    "sku": "AUM-P1",
    "title": "Flower of Life Engraved Bowl 1.2kg",
    "description": "Beautifully hand-engraved Tibetan singing bowl featuring the sacred Flower of Life pattern. Each bowl is meticulously crafted by skilled artisans in Nepal...",
    "category": "bowls",
    "type": "engraved",
    "chakra": "heart",
    "price": 240.00,
    "weight": 1.2,
    "stockQuantity": 5,
    "featured": true,
    "slug": "flower-of-life-engraved-bowl-1-2kg",
    "backgroundGradient": "linear-gradient(135deg,#e6d3b1,#cbae82)",
    "highlights": [
      "Hand-hammered by Nepalese artisans",
      "Pure, resonant tone perfect for meditation",
      "Fair trade certified"
    ],
    "includes": [
      "Hand-sewn silk cushion",
      "Wooden mallet",
      "Care instruction card"
    ],
    "media": [
      {
        "type": "image",
        "url": "https://cdn.aumshop.com/products/bowl-001-1.jpg",
        "isPrimary": true,
        "altText": "Flower of Life Engraved Bowl - Front View"
      },
      {
        "type": "image",
        "url": "https://cdn.aumshop.com/products/bowl-001-2.jpg",
        "isPrimary": false,
        "altText": "Flower of Life Engraved Bowl - Side View"
      },
      {
        "type": "audio",
        "url": "https://cdn.aumshop.com/audio/bowl-001.mp3",
        "isPrimary": false,
        "altText": "Sound sample of the bowl"
      },
      {
        "type": "video",
        "url": "https://cdn.aumshop.com/videos/bowl-001.mp4",
        "posterUrl": "https://cdn.aumshop.com/videos/bowl-001-thumb.jpg",
        "isPrimary": false,
        "altText": "Video demonstration"
      }
    ],
    "metadata": {
      "manufacturer": "Nepal Artisans Co.",
      "origin": "Kathmandu, Nepal",
      "materials": ["Bronze", "Copper", "Tin"],
      "diameter_cm": 18,
      "height_cm": 8
    },
    "relatedProducts": [
      {
        "id": "p2",
        "title": "Bol Full Moon 0.9kg",
        "price": 210.00,
        "primaryImage": "...",
        "slug": "..."
      }
      // ... more related products
    ],
    "createdAt": "2025-01-15T10:00:00.000Z",
    "updatedAt": "2025-11-20T14:30:00.000Z"
  }
}
```

**Error Responses:**
- `404` - Product not found

---

### 3.3 Get Featured Products

**Endpoint:** `GET /products/featured`  
**Authentication:** Not required  
**Description:** Get list of featured products (for homepage)

**Query Parameters:**
```
limit - Number of products to return (default: 10, max: 20)
```

**Success Response (200):**
```json
{
  "success": true,
  "data": {
    "items": [
      {
        "id": "p1",
        "sku": "AUM-P1",
        "title": "Flower of Life Engraved Bowl 1.2kg",
        "price": 240.00,
        "stockQuantity": 5,
        "primaryImage": "https://cdn.aumshop.com/products/bowl-001.jpg",
        "slug": "flower-of-life-engraved-bowl-1-2kg"
      }
      // ... more featured products
    ]
  }
}
```

---

### 3.4 Search Products

**Endpoint:** `GET /products/search`  
**Authentication:** Not required  
**Description:** Full-text search across products

**Query Parameters:**
```
q       - Search query (required)
page    - Page number (default: 1)
limit   - Items per page (default: 20)
```

**Example Request:**
```
GET /products/search?q=singing bowl heart chakra
```

**Success Response (200):**
```json
{
  "success": true,
  "data": {
    "query": "singing bowl heart chakra",
    "items": [
      {
        "id": "p1",
        "title": "Flower of Life Engraved Bowl 1.2kg",
        "description": "...",
        "price": 240.00,
        "chakra": "heart",
        "primaryImage": "...",
        "slug": "...",
        "relevanceScore": 0.95  // Search relevance
      }
      // ... more results
    ],
    "pagination": { ... },
    "totalResults": 15
  }
}
```

---

### 3.5 Get Product by Multiple IDs

**Endpoint:** `POST /products/bulk`  
**Authentication:** Not required  
**Description:** Get multiple products by IDs (useful for cart)

**Request Body:**
```json
{
  "productIds": ["p1", "p2", "p3"]
}
```

**Success Response (200):**
```json
{
  "success": true,
  "data": {
    "items": [
      { /* product p1 */ },
      { /* product p2 */ },
      { /* product p3 */ }
    ],
    "notFound": []  // IDs that don't exist
  }
}
```

---

## 4. Cart Endpoints

### 4.1 Get Cart

**Endpoint:** `GET /cart`  
**Authentication:** Optional (user_id or session_id)  
**Description:** Get current user's cart

**Headers:**
```
Authorization: Bearer <token>  (for logged-in users)
X-Session-ID: <session-uuid>   (for guest users)
```

**Success Response (200):**
```json
{
  "success": true,
  "data": {
    "items": [
      {
        "id": "cart-item-uuid",
        "product": {
          "id": "p1",
          "sku": "AUM-P1",
          "title": "Flower of Life Engraved Bowl 1.2kg",
          "price": 240.00,
          "stockQuantity": 5,
          "primaryImage": "...",
          "weight": 1.2
        },
        "quantity": 2,
        "priceAtAdd": 240.00,
        "lineTotal": 480.00
      }
      // ... more cart items
    ],
    "summary": {
      "subtotal": 480.00,
      "shipping": 0,  // Free shipping if > 200 EUR
      "tax": 0,
      "discount": 0,
      "total": 480.00,
      "itemCount": 2,
      "totalWeight": 2.4,
      "currency": "EUR",
      "freeShippingThreshold": 200,
      "qualifiesForFreeShipping": true
    }
  }
}
```

---

### 4.2 Add Item to Cart

**Endpoint:** `POST /cart/items`  
**Authentication:** Optional  
**Description:** Add product to cart

**Request Body:**
```json
{
  "productId": "p1",
  "quantity": 1
}
```

**Success Response (201):**
```json
{
  "success": true,
  "data": {
    "cartItem": {
      "id": "cart-item-uuid",
      "productId": "p1",
      "quantity": 1,
      "priceAtAdd": 240.00
    },
    "cart": { /* Full cart object */ }
  },
  "message": "Product added to cart"
}
```

**Error Responses:**
- `404` - Product not found
- `400` - Out of stock
- `400` - Insufficient stock

---

### 4.3 Update Cart Item Quantity

**Endpoint:** `PATCH /cart/items/:itemId`  
**Authentication:** Optional  
**Description:** Update quantity of cart item

**Request Body:**
```json
{
  "quantity": 3
}
```

**Success Response (200):**
```json
{
  "success": true,
  "data": {
    "cartItem": {
      "id": "cart-item-uuid",
      "quantity": 3,
      "lineTotal": 720.00
    },
    "cart": { /* Full cart object */ }
  }
}
```

**Error Responses:**
- `404` - Cart item not found
- `400` - Insufficient stock

---

### 4.4 Remove Item from Cart

**Endpoint:** `DELETE /cart/items/:itemId`  
**Authentication:** Optional  
**Description:** Remove item from cart

**Success Response (200):**
```json
{
  "success": true,
  "data": {
    "cart": { /* Updated cart object */ }
  },
  "message": "Item removed from cart"
}
```

---

### 4.5 Clear Cart

**Endpoint:** `DELETE /cart`  
**Authentication:** Optional  
**Description:** Remove all items from cart

**Success Response (200):**
```json
{
  "success": true,
  "message": "Cart cleared"
}
```

---

### 4.6 Merge Guest Cart with User Cart

**Endpoint:** `POST /cart/merge`  
**Authentication:** Required  
**Description:** Merge guest cart (session) with user cart after login

**Request Body:**
```json
{
  "guestSessionId": "session-uuid"
}
```

**Success Response (200):**
```json
{
  "success": true,
  "data": {
    "cart": { /* Merged cart */ },
    "merged": {
      "addedItems": 3,
      "updatedItems": 1,
      "conflicts": []  // Products that had quantity conflicts
    }
  }
}
```

**Business Logic:**
- If product exists in both carts: Add quantities (respecting stock limits)
- If product only in guest cart: Add to user cart
- Delete guest cart items after merge

---

## 5. Orders Endpoints

### 5.1 Create Order

**Endpoint:** `POST /orders`  
**Authentication:** Optional (can be guest checkout)  
**Description:** Create order from cart

**Request Body:**
```json
{
  "shippingAddress": {
    "fullName": "John Doe",
    "addressLine1": "123 Main Street",
    "addressLine2": "Apt 4B",
    "city": "Paris",
    "stateProvince": "Île-de-France",
    "postalCode": "75001",
    "country": "FR",
    "phone": "+33 1 23 45 67 89"
  },
  "customerEmail": "john@example.com",
  "customerNotes": "Please ring doorbell",
  "saveAddress": true  // For logged-in users only
}
```

**Success Response (201):**
```json
{
  "success": true,
  "data": {
    "order": {
      "id": "order-uuid",
      "orderNumber": "ORD-2025-000123",
      "status": "pending",
      "items": [
        {
          "productTitle": "Flower of Life Engraved Bowl 1.2kg",
          "sku": "AUM-P1",
          "quantity": 2,
          "unitPrice": 240.00,
          "lineTotal": 480.00
        }
      ],
      "subtotal": 480.00,
      "shippingCost": 0,
      "total": 480.00,
      "currency": "EUR",
      "shippingAddress": { ... },
      "createdAt": "2025-11-27T10:30:00.000Z"
    },
    "paymentIntent": {
      "clientSecret": "pi_xxx_secret_xxx",  // For Stripe
      "publishableKey": "pk_xxx"
    }
  },
  "message": "Order created successfully"
}
```

**Process:**
1. Validate cart items (stock availability)
2. Calculate totals
3. Create order in "pending" status
4. Create Stripe payment intent
5. Return order and payment details
6. Frontend handles payment with Stripe
7. Webhook confirms payment and updates order status

**Error Responses:**
- `400` - Cart is empty
- `400` - Out of stock items
- `400` - Invalid shipping address

---

### 5.2 Get Order Details

**Endpoint:** `GET /orders/:orderId`  
**Authentication:** Required (owner or admin)  
**Description:** Get detailed order information

**Success Response (200):**
```json
{
  "success": true,
  "data": {
    "id": "order-uuid",
    "orderNumber": "ORD-2025-000123",
    "status": "shipped",
    "customerEmail": "john@example.com",
    "items": [
      {
        "productTitle": "Flower of Life Engraved Bowl 1.2kg",
        "sku": "AUM-P1",
        "quantity": 2,
        "unitPrice": 240.00,
        "lineTotal": 480.00,
        "productImageUrl": "..."
      }
    ],
    "subtotal": 480.00,
    "shippingCost": 0,
    "taxAmount": 0,
    "discountAmount": 0,
    "total": 480.00,
    "currency": "EUR",
    "shippingAddress": { ... },
    "trackingNumber": "1Z999AA10123456784",
    "carrier": "DHL Express",
    "estimatedDeliveryDate": "2025-12-05",
    "payment": {
      "status": "succeeded",
      "method": "card",
      "last4": "4242",
      "brand": "Visa"
    },
    "createdAt": "2025-11-27T10:30:00.000Z",
    "paidAt": "2025-11-27T10:35:00.000Z",
    "shippedAt": "2025-11-28T09:00:00.000Z"
  }
}
```

**Error Responses:**
- `404` - Order not found
- `403` - Not authorized to view this order

---

### 5.3 List User Orders

**Endpoint:** `GET /orders`  
**Authentication:** Required  
**Description:** Get list of user's orders

**Query Parameters:**
```
page    - Page number (default: 1)
limit   - Items per page (default: 10)
status  - Filter by status (optional)
```

**Success Response (200):**
```json
{
  "success": true,
  "data": {
    "items": [
      {
        "id": "order-uuid",
        "orderNumber": "ORD-2025-000123",
        "status": "delivered",
        "total": 480.00,
        "currency": "EUR",
        "itemCount": 2,
        "createdAt": "2025-11-27T10:30:00.000Z",
        "deliveredAt": "2025-12-03T14:20:00.000Z"
      }
      // ... more orders
    ],
    "pagination": { ... }
  }
}
```

---

### 5.4 Cancel Order

**Endpoint:** `POST /orders/:orderId/cancel`  
**Authentication:** Required (owner or admin)  
**Description:** Cancel an order (only if not yet shipped)

**Success Response (200):**
```json
{
  "success": true,
  "data": {
    "order": { /* Updated order with status 'cancelled' */ }
  },
  "message": "Order cancelled successfully"
}
```

**Error Responses:**
- `400` - Order already shipped
- `400` - Order already delivered
- `403` - Not authorized

---

### 5.5 Track Order

**Endpoint:** `GET /orders/:orderId/tracking`  
**Authentication:** Not required (can use order number + email)  
**Description:** Get tracking information

**Query Parameters (if not authenticated):**
```
email - Customer email for verification
```

**Success Response (200):**
```json
{
  "success": true,
  "data": {
    "orderNumber": "ORD-2025-000123",
    "status": "shipped",
    "trackingNumber": "1Z999AA10123456784",
    "carrier": "DHL Express",
    "trackingUrl": "https://www.dhl.com/track?id=1Z999AA10123456784",
    "estimatedDeliveryDate": "2025-12-05",
    "shippedAt": "2025-11-28T09:00:00.000Z",
    "trackingEvents": [
      {
        "status": "shipped",
        "location": "Paris, France",
        "timestamp": "2025-11-28T09:00:00.000Z",
        "description": "Package shipped"
      },
      {
        "status": "in_transit",
        "location": "Lyon, France",
        "timestamp": "2025-11-29T14:30:00.000Z",
        "description": "In transit"
      }
    ]
  }
}
```

---

**END OF PART 3 (Continued in Part 3B)**

The API specification continues in **BACKEND_SPECIFICATION_PART3B_API_CONTINUED.md** with:
- User Account Endpoints
- Payment Endpoints
- Admin Endpoints
- Miscellaneous Endpoints
