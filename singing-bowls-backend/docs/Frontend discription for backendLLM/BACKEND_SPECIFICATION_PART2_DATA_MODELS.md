# Backend Specification for Tibetan Singing Bowls E-commerce Website
## Part 2: Data Models & Database Schema

**Document Version:** 1.0  
**Created:** November 27, 2025  
**Prerequisites:** Read Part 1 (Overview & Architecture)

---

## 📋 Table of Contents
1. [Database Overview](#1-database-overview)
2. [Entity Relationship Diagram](#2-entity-relationship-diagram)
3. [Table Schemas](#3-table-schemas)
4. [TypeScript Models](#4-typescript-models)
5. [Database Indexes](#5-database-indexes)
6. [Data Validation Rules](#6-data-validation-rules)
7. [Sample Data](#7-sample-data)

---

## 1. Database Overview

### 1.1 Database Choice: PostgreSQL 15+

**Why PostgreSQL?**
- Strong ACID compliance for financial transactions
- JSON/JSONB support for flexible product metadata
- Full-text search capabilities
- Excellent performance with proper indexing
- Wide cloud provider support (AWS RDS, Google Cloud SQL, etc.)

### 1.2 Schema Organization

```
singing_bowls_db/
├── public (default schema)
│   ├── users
│   ├── products
│   ├── categories
│   ├── orders
│   ├── order_items
│   ├── cart_items
│   ├── payments
│   ├── product_media
│   ├── product_translations
│   ├── user_addresses
│   ├── reviews (optional)
│   └── wishlist (optional)
```

### 1.3 Naming Conventions

```
Tables: snake_case, plural (e.g., users, order_items)
Columns: snake_case (e.g., first_name, created_at)
Primary Keys: id (SERIAL or UUID)
Foreign Keys: {table_name}_id (e.g., user_id, product_id)
Timestamps: created_at, updated_at (TIMESTAMPTZ)
Soft Deletes: deleted_at (TIMESTAMPTZ, nullable)
```

---

## 2. Entity Relationship Diagram

```
┌─────────────┐         ┌─────────────┐         ┌─────────────┐
│   USERS     │         │   ORDERS    │         │ ORDER_ITEMS │
│─────────────│         │─────────────│         │─────────────│
│ id (PK)     │────────<│ user_id (FK)│>───────<│ order_id(FK)│
│ email       │         │ id (PK)     │         │ id (PK)     │
│ password    │         │ status      │         │ product_id  │
│ first_name  │         │ subtotal    │         │ quantity    │
│ last_name   │         │ shipping    │         │ price       │
│ ...         │         │ total       │         │ ...         │
└──────┬──────┘         │ ...         │         └──────┬──────┘
       │                └─────────────┘                │
       │                                               │
       │                ┌─────────────┐                │
       │                │  PAYMENTS   │                │
       │                │─────────────│                │
       │               <│ order_id(FK)│                │
       │                │ id (PK)     │                │
       │                │ stripe_id   │                │
       │                │ amount      │                │
       │                │ status      │                │
       │                └─────────────┘                │
       │                                               │
       │                ┌─────────────┐                │
       │                │  PRODUCTS   │<───────────────┘
       │                │─────────────│
       │                │ id (PK)     │
       │                │ sku         │
       │                │ title       │
       │                │ category    │
       │                │ type        │
       │                │ chakra      │
       │                │ price       │
       │                │ stock_qty   │
       │                │ weight      │
       │                │ featured    │
       │                │ ...         │
       │                └──────┬──────┘
       │                       │
       │                       │
       │       ┌───────────────┼───────────────┐
       │       │               │               │
       │  ┌────▼─────┐  ┌──────▼──────┐  ┌────▼────────┐
       │  │ PRODUCT  │  │  PRODUCT_   │  │  CATEGORIES │
       │  │  MEDIA   │  │TRANSLATIONS │  │─────────────│
       │  │──────────│  │─────────────│  │ id (PK)     │
       │ <│product_id│ <│ product_id  │  │ slug        │
       │  │ type     │  │ language    │  │ parent_id   │
       │  │ url      │  │ title       │  │ ...         │
       │  │ ...      │  │ description │  └─────────────┘
       │  └──────────┘  │ ...         │
       │                └─────────────┘
       │
       │  ┌─────────────┐
       │  │CART_ITEMS   │
       │  │─────────────│
       └─>│ user_id (FK)│
          │ product_id  │
          │ quantity    │
          │ ...         │
          └─────────────┘

       ┌──────────────┐
       │USER_ADDRESSES│
       │──────────────│
       │ id (PK)      │
       │ user_id (FK) │<───┐
       │ is_default   │    │
       │ full_name    │    │
       │ address_line1│    │
       │ city         │    │
       │ postal_code  │    │
       │ country      │    └─────┐
       │ phone        │          │
       └──────────────┘          │
                            ┌────▼──────┐
                            │  USERS    │
                            │───────────│
                            │ id (PK)   │
                            └───────────┘
```

---

## 3. Table Schemas

### 3.1 Users Table

```sql
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255),  -- NULL for OAuth-only users
    first_name VARCHAR(100) NOT NULL,
    last_name VARCHAR(100) NOT NULL,
    display_name VARCHAR(200),
    photo_url VARCHAR(500),
    auth_provider VARCHAR(20) NOT NULL DEFAULT 'email',  -- 'email' | 'google'
    email_verified BOOLEAN DEFAULT FALSE,
    is_admin BOOLEAN DEFAULT FALSE,
    is_active BOOLEAN DEFAULT TRUE,
    last_login_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    deleted_at TIMESTAMPTZ  -- Soft delete
);

-- Indexes
CREATE INDEX idx_users_email ON users(email);
CREATE INDEX idx_users_auth_provider ON users(auth_provider);
CREATE INDEX idx_users_created_at ON users(created_at DESC);
```

**Constraints:**
- Email must be unique and valid format
- Password hash required for 'email' auth_provider
- Auth provider must be 'email' or 'google'

**Frontend Model Reference:**
```typescript
// From src/app/models/user.model.ts
export interface User {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  displayName: string;
  photoURL?: string;
  authProvider: 'email' | 'google';
  createdAt: Date;
  lastLogin: Date;
}
```

---

### 3.2 User Addresses Table

```sql
CREATE TABLE user_addresses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    full_name VARCHAR(200) NOT NULL,
    address_line1 VARCHAR(255) NOT NULL,
    address_line2 VARCHAR(255),
    city VARCHAR(100) NOT NULL,
    state_province VARCHAR(100),
    postal_code VARCHAR(20) NOT NULL,
    country VARCHAR(2) NOT NULL,  -- ISO 3166-1 alpha-2 (e.g., 'FR', 'DE', 'US')
    phone VARCHAR(20) NOT NULL,
    is_default BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Indexes
CREATE INDEX idx_user_addresses_user_id ON user_addresses(user_id);
CREATE INDEX idx_user_addresses_default ON user_addresses(user_id, is_default);

-- Constraint: Only one default address per user
CREATE UNIQUE INDEX idx_one_default_address_per_user 
ON user_addresses(user_id) 
WHERE is_default = TRUE;
```

**Frontend Model Reference:**
```typescript
// From src/app/models/order.model.ts
export interface ShippingAddress {
  fullName: string;
  addressLine1: string;
  addressLine2?: string;
  city: string;
  postalCode: string;
  country: string;
  phone: string;
}
```

---

### 3.3 Categories Table

```sql
CREATE TABLE categories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    slug VARCHAR(100) UNIQUE NOT NULL,  -- 'bowls', 'gongs', 'wellness', 'sound_instruments'
    parent_id UUID REFERENCES categories(id),
    display_order INTEGER DEFAULT 0,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Category translations (for multi-language support)
CREATE TABLE category_translations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    category_id UUID NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
    language VARCHAR(2) NOT NULL,  -- 'en', 'fr', 'de', 'es'
    name VARCHAR(200) NOT NULL,
    description TEXT,
    UNIQUE(category_id, language)
);

-- Indexes
CREATE INDEX idx_categories_slug ON categories(slug);
CREATE INDEX idx_categories_parent ON categories(parent_id);
CREATE INDEX idx_category_translations_lang ON category_translations(category_id, language);
```

**Category Hierarchy:**
```
Main Categories (parent_id = NULL):
- bowls (Singing Bowls)
- gongs (Gongs)
- wellness (Wellness)
- sound_instruments (Sound Instruments)
- gifts (Gift Cards)

Sub-categories (parent_id = category.id):
Bowls:
  - plain
  - engraved
  - full_moon
  - antique
  - accessories
  - large_volume

Gongs:
  - solar_gongs
  - lunar_gongs
  - gong_accessories

Wellness:
  - incense
  - statues
  - ayurveda
  - reflexology
  - malas
  - bracelets

Sound Instruments:
  - diapasons
  - crystal_bowls
  - cymbals_bells
  - drums
  - other
```

**Frontend Reference:**
```typescript
// From src/app/products/product-catalog.ts
export const CATEGORY_GROUPS: Record<string, string[]> = {
  bowls: ['plain', 'engraved', 'full_moon', 'antique', 'accessories', 'large_volume'],
  gongs: ['solar_gongs', 'lunar_gongs', 'gong_accessories'],
  wellness: ['incense', 'statues', 'ayurveda', 'reflexology', 'malas', 'bracelets'],
  sound_instruments: ['diapasons', 'crystal_bowls', 'cymbals_bells', 'drums', 'other'],
  gifts: ['gifts']
};
```

---

### 3.4 Products Table

```sql
CREATE TABLE products (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sku VARCHAR(50) UNIQUE NOT NULL,  -- 'AUM-P1', 'AUM-P2', etc.
    
    -- Product categorization
    category_slug VARCHAR(100) NOT NULL REFERENCES categories(slug),
    type_slug VARCHAR(100) NOT NULL,  -- 'plain', 'engraved', 'full_moon', etc.
    chakra VARCHAR(20),  -- 'root', 'sacral', 'solar', 'heart', 'throat', 'third', 'crown'
    
    -- Pricing and inventory
    price DECIMAL(10, 2) NOT NULL,
    stock_quantity INTEGER NOT NULL DEFAULT 0,
    weight DECIMAL(8, 3),  -- in kg
    
    -- Display properties
    background_gradient VARCHAR(255),  -- CSS gradient for card display
    featured BOOLEAN DEFAULT FALSE,
    is_active BOOLEAN DEFAULT TRUE,
    
    -- SEO
    slug VARCHAR(255) UNIQUE,  -- URL-friendly version of title
    
    -- Metadata (JSON for flexible attributes)
    metadata JSONB DEFAULT '{}',
    
    -- Timestamps
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    deleted_at TIMESTAMPTZ  -- Soft delete
);

-- Product translations (for multi-language support)
CREATE TABLE product_translations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    language VARCHAR(2) NOT NULL,  -- 'en', 'fr', 'de', 'es'
    title VARCHAR(255) NOT NULL,
    description TEXT,
    highlights TEXT[],  -- Array of highlight bullet points
    includes TEXT[],    -- Array of "what's included" items
    UNIQUE(product_id, language)
);

-- Indexes for products
CREATE INDEX idx_products_sku ON products(sku);
CREATE INDEX idx_products_category ON products(category_slug);
CREATE INDEX idx_products_type ON products(type_slug);
CREATE INDEX idx_products_chakra ON products(chakra);
CREATE INDEX idx_products_price ON products(price);
CREATE INDEX idx_products_stock ON products(stock_quantity);
CREATE INDEX idx_products_featured ON products(featured) WHERE featured = TRUE;
CREATE INDEX idx_products_active ON products(is_active) WHERE is_active = TRUE;
CREATE INDEX idx_products_slug ON products(slug);

-- Full-text search index
CREATE INDEX idx_product_translations_search ON product_translations 
USING gin(to_tsvector('english', title || ' ' || COALESCE(description, '')));
```

**Frontend Model Reference:**
```typescript
// From src/app/products/product-catalog.ts
export interface Product {
  id: string;
  title: string;
  type: string;
  chakra: ChakraKey;  // 'root' | 'sacral' | 'solar' | 'heart' | 'throat' | 'third' | 'crown'
  weight: number;
  price: number;
  bg: string;         // CSS gradient
  stockQuantity: number;
  featured?: boolean;
}

export type ChakraKey = 'root' | 'sacral' | 'solar' | 'heart' | 'throat' | 'third' | 'crown';
```

**Metadata JSONB Example:**
```json
{
  "manufacturer": "Nepal Artisans Co.",
  "origin": "Kathmandu, Nepal",
  "materials": ["Bronze", "Copper", "Tin"],
  "handcrafted": true,
  "sound_frequency": "432Hz",
  "diameter_cm": 18,
  "height_cm": 8
}
```

---

### 3.5 Product Media Table

```sql
CREATE TABLE product_media (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    media_type VARCHAR(20) NOT NULL,  -- 'image', 'audio', 'video'
    url VARCHAR(500) NOT NULL,  -- Full URL to media (S3/GCS)
    display_order INTEGER DEFAULT 0,
    is_primary BOOLEAN DEFAULT FALSE,  -- Primary image for product card
    alt_text VARCHAR(255),  -- For accessibility
    file_size_bytes INTEGER,
    mime_type VARCHAR(100),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Indexes
CREATE INDEX idx_product_media_product ON product_media(product_id);
CREATE INDEX idx_product_media_type ON product_media(product_id, media_type);
CREATE INDEX idx_product_media_primary ON product_media(product_id, is_primary) 
WHERE is_primary = TRUE;

-- Constraint: Only one primary image per product
CREATE UNIQUE INDEX idx_one_primary_image_per_product 
ON product_media(product_id) 
WHERE is_primary = TRUE AND media_type = 'image';
```

**Frontend Model Reference:**
```typescript
// From src/app/products/product-catalog.ts
export interface ProductMeta {
  descriptionKey: string;
  highlightsKeys: string[];
  includesKeys: string[];
  gallery: string[];      // Image URLs
  audio?: string;         // Audio file URL
  videos?: string[];      // Video URLs
}

export interface ProductMediaItem {
  type: 'image' | 'video';
  src: string;
  poster?: string;  // Thumbnail for videos
}
```

**Example Records:**
```sql
-- Image for product p1
INSERT INTO product_media (product_id, media_type, url, display_order, is_primary)
VALUES ('p1-uuid', 'image', 'https://cdn.aumshop.com/products/bowl-engraved-001.jpg', 1, true);

-- Audio sample for product p1
INSERT INTO product_media (product_id, media_type, url, display_order)
VALUES ('p1-uuid', 'audio', 'https://cdn.aumshop.com/audio/bowl-engraved-001.mp3', 1);

-- Video for product p1
INSERT INTO product_media (product_id, media_type, url, display_order)
VALUES ('p1-uuid', 'video', 'https://cdn.aumshop.com/videos/bowl-engraved-001.mp4', 2);
```

---

### 3.6 Cart Items Table

```sql
CREATE TABLE cart_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,  -- NULL for guest carts
    session_id UUID,  -- For guest checkout
    product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0),
    price_at_add DECIMAL(10, 2) NOT NULL,  -- Price when added to cart
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(user_id, product_id),  -- One cart item per product per user
    UNIQUE(session_id, product_id)  -- One cart item per product per guest session
);

-- Indexes
CREATE INDEX idx_cart_items_user ON cart_items(user_id);
CREATE INDEX idx_cart_items_session ON cart_items(session_id);
CREATE INDEX idx_cart_items_product ON cart_items(product_id);

-- Auto-cleanup old guest carts (run daily)
-- DELETE FROM cart_items WHERE session_id IS NOT NULL AND updated_at < NOW() - INTERVAL '30 days';
```

**Frontend Model Reference:**
```typescript
// From src/app/cart/cart.ts
export interface CartItem {
  id: string;
  title: string;
  price: number;
  quantity: number;
  image: string;
}
```

**Business Rules:**
1. Guest users: Identified by session_id (generate on frontend)
2. Logged-in users: Identified by user_id
3. When guest logs in: Merge session cart with user cart
4. Store `price_at_add` to handle price changes
5. Auto-cleanup old guest carts after 30 days

---

### 3.7 Orders Table

```sql
CREATE TABLE orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_number VARCHAR(50) UNIQUE NOT NULL,  -- Human-readable: 'ORD-2025-001234'
    user_id UUID REFERENCES users(id),  -- NULL for guest checkout
    
    -- Order status
    status VARCHAR(20) NOT NULL DEFAULT 'pending',
    -- Possible values: 'pending', 'processing', 'payment_failed', 'paid', 
    --                  'shipped', 'delivered', 'cancelled', 'refunded'
    
    -- Customer information (for guest checkout)
    customer_email VARCHAR(255) NOT NULL,
    customer_first_name VARCHAR(100) NOT NULL,
    customer_last_name VARCHAR(100) NOT NULL,
    
    -- Shipping address (denormalized for order history)
    shipping_full_name VARCHAR(200) NOT NULL,
    shipping_address_line1 VARCHAR(255) NOT NULL,
    shipping_address_line2 VARCHAR(255),
    shipping_city VARCHAR(100) NOT NULL,
    shipping_state_province VARCHAR(100),
    shipping_postal_code VARCHAR(20) NOT NULL,
    shipping_country VARCHAR(2) NOT NULL,
    shipping_phone VARCHAR(20) NOT NULL,
    
    -- Pricing
    subtotal DECIMAL(10, 2) NOT NULL,
    shipping_cost DECIMAL(10, 2) NOT NULL,
    tax_amount DECIMAL(10, 2) DEFAULT 0,
    discount_amount DECIMAL(10, 2) DEFAULT 0,
    total_amount DECIMAL(10, 2) NOT NULL,
    currency VARCHAR(3) DEFAULT 'EUR',
    
    -- Shipping tracking
    tracking_number VARCHAR(100),
    carrier VARCHAR(50),
    estimated_delivery_date DATE,
    shipped_at TIMESTAMPTZ,
    delivered_at TIMESTAMPTZ,
    
    -- Notes
    customer_notes TEXT,
    admin_notes TEXT,
    
    -- Timestamps
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    cancelled_at TIMESTAMPTZ
);

-- Indexes
CREATE INDEX idx_orders_order_number ON orders(order_number);
CREATE INDEX idx_orders_user ON orders(user_id);
CREATE INDEX idx_orders_email ON orders(customer_email);
CREATE INDEX idx_orders_status ON orders(status);
CREATE INDEX idx_orders_created ON orders(created_at DESC);
CREATE INDEX idx_orders_tracking ON orders(tracking_number);
```

**Order Number Format:** `ORD-YYYY-NNNNNN`
- Example: `ORD-2025-000001`
- Sequential within each year
- Implement using PostgreSQL sequence

**Frontend Model Reference:**
```typescript
// From src/app/models/order.model.ts
export type OrderStatus = 'pending' | 'processing' | 'shipped' | 'delivered' | 'cancelled';

export interface Order {
  id: string;
  userId: string;
  items: CartItem[];
  subtotal: number;
  shipping: number;
  total: number;
  status: OrderStatus;
  orderDate: Date;
  shippingAddress: ShippingAddress;
  trackingNumber?: string;
  estimatedDelivery?: Date;
}
```

**Shipping Cost Calculation:**
```typescript
// Business rule from frontend
const FREE_SHIPPING_THRESHOLD = 200; // EUR
const SHIPPING_COST = 8.50; // EUR

function calculateShipping(subtotal: number): number {
  return subtotal >= FREE_SHIPPING_THRESHOLD ? 0 : SHIPPING_COST;
}
```

---

### 3.8 Order Items Table

```sql
CREATE TABLE order_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    product_id UUID REFERENCES products(id),  -- NULL if product deleted
    
    -- Snapshot of product at time of order (denormalized)
    sku VARCHAR(50) NOT NULL,
    product_title VARCHAR(255) NOT NULL,
    product_type VARCHAR(100),
    chakra VARCHAR(20),
    weight DECIMAL(8, 3),
    
    -- Pricing
    unit_price DECIMAL(10, 2) NOT NULL,
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    line_total DECIMAL(10, 2) NOT NULL,  -- unit_price * quantity
    
    -- Media snapshot
    product_image_url VARCHAR(500),
    
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Indexes
CREATE INDEX idx_order_items_order ON order_items(order_id);
CREATE INDEX idx_order_items_product ON order_items(product_id);
```

**Why Denormalize?**
- Products may change price/name after order
- Product may be deleted
- Order history must remain accurate
- Performance: No need to join products table for order history

---

### 3.9 Payments Table

```sql
CREATE TABLE payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    
    -- Payment gateway information
    payment_provider VARCHAR(50) NOT NULL DEFAULT 'stripe',  -- 'stripe', 'paypal', etc.
    transaction_id VARCHAR(255) UNIQUE NOT NULL,  -- Stripe payment intent ID
    
    -- Payment details
    amount DECIMAL(10, 2) NOT NULL,
    currency VARCHAR(3) DEFAULT 'EUR',
    status VARCHAR(20) NOT NULL,
    -- Possible values: 'pending', 'processing', 'succeeded', 'failed', 'refunded', 'cancelled'
    
    -- Payment method (DO NOT store card details)
    payment_method_type VARCHAR(50),  -- 'card', 'paypal', etc.
    last4_digits VARCHAR(4),  -- Last 4 digits of card (for display only)
    card_brand VARCHAR(20),  -- 'visa', 'mastercard', etc.
    
    -- Failure information
    failure_code VARCHAR(100),
    failure_message TEXT,
    
    -- Refund information
    refund_amount DECIMAL(10, 2) DEFAULT 0,
    refund_reason TEXT,
    refunded_at TIMESTAMPTZ,
    
    -- Metadata
    metadata JSONB DEFAULT '{}',
    
    -- Timestamps
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    paid_at TIMESTAMPTZ
);

-- Indexes
CREATE INDEX idx_payments_order ON payments(order_id);
CREATE INDEX idx_payments_transaction ON payments(transaction_id);
CREATE INDEX idx_payments_status ON payments(status);
CREATE INDEX idx_payments_created ON payments(created_at DESC);
```

**Security Note:** 
- NEVER store full card numbers
- NEVER store CVV/CVC codes
- Only store Stripe token/ID
- PCI compliance handled by Stripe

---

### 3.10 Optional Tables

#### 3.10.1 Product Reviews (Optional)

```sql
CREATE TABLE product_reviews (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    order_id UUID REFERENCES orders(id),  -- Verify purchase
    
    rating INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
    title VARCHAR(255),
    comment TEXT,
    
    is_verified_purchase BOOLEAN DEFAULT FALSE,
    is_approved BOOLEAN DEFAULT FALSE,  -- Admin moderation
    
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    
    UNIQUE(user_id, product_id)  -- One review per product per user
);

CREATE INDEX idx_reviews_product ON product_reviews(product_id);
CREATE INDEX idx_reviews_user ON product_reviews(user_id);
CREATE INDEX idx_reviews_approved ON product_reviews(is_approved) WHERE is_approved = TRUE;
```

#### 3.10.2 Wishlist (Optional)

```sql
CREATE TABLE wishlist_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(user_id, product_id)
);

CREATE INDEX idx_wishlist_user ON wishlist_items(user_id);
CREATE INDEX idx_wishlist_product ON wishlist_items(product_id);
```

#### 3.10.3 Admin Activity Log (Optional)

```sql
CREATE TABLE admin_activity_log (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    admin_user_id UUID NOT NULL REFERENCES users(id),
    action VARCHAR(50) NOT NULL,  -- 'create_product', 'update_order', etc.
    entity_type VARCHAR(50),  -- 'product', 'order', 'user'
    entity_id UUID,
    changes JSONB,  -- Old and new values
    ip_address INET,
    user_agent TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_admin_log_user ON admin_activity_log(admin_user_id);
CREATE INDEX idx_admin_log_entity ON admin_activity_log(entity_type, entity_id);
CREATE INDEX idx_admin_log_created ON admin_activity_log(created_at DESC);
```

---

## 4. TypeScript Models

### 4.1 Backend DTOs (Data Transfer Objects)

These are TypeScript interfaces for the NestJS backend:

```typescript
// src/users/entities/user.entity.ts
export class User {
  id: string;
  email: string;
  passwordHash?: string;
  firstName: string;
  lastName: string;
  displayName: string;
  photoUrl?: string;
  authProvider: 'email' | 'google';
  emailVerified: boolean;
  isAdmin: boolean;
  isActive: boolean;
  lastLoginAt?: Date;
  createdAt: Date;
  updatedAt: Date;
  deletedAt?: Date;
}

// src/users/dto/create-user.dto.ts
export class CreateUserDto {
  @IsEmail()
  email: string;

  @IsString()
  @MinLength(8)
  password?: string;  // Optional for OAuth users

  @IsString()
  @MinLength(2)
  firstName: string;

  @IsString()
  @MinLength(2)
  lastName: string;

  @IsEnum(['email', 'google'])
  authProvider: 'email' | 'google';
}

// src/products/entities/product.entity.ts
export class Product {
  id: string;
  sku: string;
  categorySlug: string;
  typeSlug: string;
  chakra?: string;
  price: number;
  stockQuantity: number;
  weight?: number;
  backgroundGradient?: string;
  featured: boolean;
  isActive: boolean;
  slug: string;
  metadata: Record<string, any>;
  createdAt: Date;
  updatedAt: Date;
  deletedAt?: Date;
  
  // Relations
  translations?: ProductTranslation[];
  media?: ProductMedia[];
}

// src/products/entities/product-translation.entity.ts
export class ProductTranslation {
  id: string;
  productId: string;
  language: 'en' | 'fr' | 'de' | 'es';
  title: string;
  description?: string;
  highlights: string[];
  includes: string[];
}

// src/products/entities/product-media.entity.ts
export class ProductMedia {
  id: string;
  productId: string;
  mediaType: 'image' | 'audio' | 'video';
  url: string;
  displayOrder: number;
  isPrimary: boolean;
  altText?: string;
  fileSizeBytes?: number;
  mimeType?: string;
  createdAt: Date;
}

// src/orders/entities/order.entity.ts
export class Order {
  id: string;
  orderNumber: string;
  userId?: string;
  status: OrderStatus;
  customerEmail: string;
  customerFirstName: string;
  customerLastName: string;
  shippingFullName: string;
  shippingAddressLine1: string;
  shippingAddressLine2?: string;
  shippingCity: string;
  shippingStateProvince?: string;
  shippingPostalCode: string;
  shippingCountry: string;
  shippingPhone: string;
  subtotal: number;
  shippingCost: number;
  taxAmount: number;
  discountAmount: number;
  totalAmount: number;
  currency: string;
  trackingNumber?: string;
  carrier?: string;
  estimatedDeliveryDate?: Date;
  shippedAt?: Date;
  deliveredAt?: Date;
  customerNotes?: string;
  adminNotes?: string;
  createdAt: Date;
  updatedAt: Date;
  cancelledAt?: Date;
  
  // Relations
  items?: OrderItem[];
  payments?: Payment[];
}

export enum OrderStatus {
  PENDING = 'pending',
  PROCESSING = 'processing',
  PAYMENT_FAILED = 'payment_failed',
  PAID = 'paid',
  SHIPPED = 'shipped',
  DELIVERED = 'delivered',
  CANCELLED = 'cancelled',
  REFUNDED = 'refunded'
}

// src/orders/entities/order-item.entity.ts
export class OrderItem {
  id: string;
  orderId: string;
  productId?: string;
  sku: string;
  productTitle: string;
  productType?: string;
  chakra?: string;
  weight?: number;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
  productImageUrl?: string;
  createdAt: Date;
}

// src/payments/entities/payment.entity.ts
export class Payment {
  id: string;
  orderId: string;
  paymentProvider: string;
  transactionId: string;
  amount: number;
  currency: string;
  status: PaymentStatus;
  paymentMethodType?: string;
  last4Digits?: string;
  cardBrand?: string;
  failureCode?: string;
  failureMessage?: string;
  refundAmount: number;
  refundReason?: string;
  refundedAt?: Date;
  metadata: Record<string, any>;
  createdAt: Date;
  updatedAt: Date;
  paidAt?: Date;
}

export enum PaymentStatus {
  PENDING = 'pending',
  PROCESSING = 'processing',
  SUCCEEDED = 'succeeded',
  FAILED = 'failed',
  REFUNDED = 'refunded',
  CANCELLED = 'cancelled'
}
```

---

## 5. Database Indexes

### 5.1 Performance Optimization

**Critical Indexes:**
```sql
-- Products: Search and filtering
CREATE INDEX idx_products_category_type ON products(category_slug, type_slug);
CREATE INDEX idx_products_price_range ON products(price) WHERE is_active = TRUE;
CREATE INDEX idx_products_in_stock ON products(stock_quantity) WHERE stock_quantity > 0;

-- Orders: User order history
CREATE INDEX idx_orders_user_date ON orders(user_id, created_at DESC);
CREATE INDEX idx_orders_email_date ON orders(customer_email, created_at DESC);

-- Payments: Transaction lookup
CREATE INDEX idx_payments_order_status ON payments(order_id, status);

-- Full-text search
CREATE INDEX idx_products_fulltext ON product_translations 
USING gin(to_tsvector('english', title || ' ' || COALESCE(description, '')));
```

### 5.2 Composite Indexes

```sql
-- Multi-column searches
CREATE INDEX idx_products_featured_category ON products(featured, category_slug) 
WHERE featured = TRUE AND is_active = TRUE;

CREATE INDEX idx_orders_status_date ON orders(status, created_at DESC);
```

---

## 6. Data Validation Rules

### 6.1 Business Validation

```typescript
// Product validation
- SKU: Must be unique, format "AUM-XXXX"
- Price: Must be > 0, max 2 decimal places
- Stock: Must be >= 0 (integer)
- Weight: Must be > 0 (if provided)
- Chakra: Must be one of valid chakra types
- Category/Type: Must exist in category table

// Order validation
- Subtotal: Must equal sum of order items
- Total: Must equal subtotal + shipping - discount + tax
- Shipping address: All required fields must be present
- Customer email: Must be valid email format

// Payment validation
- Amount: Must match order total
- Transaction ID: Must be unique
- Status transitions: Follow valid state machine
```

### 6.2 Referential Integrity

```sql
-- Cascade deletes
- Delete user → Delete addresses, cart items
- Delete product → Keep order items (denormalized)
- Delete order → Delete order items, payments

-- Prevent deletes
- Cannot delete category if products exist
- Cannot delete product with pending orders
```

---

## 7. Sample Data

### 7.1 Seed Data Script

```sql
-- Insert main categories
INSERT INTO categories (id, slug, display_order) VALUES
('cat-bowls', 'bowls', 1),
('cat-gongs', 'gongs', 2),
('cat-wellness', 'wellness', 3),
('cat-instruments', 'sound_instruments', 4),
('cat-gifts', 'gifts', 5);

-- Insert category translations
INSERT INTO category_translations (category_id, language, name) VALUES
('cat-bowls', 'en', 'Singing Bowls'),
('cat-bowls', 'fr', 'Bols Chantants'),
('cat-bowls', 'de', 'Klangschalen'),
('cat-bowls', 'es', 'Cuencos Tibetanos'),
-- ... more translations

-- Insert sample product
INSERT INTO products (id, sku, category_slug, type_slug, chakra, price, stock_quantity, weight, featured) VALUES
('p1', 'AUM-P1', 'bowls', 'engraved', 'heart', 240.00, 5, 1.2, true);

-- Insert product translations
INSERT INTO product_translations (product_id, language, title, description, highlights, includes) VALUES
('p1', 'en', 'Flower of Life Engraved Bowl 1.2kg', 
 'Beautifully hand-engraved Tibetan singing bowl...', 
 ARRAY['Hand-hammered by Nepalese artisans', 'Pure, resonant tone', 'Fair trade certified'],
 ARRAY['Cushion', 'Mallet', 'Care card']);

-- Insert product media
INSERT INTO product_media (product_id, media_type, url, display_order, is_primary) VALUES
('p1', 'image', 'https://cdn.aumshop.com/products/bowl-engraved-001.jpg', 1, true),
('p1', 'audio', 'https://cdn.aumshop.com/audio/bowl-engraved-001.mp3', 2, false);
```

---

**END OF PART 2**

Continue to **BACKEND_SPECIFICATION_PART3_API_ENDPOINTS.md** for detailed API specifications.
