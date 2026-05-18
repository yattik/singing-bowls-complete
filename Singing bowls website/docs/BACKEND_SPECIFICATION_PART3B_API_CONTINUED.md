# Backend Specification for Tibetan Singing Bowls E-commerce Website
## Part 3B: API Endpoints & Routes (Continued)

**Document Version:** 1.0  
**Created:** November 27, 2025  
**Prerequisites:** Read Part 3 (API Endpoints)

---

## 6. User Account Endpoints

### 6.1 Get User Profile

**Endpoint:** `GET /users/me`  
**Authentication:** Required  
**Description:** Get current user's profile

**Success Response (200):**
```json
{
  "success": true,
  "data": {
    "id": "user-uuid",
    "email": "john@example.com",
    "firstName": "John",
    "lastName": "Doe",
    "displayName": "John Doe",
    "photoURL": null,
    "authProvider": "email",
    "emailVerified": true,
    "createdAt": "2025-01-15T10:00:00.000Z",
    "lastLogin": "2025-11-27T10:30:00.000Z"
  }
}
```

---

### 6.2 Update User Profile

**Endpoint:** `PATCH /users/me`  
**Authentication:** Required  
**Description:** Update user profile information

**Request Body:**
```json
{
  "firstName": "John",
  "lastName": "Doe",
  "displayName": "Johnny Doe"
}
```

**Success Response (200):**
```json
{
  "success": true,
  "data": {
    "user": { /* Updated user object */ }
  },
  "message": "Profile updated successfully"
}
```

---

### 6.3 Change Password

**Endpoint:** `POST /users/me/change-password`  
**Authentication:** Required  
**Description:** Change user password

**Request Body:**
```json
{
  "currentPassword": "OldPassword123!",
  "newPassword": "NewPassword456!",
  "confirmPassword": "NewPassword456!"
}
```

**Success Response (200):**
```json
{
  "success": true,
  "message": "Password changed successfully"
}
```

**Error Responses:**
- `400` - Current password incorrect
- `400` - New password validation failed

---

### 6.4 List User Addresses

**Endpoint:** `GET /users/me/addresses`  
**Authentication:** Required  
**Description:** Get user's saved addresses

**Success Response (200):**
```json
{
  "success": true,
  "data": {
    "addresses": [
      {
        "id": "address-uuid",
        "fullName": "John Doe",
        "addressLine1": "123 Main Street",
        "addressLine2": "Apt 4B",
        "city": "Paris",
        "stateProvince": "Île-de-France",
        "postalCode": "75001",
        "country": "FR",
        "phone": "+33 1 23 45 67 89",
        "isDefault": true,
        "createdAt": "2025-01-15T10:00:00.000Z"
      }
      // ... more addresses
    ]
  }
}
```

---

### 6.5 Add Address

**Endpoint:** `POST /users/me/addresses`  
**Authentication:** Required  
**Description:** Add new shipping address

**Request Body:**
```json
{
  "fullName": "John Doe",
  "addressLine1": "123 Main Street",
  "addressLine2": "Apt 4B",
  "city": "Paris",
  "stateProvince": "Île-de-France",
  "postalCode": "75001",
  "country": "FR",
  "phone": "+33 1 23 45 67 89",
  "isDefault": false
}
```

**Success Response (201):**
```json
{
  "success": true,
  "data": {
    "address": { /* Created address object */ }
  },
  "message": "Address added successfully"
}
```

---

### 6.6 Update Address

**Endpoint:** `PATCH /users/me/addresses/:addressId`  
**Authentication:** Required  
**Description:** Update existing address

**Request Body:** (partial update)
```json
{
  "city": "Lyon",
  "postalCode": "69001"
}
```

**Success Response (200):**
```json
{
  "success": true,
  "data": {
    "address": { /* Updated address */ }
  }
}
```

---

### 6.7 Delete Address

**Endpoint:** `DELETE /users/me/addresses/:addressId`  
**Authentication:** Required  
**Description:** Delete address

**Success Response (200):**
```json
{
  "success": true,
  "message": "Address deleted successfully"
}
```

**Error Responses:**
- `400` - Cannot delete default address (set another as default first)

---

### 6.8 Set Default Address

**Endpoint:** `POST /users/me/addresses/:addressId/set-default`  
**Authentication:** Required  
**Description:** Set address as default

**Success Response (200):**
```json
{
  "success": true,
  "data": {
    "address": { /* Updated address with isDefault: true */ }
  }
}
```

---

### 6.9 Get Order History

