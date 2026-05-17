# Backend Specification for Tibetan Singing Bowls E-commerce Website
## Part 1: Project Overview & Architecture

**Document Version:** 1.0  
**Created:** November 27, 2025  
**Project:** AUMSHOP - Tibetan Singing Bowls E-commerce Platform  
**Frontend:** Angular 20.2.0 (TypeScript)  
**Target Deployment:** Cloud Platform (AWS/Google Cloud/Firebase)

---

## 📋 Table of Contents

This specification is divided into multiple parts:
- **Part 1** (This Document): Project Overview & Architecture
- **Part 2**: Data Models & Database Schema
- **Part 3**: API Endpoints & Routes
- **Part 4**: Authentication & Security
- **Part 5**: Payment Integration & Order Processing
- **Part 6**: Media Storage & File Management
- **Part 7**: Email Notifications & Admin Features

---

## 1. Executive Summary

### Business Context
**AUMSHOP** is an e-commerce platform specializing in:
- Tibetan singing bowls and sound healing instruments
- Wellness and spiritual products from Nepal and India
- Handcrafted items for meditation, sound therapy, and spiritual practice

### Target Market
- International customers interested in meditation and sound therapy
- Wellness practitioners and therapists
- Spiritual seekers and collectors
- Gift buyers for mindfulness enthusiasts

### Key Business Rules
1. **Free Shipping Threshold**: €200 (orders below pay €8.50 shipping)
2. **Multi-language Support**: English (EN), French (FR), German (DE), Spanish (ES)
3. **Multi-currency**: EUR as primary currency
4. **Inventory Management**: Real-time stock tracking
5. **Digital Products**: Support for gift cards (no physical shipping)
6. **Audio Samples**: Each singing bowl has audio preview files

---

## 2. Current Frontend Architecture

### Technology Stack
```
Framework: Angular 20.2.0
Language: TypeScript 5.7+
Build Tool: esbuild (Angular CLI)
Styling: Component-scoped CSS
Internationalization: @ngx-translate/core
State Management: RxJS with Services
```

### Current Frontend Structure
```
src/app/
├── models/              # TypeScript interfaces
│   ├── user.model.ts
│   └── order.model.ts
├── services/            # Business logic
│   ├── auth.service.ts
│   └── mock-database.service.ts  ← TO BE REPLACED
├── guards/
│   └── auth.guard.ts
├── home/                # Landing page
├── products/            # Product catalog
│   └── product-detail/  # Individual product pages
├── cart/                # Shopping cart
├── account/             # User account management
├── signin/              # Authentication
├── contact/             # Contact form
└── about/               # About page

assets/
├── i18n/                # Translation files (CRITICAL)
│   ├── en.json
│   ├── fr.json
│   ├── de.json
│   └── es.json
├── images/              # Product images
└── audio/               # Bowl sound samples
```

### Frontend-Backend Integration Points
The frontend currently uses **mock services** that need to be replaced with real API calls:

1. **AuthService** (`auth.service.ts`)
   - User login/registration
   - Session management
   - OAuth integration (Google)

2. **ProductCatalogService** (`product-catalog.ts`)
   - Product listing
   - Product details
   - Filtering and search

3. **CartService** (`cart.ts`)
   - Cart management (localStorage)
   - Order creation
   - Checkout process

4. **MockDatabaseService** (`mock-database.service.ts`)
   - User data storage (TO BE REPLACED)
   - Order history (TO BE REPLACED)

---

## 3. Backend Architecture Requirements

### 3.1 Backend Framework Options

#### Recommended: Node.js with Express or NestJS

**Option A: Express.js (Simpler, Faster Setup)**
```
Pros:
✅ Lightweight and flexible
✅ Large community and resources
✅ Easy to learn
✅ Fast development
✅ Perfect for REST APIs

Cons:
❌ Less structured (need to add architecture)
❌ Manual setup for many features
```