**Endpoint:** `GET /users/me/orders`  
**Authentication:** Required  
**Description:** Get user's order history (alias to GET /orders)

See section 5.3 for details.

---

### 6.10 Delete Account

**Endpoint:** `DELETE /users/me`  
**Authentication:** Required  
**Description:** Delete user account (soft delete)

**Request Body:**
```json
{
  "password": "CurrentPassword123!",  // For email auth users
  "confirmDelete": true
}
```

**Success Response (200):**
```json
{
  "success": true,
  "message": "Account deleted successfully"
}
```

**Business Logic:**
- Soft delete (set deleted_at timestamp)
- Keep order history for records
- Anonymize personal data after 90 days (GDPR compliance)

---

## 7. Payment Endpoints

### 7.1 Create Payment Intent

**Endpoint:** `POST /payments/create-intent`  
**Authentication:** Required  
**Description:** Create Stripe payment intent for order

**Note:** This is typically called internally when creating an order (see 5.1)

**Request Body:**
```json
{
  "orderId": "order-uuid",
  "amount": 480.00,
  "currency": "EUR"
}
```

**Success Response (201):**
```json
{
  "success": true,
  "data": {
    "clientSecret": "pi_xxx_secret_xxx",
    "publishableKey": "pk_live_xxx",
    "paymentIntentId": "pi_xxx"
  }
}
```

---

### 7.2 Confirm Payment

**Endpoint:** `POST /payments/confirm`  
**Authentication:** Not required (webhook)  
**Description:** Stripe webhook to confirm payment

**Webhook URL:** `POST /payments/webhook`

**Headers:**
```
Stripe-Signature: <signature>
```

**Process:**
1. Verify Stripe signature
2. Parse webhook event
3. Update order status based on payment status
4. Send order confirmation email
5. Update inventory

**Events Handled:**
- `payment_intent.succeeded` → Order status: 'paid'
- `payment_intent.payment_failed` → Order status: 'payment_failed'
- `charge.refunded` → Order status: 'refunded'

---

### 7.3 Get Payment Status

**Endpoint:** `GET /payments/:paymentId`  
**Authentication:** Required (owner or admin)  
**Description:** Get payment status

**Success Response (200):**
```json
{
  "success": true,
  "data": {
    "id": "payment-uuid",
    "orderId": "order-uuid",
    "status": "succeeded",
    "amount": 480.00,
    "currency": "EUR",
    "paymentMethod": "card",
    "last4": "4242",
    "cardBrand": "visa",
    "paidAt": "2025-11-27T10:35:00.000Z"
  }
}
```

---

### 7.4 Refund Payment

**Endpoint:** `POST /payments/:paymentId/refund`  
**Authentication:** Required (admin only)  
**Description:** Process refund

**Request Body:**
```json
{
  "amount": 480.00,  // Full or partial refund
  "reason": "Customer requested refund"
}
```

**Success Response (200):**
```json
{
  "success": true,
  "data": {
    "refund": {
      "id": "refund-uuid",
      "amount": 480.00,
      "status": "succeeded",
      "reason": "Customer requested refund"
    },
    "payment": { /* Updated payment with refund info */ },
    "order": { /* Updated order with status 'refunded' */ }
  },
  "message": "Refund processed successfully"
}
```

---

## 8. Admin Endpoints

**Note:** All admin endpoints require `isAdmin: true` in user JWT token

### 8.1 Admin Dashboard Stats

**Endpoint:** `GET /admin/dashboard`  
**Authentication:** Required (Admin)  
**Description:** Get dashboard statistics

**Success Response (200):**
```json
{
  "success": true,
  "data": {
    "overview": {
      "totalOrders": 1250,
      "totalRevenue": 125000.00,
      "totalCustomers": 450,
      "totalProducts": 63
    },
    "recentOrders": [
      {
        "orderNumber": "ORD-2025-000123",
        "customerName": "John Doe",
        "total": 480.00,
        "status": "paid",
        "createdAt": "2025-11-27T10:30:00.000Z"
      }
      // ... more recent orders
    ],
    "lowStockProducts": [
      {
        "id": "p5",
        "title": "Diapason 528Hz",
        "sku": "AUM-P5",
        "stockQuantity": 0
      }
      // ... more low stock items
    ],
    "salesByCategory": [
      { "category": "bowls", "revenue": 75000.00, "orders": 350 },
      { "category": "gongs", "revenue": 30000.00, "orders": 45 }
    ]
  }
}
```

---

### 8.2 Admin: List All Orders

**Endpoint:** `GET /admin/orders`  
**Authentication:** Required (Admin)  
**Description:** Get all orders with advanced filtering

**Query Parameters:**
```
page          - Page number
limit         - Items per page
status        - Filter by status
startDate     - Filter orders from date
endDate       - Filter orders to date
search        - Search by order number, customer email, or name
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
        "customerEmail": "john@example.com",
        "customerName": "John Doe",
        "status": "paid",
        "total": 480.00,
        "itemCount": 2,
        "createdAt": "2025-11-27T10:30:00.000Z",
        "paidAt": "2025-11-27T10:35:00.000Z"
      }
      // ... more orders
    ],
    "pagination": { ... },
    "statistics": {
      "totalOrders": 1250,
      "totalRevenue": 125000.00,
      "averageOrderValue": 100.00
    }
  }
}
```

---

### 8.3 Admin: Update Order Status

**Endpoint:** `PATCH /admin/orders/:orderId`  
**Authentication:** Required (Admin)  
**Description:** Update order status and details

**Request Body:**
```json
{
  "status": "shipped",
  "trackingNumber": "1Z999AA10123456784",
  "carrier": "DHL Express",
  "estimatedDeliveryDate": "2025-12-05",
  "adminNotes": "Packed with extra care"
}
```

**Success Response (200):**
```json
{
  "success": true,
  "data": {
    "order": { /* Updated order */ }
  },
  "message": "Order updated successfully"
}
```

**Side Effects:**
- Send shipping confirmation email to customer
- Log admin activity

---

### 8.4 Admin: Create Product

**Endpoint:** `POST /admin/products`  
**Authentication:** Required (Admin)  
**Description:** Create new product

**Request Body:**
```json
{
  "sku": "AUM-P64",
  "categorySlug": "bowls",
  "typeSlug": "engraved",
  "chakra": "heart",
  "price": 240.00,
  "stockQuantity": 10,
  "weight": 1.2,
  "featured": false,
  "translations": [
    {
      "language": "en",
      "title": "New Engraved Bowl",
      "description": "Beautiful new bowl...",
      "highlights": ["Hand-crafted", "Pure tone"],
      "includes": ["Cushion", "Mallet"]
    },
    {
      "language": "fr",
      "title": "Nouveau Bol Gravé",
      "description": "...",
      "highlights": ["..."],
      "includes": ["..."]
    }
    // ... de, es
  ],
  "metadata": {
    "manufacturer": "Nepal Artisans Co.",
    "origin": "Kathmandu, Nepal"
  }
}
```

**Success Response (201):**
```json
{
  "success": true,
  "data": {
    "product": { /* Created product */ }
  },
  "message": "Product created successfully"
}
```

---

### 8.5 Admin: Update Product

**Endpoint:** `PATCH /admin/products/:productId`  
**Authentication:** Required (Admin)  
**Description:** Update product details

**Request Body:** (partial update)
```json
{
  "price": 250.00,
  "stockQuantity": 8,
  "featured": true
}
```

**Success Response (200):**
```json
{
  "success": true,
  "data": {
    "product": { /* Updated product */ }
  }
}
```

---

### 8.6 Admin: Delete Product

**Endpoint:** `DELETE /admin/products/:productId`  
**Authentication:** Required (Admin)  
**Description:** Delete product (soft delete)

**Success Response (200):**
```json
{
  "success": true,
  "message": "Product deleted successfully"
}
```

**Business Logic:**
- Soft delete (set deleted_at)
- Keep in database for order history
- Remove from public listings

---

### 8.7 Admin: Upload Product Media

**Endpoint:** `POST /admin/products/:productId/media`  
**Authentication:** Required (Admin)  
**Description:** Upload product image/audio/video

**Request:** `multipart/form-data`
```
file: <binary file data>
type: "image" | "audio" | "video"
displayOrder: 1
isPrimary: true
altText: "Product front view"
```

**Success Response (201):**
```json
{
  "success": true,
  "data": {
    "media": {
      "id": "media-uuid",
      "productId": "p1",
      "type": "image",
      "url": "https://cdn.aumshop.com/products/bowl-001.jpg",
      "displayOrder": 1,
      "isPrimary": true,
      "altText": "Product front view",
      "fileSizeBytes": 245678,
      "mimeType": "image/jpeg"
    }
  },
  "message": "Media uploaded successfully"
}
```

**Process:**
1. Validate file type and size
2. Upload to S3/GCS
3. Generate thumbnails (for images)
4. Create CDN URL
5. Save metadata to database

---

### 8.8 Admin: Update Inventory