**Option B: NestJS (Structured, Enterprise-Ready)**
```
Pros:
✅ TypeScript native (matches Angular)
✅ Built-in architecture (modules, services, controllers)
✅ Excellent documentation
✅ Built-in validation, guards, interceptors
✅ Easy testing
✅ Scales well

Cons:
❌ Steeper learning curve
❌ More boilerplate initially
```

**Recommendation**: Use **NestJS** if you're comfortable with TypeScript and want long-term maintainability. Use **Express.js** if you need faster initial development.

### 3.2 Database Options

#### Recommended: PostgreSQL

**PostgreSQL (Relational Database)**
```
Best for:
✅ Complex queries (filtering products by multiple criteria)
✅ Strong data integrity (transactions, foreign keys)
✅ JSON support (for product metadata, translations)
✅ Full-text search capabilities
✅ Mature and battle-tested
✅ Free and open-source

Use cases in this project:
- Product catalog with complex relationships
- Order management with transactions
- User accounts with authentication
- Inventory tracking
```

**Alternative: MongoDB (NoSQL)**
```
Best for:
✅ Flexible schema (if product structure varies greatly)
✅ Fast development
✅ Horizontal scaling
✅ JSON-native storage

Note: PostgreSQL can handle JSON data, so MongoDB is optional
```

**Recommendation**: Use **PostgreSQL** for this project due to:
- Need for complex product filtering
- Transaction support for orders
- Strong data integrity requirements
- Relational nature of products, orders, and users

### 3.3 Cloud Platform Recommendations

#### Option 1: AWS (Amazon Web Services)
```
Services Required:
- EC2 or Elastic Beanstalk (Backend hosting)
- RDS PostgreSQL (Database)
- S3 (Media storage)
- CloudFront (CDN for images/audio)
- Cognito (Authentication) - Optional
- SES (Email service)
- API Gateway + Lambda (Alternative serverless architecture)

Pros:
✅ Industry standard
✅ Comprehensive services
✅ Great documentation
✅ Scalable

Cons:
❌ Complex for beginners
❌ Can be expensive
❌ Steeper learning curve

Estimated Monthly Cost (Small Scale):
- RDS PostgreSQL: $15-25
- EC2 t3.micro: $8-10
- S3 + CloudFront: $5-15
- Total: ~$30-50/month
```

#### Option 2: Google Cloud Platform (GCP)
```
Services Required:
- Cloud Run or App Engine (Backend hosting)
- Cloud SQL PostgreSQL (Database)
- Cloud Storage (Media files)
- Cloud CDN (Content delivery)
- Firebase Auth (Authentication)
- Brevo SMTP/Cloud Functions (Email)

Pros:
✅ Good integration with Firebase
✅ Generous free tier
✅ Modern interface
✅ Good for Angular apps

Cons:
❌ Smaller community than AWS
❌ Some services less mature

Estimated Monthly Cost (Small Scale):
- Cloud SQL: $7-15
- Cloud Run: $5-10 (pay per use)
- Cloud Storage: $3-8
- Total: ~$20-35/month
```

#### Option 3: Firebase (Google) - EASIEST START
```
Services:
- Firestore (NoSQL Database)
- Cloud Functions (Backend logic)
- Firebase Storage (Media files)
- Firebase Auth (Authentication)
- Firebase Hosting (Frontend hosting)

Pros:
✅ Fastest setup (can deploy in days)
✅ No server management
✅ Auto-scaling
✅ Great free tier
✅ Perfect for MVP

Cons:
❌ NoSQL mindset required
❌ Less control over backend logic
❌ Can be expensive at scale
❌ Vendor lock-in

Estimated Monthly Cost (Small Scale):
- Free tier covers most small-scale needs
- Paid: ~$25/month for moderate traffic
```

### 3.4 Recommended Technology Stack