**Endpoint:** `PATCH /admin/products/:productId/inventory`  
**Authentication:** Required (Admin)  
**Description:** Update product stock quantity

**Request Body:**
```json
{
  "stockQuantity": 15,
  "operation": "set"  // "set", "add", or "subtract"
}
```

**Success Response (200):**
```json
{
  "success": true,
  "data": {
    "product": {
      "id": "p1",
      "sku": "AUM-P1",
      "stockQuantity": 15,
      "previousStockQuantity": 5
    }
  }
}
```

---

### 8.9 Admin: List Users

**Endpoint:** `GET /admin/users`  
**Authentication:** Required (Admin)  
**Description:** Get list of all users

**Query Parameters:**
```
page     - Page number
limit    - Items per page
search   - Search by email or name
```

**Success Response (200):**
```json
{
  "success": true,
  "data": {
    "items": [
      {
        "id": "user-uuid",
        "email": "john@example.com",
        "firstName": "John",
        "lastName": "Doe",
        "authProvider": "email",
        "emailVerified": true,
        "isActive": true,
        "orderCount": 5,
        "totalSpent": 1200.00,
        "createdAt": "2025-01-15T10:00:00.000Z",
        "lastLogin": "2025-11-27T10:30:00.000Z"
      }
      // ... more users
    ],
    "pagination": { ... }
  }
}
```

---

### 8.10 Admin: View User Details

**Endpoint:** `GET /admin/users/:userId`  
**Authentication:** Required (Admin)  
**Description:** Get detailed user information

**Success Response (200):**
```json
{
  "success": true,
  "data": {
    "user": {
      "id": "user-uuid",
      "email": "john@example.com",
      "firstName": "John",
      "lastName": "Doe",
      "displayName": "John Doe",
      "authProvider": "email",
      "emailVerified": true,
      "isActive": true,
      "isAdmin": false,
      "createdAt": "2025-01-15T10:00:00.000Z",
      "lastLogin": "2025-11-27T10:30:00.000Z"
    },
    "statistics": {
      "orderCount": 5,
      "totalSpent": 1200.00,
      "averageOrderValue": 240.00,
      "lastOrderDate": "2025-11-27T10:30:00.000Z"
    },
    "recentOrders": [
      {
        "orderNumber": "ORD-2025-000123",
        "total": 480.00,
        "status": "delivered",
        "createdAt": "2025-11-27T10:30:00.000Z"
      }
      // ... more orders
    ],
    "addresses": [ ... ]
  }
}
```

---

## 9. Miscellaneous Endpoints

### 9.1 Health Check

**Endpoint:** `GET /health`  
**Authentication:** Not required  
**Description:** Check API health status

**Success Response (200):**
```json
{
  "status": "ok",
  "timestamp": "2025-11-27T10:30:00.000Z",
  "uptime": 86400,  // seconds
  "version": "1.0.0",
  "services": {
    "database": "connected",
    "storage": "available",
    "payment": "operational"
  }
}
```

---

### 9.2 Get Categories

**Endpoint:** `GET /categories`  
**Authentication:** Not required  
**Description:** Get product categories tree

**Success Response (200):**
```json
{
  "success": true,
  "data": {
    "categories": [
      {
        "id": "cat-bowls",
        "slug": "bowls",
        "name": "Singing Bowls",
        "displayOrder": 1,
        "productCount": 25,
        "subcategories": [
          {
            "slug": "plain",
            "name": "Plain Singing Bowls",
            "productCount": 8
          },
          {
            "slug": "engraved",
            "name": "Engraved Singing Bowls",
            "productCount": 10
          }
          // ... more subcategories
        ]
      }
      // ... more main categories
    ]
  }
}
```

---

### 9.3 Contact Form

**Endpoint:** `POST /contact`  
**Authentication:** Not required  
**Description:** Submit contact form

**Request Body:**
```json
{
  "name": "John Doe",
  "email": "john@example.com",
  "subject": "Product inquiry",
  "message": "I would like to know more about...",
  "language": "en"
}
```

**Success Response (200):**
```json
{
  "success": true,
  "message": "Thank you for contacting us. We will respond within 24 hours."
}
```

**Side Effects:**
- Send email to support team
- Send confirmation email to customer
- Store in contact_messages table (optional)

---

### 9.4 Subscribe to Newsletter

**Endpoint:** `POST /newsletter/subscribe`  
**Authentication:** Not required  
**Description:** Subscribe to newsletter

**Request Body:**
```json
{
  "email": "john@example.com",
  "language": "en"
}
```

**Success Response (200):**
```json
{
  "success": true,
  "message": "Successfully subscribed to newsletter"
}
```

**Error Responses:**
- `409` - Email already subscribed

---

### 9.5 Get Shipping Rates

**Endpoint:** `POST /shipping/calculate`  
**Authentication:** Not required  
**Description:** Calculate shipping cost for cart

**Request Body:**
```json
{
  "items": [
    { "productId": "p1", "quantity": 2, "weight": 1.2 }
  ],
  "country": "FR",
  "postalCode": "75001"
}
```

**Success Response (200):**
```json
{
  "success": true,
  "data": {
    "subtotal": 480.00,
    "shippingCost": 0,
    "freeShippingThreshold": 200.00,
    "qualifiesForFreeShipping": true,
    "estimatedDeliveryDays": 3,
    "totalWeight": 2.4
  }
}
```

---

### 9.6 Validate Coupon Code (Optional)

**Endpoint:** `POST /coupons/validate`  
**Authentication:** Optional  
**Description:** Validate discount coupon

**Request Body:**
```json
{
  "code": "WELCOME10",
  "cartTotal": 480.00
}
```

**Success Response (200):**
```json
{
  "success": true,
  "data": {
    "coupon": {
      "code": "WELCOME10",
      "type": "percentage",  // or "fixed"
      "value": 10,           // 10% or 10 EUR
      "discountAmount": 48.00,
      "validUntil": "2025-12-31T23:59:59.000Z",
      "minimumPurchase": 100.00
    },
    "newTotal": 432.00
  }
}
```

**Error Responses:**
- `404` - Coupon not found
- `400` - Coupon expired
- `400` - Cart total below minimum
- `400` - Coupon already used (for single-use coupons)

---

## 10. Webhook Endpoints

### 10.1 Stripe Webhook

**Endpoint:** `POST /webhooks/stripe`  
**Authentication:** Stripe signature verification  
**Description:** Handle Stripe payment events

**Headers:**
```
Stripe-Signature: <signature>
Content-Type: application/json
```

**Events Handled:**
```typescript
- payment_intent.succeeded
- payment_intent.payment_failed
- payment_intent.canceled
- charge.refunded
- charge.dispute.created
```

**Process:**
1. Verify Stripe signature
2. Parse event type
3. Update order/payment status
4. Send customer notifications
5. Update inventory if needed

---

## 11. Rate Limiting

**Global Rate Limits:**
```
Anonymous users: 100 requests/15 minutes
Authenticated users: 300 requests/15 minutes
Admin users: 1000 requests/15 minutes
```

**Endpoint-Specific Limits:**
```
POST /auth/login: 5 attempts/15 minutes per IP
POST /auth/register: 3 attempts/hour per IP
POST /auth/forgot-password: 3 requests/hour per email
POST /orders: 10 orders/hour per user
POST /contact: 5 submissions/hour per IP
```

**Rate Limit Headers:**
```
X-RateLimit-Limit: 100
X-RateLimit-Remaining: 85
X-RateLimit-Reset: 1732707600  (Unix timestamp)
```

**Rate Limit Exceeded Response (429):**
```json
{
  "success": false,
  "error": {
    "code": "RATE_LIMIT_EXCEEDED",
    "message": "Too many requests. Please try again later.",
    "retryAfter": 300  // seconds
  }
}
```

---

## 12. API Versioning

**Current Version:** v1

**Version in URL:**
```
https://api.aumshop.com/api/v1/products
```

**Deprecation Notice:**
When a version is deprecated, include header:
```
X-API-Deprecated: true
X-API-Sunset-Date: 2026-12-31
X-API-Upgrade-Link: https://docs.aumshop.com/api/v2
```

---

## 13. Pagination Standards

**Query Parameters:**
```
page  - Current page (1-indexed)
limit - Items per page
```

**Response Structure:**
```json
{
  "items": [ ... ],
  "pagination": {
    "currentPage": 1,
    "totalPages": 5,
    "totalItems": 95,
    "itemsPerPage": 20,
    "hasNextPage": true,
    "hasPreviousPage": false,
    "firstItem": 1,
    "lastItem": 20
  }
}
```

**Link Headers (optional):**
```
Link: <https://api.aumshop.com/products?page=2>; rel="next",
      <https://api.aumshop.com/products?page=5>; rel="last",
      <https://api.aumshop.com/products?page=1>; rel="first"
```

---

**END OF PART 3B**

Continue to **BACKEND_SPECIFICATION_PART4_AUTH_SECURITY.md** for authentication implementation details and security measures.