```yaml
Backend Framework: NestJS (TypeScript)
Database: PostgreSQL 15+
ORM: TypeORM or Prisma
Cloud Platform: AWS or Google Cloud
Media Storage: AWS S3 or Google Cloud Storage
CDN: CloudFront or Google Cloud CDN
Authentication: JWT + OAuth2 (Google)
Payment Processing: Stripe (primary)
Email Service: Brevo SMTP or AWS SES
API Documentation: Swagger/OpenAPI
Testing: Jest (unit tests), Supertest (integration tests)
```

---

## 4. High-Level Architecture Diagram

```
┌─────────────────────────────────────────────────────────────┐
│                    CLIENT LAYER                              │
│  Angular 20 Frontend (Multi-language: EN, FR, DE, ES)       │
│  - Product Catalog   - Cart   - User Account   - Checkout   │
└────────────────────┬────────────────────────────────────────┘
                     │ HTTPS/REST API
                     │
┌────────────────────▼────────────────────────────────────────┐
│                   API GATEWAY / LOAD BALANCER                │
│           (AWS ALB / GCP Load Balancer / Nginx)             │
└────────────────────┬────────────────────────────────────────┘
                     │
┌────────────────────▼────────────────────────────────────────┐
│                  BACKEND API SERVER                          │
│                   (NestJS / Express)                         │
│                                                              │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐     │
│  │  Products    │  │    Users     │  │   Orders     │     │
│  │  Controller  │  │  Controller  │  │  Controller  │     │
│  └──────┬───────┘  └──────┬───────┘  └──────┬───────┘     │
│         │                  │                  │              │
│  ┌──────▼───────┐  ┌──────▼───────┐  ┌──────▼───────┐     │
│  │  Products    │  │    Users     │  │   Orders     │     │
│  │   Service    │  │   Service    │  │   Service    │     │
│  └──────┬───────┘  └──────┬───────┘  └──────┬───────┘     │
│         └──────────────────┴──────────────────┘              │
│                            │                                 │
└────────────────────────────┼─────────────────────────────────┘
                             │
              ┌──────────────┼──────────────┐
              │              │              │
      ┌───────▼──────┐  ┌───▼────────┐  ┌─▼──────────────┐
      │  PostgreSQL  │  │   AWS S3   │  │  Stripe API    │
      │   Database   │  │  / GCS     │  │  (Payments)    │
      │              │  │  (Media)   │  │                │
      │  - Products  │  │            │  └────────────────┘
      │  - Users     │  │  - Images  │
      │  - Orders    │  │  - Audio   │  ┌────────────────┐
      │  - Inventory │  │  - Videos  │  │  Email Service │
      └──────────────┘  └────────────┘  │  (SendGrid)    │
                                        └────────────────┘
```

---

## 5. Core Backend Modules/Services

### 5.1 Authentication Module
**Purpose**: Handle user registration, login, session management, OAuth

**Responsibilities**:
- User registration with email/password
- Email verification
- Login with email/password
- OAuth integration (Google Sign-In)
- JWT token generation and validation
- Password reset functionality
- Session management
- Role-based access control (admin vs. customer)

**Dependencies**:
- Database (User table)
- Email service (verification emails)
- JWT library
- OAuth2 library (Google)

### 5.2 Products Module
**Purpose**: Manage product catalog, filtering, search

**Responsibilities**:
- List all products with pagination
- Get product details by ID
- Filter products by category, type, chakra, price range
- Search products by name/description
- Get featured products
- Manage product inventory (stock levels)
- Product metadata (images, audio files, videos)
- Multi-language product data

**Dependencies**:
- Database (Products table)
- Media storage (images, audio, video URLs)
- Translation service

### 5.3 Cart & Orders Module
**Purpose**: Handle shopping cart and order processing

**Responsibilities**:
- Create/update/delete cart items
- Calculate cart totals
- Apply shipping rules (free over €200)
- Create orders from cart
- Order status management
- Order history retrieval
- Generate order confirmations
- Track inventory changes on order

**Dependencies**:
- Database (Orders, OrderItems tables)
- Payment processing service
- Email service (order confirmations)
- Inventory management

### 5.4 Payment Module
**Purpose**: Process payments securely

**Responsibilities**:
- Integrate with Stripe
- Create payment intents
- Handle payment confirmations
- Process refunds
- Store payment metadata (NOT card details)
- Handle webhooks from Stripe

**Dependencies**:
- Stripe API
- Database (Payment records)
- Order service

### 5.5 Media Management Module
**Purpose**: Handle product images, audio files, videos

**Responsibilities**:
- Upload media files to cloud storage
- Generate CDN URLs
- Manage media metadata
- Image optimization/resizing
- Audio file hosting
- Video streaming support

**Dependencies**:
- Cloud storage (S3/GCS)
- CDN (CloudFront/Cloud CDN)
- Image processing library

### 5.6 Email Notification Module
**Purpose**: Send transactional emails

**Responsibilities**:
- Welcome emails
- Email verification
- Password reset
- Order confirmations
- Shipping notifications
- Multi-language email templates

**Dependencies**:
- Email service (SendGrid/SES)
- Template engine
- Translation service

### 5.7 Admin Module
**Purpose**: Backend management interface

**Responsibilities**:
- Product CRUD operations
- Inventory management
- Order management
- User management
- Analytics dashboard (optional)

**Dependencies**:
- All other modules
- Admin authentication

---

## 6. API Design Principles

### 6.1 RESTful Standards
```
GET    /api/products          - List products
GET    /api/products/:id      - Get product details
POST   /api/products          - Create product (admin)
PUT    /api/products/:id      - Update product (admin)
DELETE /api/products/:id      - Delete product (admin)
```

### 6.2 Response Format
All API responses should follow a consistent format:

```json
{
  "success": true,
  "data": { ... },
  "message": "Operation successful",
  "timestamp": "2025-11-27T10:30:00Z"
}
```

Error responses:
```json
{
  "success": false,
  "error": {
    "code": "PRODUCT_NOT_FOUND",
    "message": "Product with ID 'p999' not found",
    "details": {}
  },
  "timestamp": "2025-11-27T10:30:00Z"
}
```

### 6.3 Status Codes
- `200 OK` - Successful GET, PUT, PATCH requests
- `201 Created` - Successful POST requests
- `204 No Content` - Successful DELETE requests
- `400 Bad Request` - Invalid input data
- `401 Unauthorized` - Missing or invalid authentication
- `403 Forbidden` - Authenticated but not authorized
- `404 Not Found` - Resource doesn't exist
- `409 Conflict` - Resource already exists or version conflict
- `500 Internal Server Error` - Server-side errors

### 6.4 Pagination
```json
GET /api/products?page=1&limit=20

Response:
{
  "success": true,
  "data": {
    "items": [...],
    "pagination": {
      "currentPage": 1,
      "totalPages": 5,
      "totalItems": 95,
      "itemsPerPage": 20,
      "hasNextPage": true,
      "hasPreviousPage": false
    }
  }
}
```

### 6.5 Filtering & Sorting
```
GET /api/products?category=bowls&type=engraved&chakra=heart&minPrice=100&maxPrice=300&sort=price&order=asc
```

---

## 7. Security Requirements

### 7.1 Authentication
- **JWT tokens** for session management
- **Access tokens**: Short-lived (15 minutes)
- **Refresh tokens**: Long-lived (7 days)
- **HTTPS only** for all API communications
- **OAuth2** for Google Sign-In

### 7.2 Data Protection
- **Password hashing**: bcrypt with salt (minimum 10 rounds)
- **Sensitive data encryption** at rest
- **SQL injection prevention**: Use parameterized queries / ORM
- **XSS protection**: Sanitize all user inputs
- **CSRF tokens** for state-changing operations

### 7.3 Rate Limiting
```
Login endpoints: 5 attempts per 15 minutes
API endpoints: 100 requests per minute per IP
Payment endpoints: 10 requests per minute per user
```

### 7.4 CORS Configuration
```typescript
// Allow frontend domains only
const allowedOrigins = [
  'http://localhost:4200',        // Development
  'https://www.aumshop.com',      // Production
  'https://aumshop.com'           // Production (www-less)
];
```

### 7.5 Environment Variables
Never hardcode sensitive data. Use environment variables:
```
DATABASE_URL=postgresql://user:pass@host:5432/dbname
JWT_SECRET=your-secret-key-here
JWT_REFRESH_SECRET=your-refresh-secret-here
STRIPE_SECRET_KEY=sk_live_...
AWS_ACCESS_KEY_ID=...
AWS_SECRET_ACCESS_KEY=...
BREVO_SMTP_USER=...
BREVO_SMTP_KEY=...
GOOGLE_OAUTH_CLIENT_ID=...
GOOGLE_OAUTH_CLIENT_SECRET=...
```

---

## 8. Performance Requirements

### 8.1 Response Times
- Product listing: < 200ms
- Product details: < 150ms
- Authentication: < 300ms
- Order creation: < 500ms
- Image loading: < 100ms (via CDN)

### 8.2 Caching Strategy
```
Product catalog: Cache for 5 minutes (Redis/Memcached)
Product images: CDN cache for 30 days
Audio files: CDN cache for 30 days
Translation files: Cache indefinitely
```

### 8.3 Database Optimization
- Index on frequently queried fields
- Connection pooling
- Query optimization
- Pagination for large datasets

---

## 9. Testing Requirements

### 9.1 Unit Tests
- Test all service methods
- Test validation logic
- Test business rules
- Target: >80% code coverage

### 9.2 Integration Tests
- Test API endpoints
- Test database operations
- Test external service integrations

### 9.3 E2E Tests
- Test complete user flows
- Test checkout process
- Test authentication flows

---

## 10. Deployment Requirements

### 10.1 CI/CD Pipeline
```
1. Code push to Git (main branch)
2. Run tests (unit + integration)
3. Build Docker image
4. Push to container registry
5. Deploy to staging environment
6. Run E2E tests
7. Deploy to production (manual approval)
```

### 10.2 Monitoring & Logging
- Application logs (Winston/Pino)
- Error tracking (Sentry)
- Performance monitoring (New Relic/DataDog)
- Uptime monitoring (Pingdom/UptimeRobot)

### 10.3 Backup Strategy
- Database backups: Daily (retained 30 days)
- Media files: Versioning enabled in S3/GCS
- Configuration backups: Version controlled in Git

---

## 11. Next Steps

After reviewing this overview document, proceed to:

1. **Part 2**: Data Models & Database Schema - Detailed table structures
2. **Part 3**: API Endpoints & Routes - Complete API specification
3. **Part 4**: Authentication & Security - Implementation details
4. **Part 5**: Payment Integration - Stripe integration guide
5. **Part 6**: Media Storage - File upload and CDN setup
6. **Part 7**: Email & Admin Features - Additional functionality

---

## 12. Quick Start Recommendations

For an LLM agent creating this backend from scratch:

### Phase 1: Foundation (Week 1)
1. Set up NestJS project structure
2. Configure PostgreSQL database
3. Create basic data models
4. Implement authentication (JWT + OAuth)

### Phase 2: Core Features (Week 2)
1. Products API (CRUD, filtering, search)
2. Cart functionality
3. Order creation (without payment)
4. User profile management

### Phase 3: E-commerce Features (Week 3)
1. Stripe payment integration
2. Email notifications
3. Media storage setup (S3/GCS)
4. Inventory management

### Phase 4: Polish & Deploy (Week 4)
1. Admin panel API
2. Testing (unit + integration)
3. Documentation
4. Cloud deployment
5. Monitoring setup

---

**END OF PART 1**

Continue to **BACKEND_SPECIFICATION_PART2_DATA_MODELS.md** for detailed database schema and models.
