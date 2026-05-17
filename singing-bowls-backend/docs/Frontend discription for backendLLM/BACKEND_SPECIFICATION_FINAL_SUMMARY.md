# Backend Specification for Tibetan Singing Bowls E-commerce Website
## Final Summary & Quick Start Guide

**Document Version:** 1.0  
**Created:** November 27, 2025  
**Complete Specification Package**

---

## 📋 Complete Documentation Index

This backend specification is divided into the following documents:

1. **BACKEND_SPECIFICATION_PART1_OVERVIEW.md**
   - Project overview and business context
   - Technology stack recommendations
   - High-level architecture
   - Backend modules overview
   - Cloud platform comparisons

2. **BACKEND_SPECIFICATION_PART2_DATA_MODELS.md**
   - Complete database schema (PostgreSQL)
   - All table structures with constraints
   - Entity relationships
   - TypeScript models/interfaces
   - Database indexes
   - Sample data

3. **BACKEND_SPECIFICATION_PART3_API_ENDPOINTS.md**
   - Authentication endpoints (register, login, OAuth)
   - Products endpoints (list, details, search)
   - Cart endpoints (CRUD operations)
   - Orders endpoints (create, track, manage)

4. **BACKEND_SPECIFICATION_PART3B_API_CONTINUED.md**
   - User account endpoints
   - Payment endpoints (Stripe integration)
   - Admin endpoints (dashboard, management)
   - Miscellaneous endpoints (health check, contact, etc.)
   - Rate limiting and API versioning

5. **BACKEND_SPECIFICATION_PART4_AUTH_SECURITY.md**
   - JWT implementation
   - Password hashing (bcrypt)
   - Google OAuth integration
   - Email verification and password reset
   - Security best practices
   - Payment integration (Stripe)
   - Email system (Brevo SMTP)
   - Media storage (AWS S3/GCS)

6. **This Document** - Quick Start & Deployment Guide

---

## 🚀 Quick Start for LLM Agent

### Phase 1: Project Setup (Day 1)

**1. Initialize NestJS Project**
```bash
npm install -g @nestjs/cli
nest new singing-bowls-backend
cd singing-bowls-backend
```

**2. Install Core Dependencies**
```bash
# Database
npm install @nestjs/typeorm typeorm pg

# Configuration
npm install @nestjs/config

# Authentication
npm install @nestjs/passport passport passport-jwt @nestjs/jwt bcrypt
npm install --save-dev @types/bcrypt @types/passport-jwt

# Validation
npm install class-validator class-transformer

# Google OAuth
npm install passport-google-oauth20
npm install --save-dev @types/passport-google-oauth20

# Stripe
npm install stripe @nestjs/stripe

# Email
npm install @nestjs-modules/mailer nodemailer handlebars
npm install --save-dev @types/nodemailer

# Media/File Upload
npm install @nestjs/platform-express multer sharp aws-sdk
npm install --save-dev @types/multer @types/sharp

# Security
npm install helmet @nestjs/throttler sanitize-html

# Utilities
npm install uuid
npm install --save-dev @types/uuid
```

**3. Environment Configuration**
Create `.env` file:
```env
# Database
DATABASE_URL=postgresql://user:password@localhost:5432/singing_bowls_db
DB_HOST=localhost
DB_PORT=5432
DB_USERNAME=postgres
DB_PASSWORD=your_password
DB_NAME=singing_bowls_db

# JWT Secrets
JWT_SECRET=your-super-secret-jwt-key-change-this-in-production
JWT_REFRESH_SECRET=your-refresh-secret-key-change-this-too
JWT_EXPIRATION=15m
JWT_REFRESH_EXPIRATION=7d

# Stripe
STRIPE_SECRET_KEY=sk_test_your_key_here
STRIPE_PUBLISHABLE_KEY=pk_test_your_key_here
STRIPE_WEBHOOK_SECRET=whsec_your_webhook_secret

# Google OAuth
GOOGLE_OAUTH_CLIENT_ID=your-client-id.apps.googleusercontent.com
GOOGLE_OAUTH_CLIENT_SECRET=your-client-secret
GOOGLE_OAUTH_CALLBACK_URL=http://localhost:3000/auth/google/callback

# Email (Brevo SMTP)
BREVO_SMTP_USER=your_brevo_email@example.com
BREVO_SMTP_KEY=your_brevo_smtp_key

# AWS S3
AWS_ACCESS_KEY_ID=your_access_key
AWS_SECRET_ACCESS_KEY=your_secret_key
AWS_REGION=us-east-1
AWS_S3_BUCKET=aumshop-media
CDN_URL=https://cdn.aumshop.com

# Frontend URL
FRONTEND_URL=http://localhost:4200

# Server
PORT=3000
NODE_ENV=development
```

---

### Phase 2: Database Setup (Day 1-2)

**1. Create PostgreSQL Database**
```sql
CREATE DATABASE singing_bowls_db;
CREATE USER singing_bowls_user WITH PASSWORD 'secure_password';
GRANT ALL PRIVILEGES ON DATABASE singing_bowls_db TO singing_bowls_user;
```

**2. Run Migration Scripts**

Use the SQL schemas from Part 2 to create all tables:
- users
- user_addresses
- categories
- category_translations
- products
- product_translations
- product_media
- cart_items
- orders
- order_items
- payments

**3. Seed Initial Data**

Insert:
- Main categories (bowls, gongs, wellness, sound_instruments, gifts)
- Category translations (en, fr, de, es)
- Sample products (can import from frontend PRODUCTS array)
- Admin user

```sql
-- Create admin user
INSERT INTO users (
  id, email, password_hash, first_name, last_name, 
  display_name, auth_provider, email_verified, is_admin
) VALUES (
  gen_random_uuid(),
  'admin@aumshop.com',
  '$2b$12$hashed_password_here',  -- Use bcrypt to hash 'Admin123!'
  'Admin',
  'User',
  'Admin User',
  'email',
  true,
  true
);
```

---

### Phase 3: Core Module Implementation (Day 2-5)

**Module Creation Order:**

1. **Config Module** - Environment configuration
2. **Database Module** - TypeORM setup
3. **Users Module** - User entity and service
4. **Auth Module** - Authentication logic
5. **Products Module** - Product catalog
6. **Cart Module** - Shopping cart
7. **Orders Module** - Order management
8. **Payments Module** - Stripe integration
9. **Email Module** - Email notifications
10. **Media Module** - File uploads

**Generate Modules:**
```bash
nest g module config
nest g module database
nest g module users
nest g module auth
nest g module products
nest g module cart
nest g module orders
nest g module payments
nest g module email
nest g module media
nest g module admin
```

---

### Phase 4: Entity & DTO Creation (Day 3-4)

**Example: User Module Structure**
```
src/users/
├── entities/
│   ├── user.entity.ts
│   └── user-address.entity.ts
├── dto/
│   ├── create-user.dto.ts
│   ├── update-user.dto.ts
│   └── user-response.dto.ts
├── users.controller.ts
├── users.service.ts
└── users.module.ts
```

**User Entity (TypeORM):**
```typescript
// src/users/entities/user.entity.ts
import { Entity, Column, PrimaryGeneratedColumn, CreateDateColumn, UpdateDateColumn } from 'typeorm';

@Entity('users')
export class User {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ unique: true })
  email: string;

  @Column({ nullable: true, name: 'password_hash' })
  passwordHash?: string;

  @Column({ name: 'first_name' })
  firstName: string;

  @Column({ name: 'last_name' })
  lastName: string;

  @Column({ name: 'display_name' })
  displayName: string;

  @Column({ nullable: true, name: 'photo_url' })
  photoURL?: string;

  @Column({ name: 'auth_provider', default: 'email' })
  authProvider: string;

  @Column({ name: 'email_verified', default: false })
  emailVerified: boolean;

  @Column({ name: 'is_admin', default: false })
  isAdmin: boolean;

  @Column({ name: 'is_active', default: true })
  isActive: boolean;

  @Column({ nullable: true, name: 'last_login_at', type: 'timestamptz' })
  lastLoginAt?: Date;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;

  @Column({ nullable: true, name: 'deleted_at', type: 'timestamptz' })
  deletedAt?: Date;
}
```

---

### Phase 5: API Implementation (Day 5-10)

Follow the API specifications from Part 3 and 3B to implement:

1. **Auth Controller** - All authentication endpoints
2. **Products Controller** - Product listing, filtering, search
3. **Cart Controller** - Cart management
4. **Orders Controller** - Order creation and tracking
5. **Users Controller** - User profile and addresses
6. **Payments Controller** - Payment intent and webhooks
7. **Admin Controller** - Admin dashboard and management

**Example Controller:**
```typescript
// src/products/products.controller.ts
import { Controller, Get, Query, Param, UseGuards } from '@nestjs/common';
import { ProductsService } from './products.service';
import { GetProductsDto } from './dto/get-products.dto';

@Controller('products')
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  @Get()
  async findAll(@Query() query: GetProductsDto) {
    return this.productsService.findAll(query);
  }

  @Get(':id')
  async findOne(@Param('id') id: string) {
    return this.productsService.findOne(id);
  }
}
```

---

### Phase 6: Testing (Day 11-12)

**Unit Tests Example:**
```typescript
// src/products/products.service.spec.ts
import { Test, TestingModule } from '@nestjs/testing';
import { ProductsService } from './products.service';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Product } from './entities/product.entity';

describe('ProductsService', () => {
  let service: ProductsService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProductsService,
        {
          provide: getRepositoryToken(Product),
          useValue: {
            find: jest.fn(),
            findOne: jest.fn(),
            save: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<ProductsService>(ProductsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('findAll', () => {
    it('should return an array of products', async () => {
      // Test implementation
    });
  });
});
```

**Run Tests:**
```bash
npm run test
npm run test:cov  # With coverage
npm run test:e2e  # End-to-end tests
```

---

### Phase 7: Deployment (Day 13-14)

**Option A: AWS Deployment**

1. **Setup RDS PostgreSQL**
   - Create RDS instance (PostgreSQL 15)
   - Configure security groups
   - Run migrations

2. **Setup S3 & CloudFront**
   - Create S3 bucket for media
   - Setup CloudFront CDN
   - Configure CORS

3. **Deploy Backend to Elastic Beanstalk**
   ```bash
   eb init
   eb create singing-bowls-api-prod
   eb deploy
   ```

4. **Environment Variables**
   - Set all production variables in EB console
   - Use AWS Secrets Manager for sensitive data

**Option B: Google Cloud Deployment**

1. **Setup Cloud SQL**
   - Create PostgreSQL instance
   - Configure connections
   - Run migrations

2. **Setup Cloud Storage & CDN**
   - Create storage bucket
   - Enable Cloud CDN
   - Configure CORS

3. **Deploy to Cloud Run**
   ```bash
   gcloud run deploy singing-bowls-api \
     --source . \
     --platform managed \
     --region us-central1 \
     --allow-unauthenticated
   ```

**Option C: Docker + Any Cloud**

**Dockerfile:**
```dockerfile
FROM node:18-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:18-alpine
WORKDIR /app
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/node_modules ./node_modules
COPY package*.json ./
EXPOSE 3000
CMD ["node", "dist/main"]
```

**Build and Push:**
```bash
docker build -t singing-bowls-api .
docker tag singing-bowls-api:latest your-registry/singing-bowls-api:latest
docker push your-registry/singing-bowls-api:latest
```

---

## 📊 Database Migration Strategy

**Using TypeORM Migrations:**

```bash
# Generate migration
npm run typeorm migration:generate -- -n CreateInitialSchema

# Run migrations
npm run typeorm migration:run

# Revert migration
npm run typeorm migration:revert
```

**Migration File Example:**
```typescript
// src/migrations/1732707600000-CreateInitialSchema.ts
import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateInitialSchema1732707600000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE users (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        email VARCHAR(255) UNIQUE NOT NULL,
        password_hash VARCHAR(255),
        -- ... rest of schema from Part 2
      );
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE users`);
  }
}
```

---

## 🔍 Monitoring & Logging

**Winston Logger Configuration:**
```typescript
// src/common/logger/logger.service.ts
import { Injectable, Logger } from '@nestjs/common';
import * as winston from 'winston';

@Injectable()
export class LoggerService extends Logger {
  private winstonLogger: winston.Logger;

  constructor() {
    super();
    this.winstonLogger = winston.createLogger({
      level: 'info',
      format: winston.format.json(),
      transports: [
        new winston.transports.File({ filename: 'error.log', level: 'error' }),
        new winston.transports.File({ filename: 'combined.log' }),
      ],
    });

    if (process.env.NODE_ENV !== 'production') {
      this.winstonLogger.add(
        new winston.transports.Console({
          format: winston.format.simple(),
        }),
      );
    }
  }

  logRequest(method: string, url: string, userId?: string) {
    this.winstonLogger.info({
      type: 'request',
      method,
      url,
      userId,
      timestamp: new Date().toISOString(),
    });
  }

  logError(error: Error, context?: any) {
    this.winstonLogger.error({
      type: 'error',
      message: error.message,
      stack: error.stack,
      context,
      timestamp: new Date().toISOString(),
    });
  }
}
```

**Health Check Endpoint:**
```typescript
// src/health/health.controller.ts
import { Controller, Get } from '@nestjs/common';
import { HealthCheck, HealthCheckService, TypeOrmHealthIndicator } from '@nestjs/terminus';

@Controller('health')
export class HealthController {
  constructor(
    private health: HealthCheckService,
    private db: TypeOrmHealthIndicator,
  ) {}

  @Get()
  @HealthCheck()
  check() {
    return this.health.check([
      () => this.db.pingCheck('database'),
    ]);
  }
}
```

---

## ⚡ Performance Optimization

**1. Database Indexes** (From Part 2)
- Already defined in schema
- Add custom indexes as needed

**2. Caching with Redis**
```typescript
// src/cache/cache.module.ts
import { Module } from '@nestjs/common';
import { CacheModule } from '@nestjs/cache-manager';
import * as redisStore from 'cache-manager-redis-store';

@Module({
  imports: [
    CacheModule.register({
      store: redisStore,
      host: process.env.REDIS_HOST,
      port: process.env.REDIS_PORT,
      ttl: 300, // 5 minutes
    }),
  ],
})
export class AppCacheModule {}

// Usage in service
@Injectable()
export class ProductsService {
  constructor(
    @Inject(CACHE_MANAGER) private cacheManager: Cache,
  ) {}

  async findAll(query: GetProductsDto) {
    const cacheKey = `products:${JSON.stringify(query)}`;
    const cached = await this.cacheManager.get(cacheKey);
    
    if (cached) {
      return cached;
    }

    const products = await this.productsRepository.find(query);
    await this.cacheManager.set(cacheKey, products, { ttl: 300 });
    
    return products;
  }
}
```

**3. Pagination**
- Always paginate large result sets
- Default: 20 items per page
- Max: 100 items per page

**4. Database Connection Pooling**
```typescript
// TypeORM config
{
  type: 'postgres',
  host: process.env.DB_HOST,
  port: parseInt(process.env.DB_PORT),
  username: process.env.DB_USERNAME,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  extra: {
    max: 20, // Maximum pool size
    min: 5,  // Minimum pool size
    idleTimeoutMillis: 30000,
  },
}
```

---

## 📝 Documentation

**Swagger/OpenAPI Setup:**
```typescript
// src/main.ts
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  const config = new DocumentBuilder()
    .setTitle('AUMSHOP API')
    .setDescription('Tibetan Singing Bowls E-commerce API')
    .setVersion('1.0')
    .addBearerAuth()
    .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api/docs', app, document);

  await app.listen(3000);
}
```

Access API docs at: `http://localhost:3000/api/docs`

---

## 🔐 Security Checklist

- [ ] Use HTTPS in production
- [ ] Set secure JWT secrets (long, random)
- [ ] Enable CORS with specific origins
- [ ] Implement rate limiting
- [ ] Validate all inputs
- [ ] Sanitize user inputs (XSS prevention)
- [ ] Use parameterized queries (SQL injection prevention)
- [ ] Hash passwords with bcrypt (min 12 rounds)
- [ ] Store Stripe keys securely (never in code)
- [ ] Never store full credit card numbers
- [ ] Implement proper error handling (don't leak sensitive info)
- [ ] Use helmet middleware
- [ ] Enable CSRF protection for state-changing operations
- [ ] Implement proper logging (no sensitive data in logs)
- [ ] Regular security updates (npm audit)
- [ ] Backup database regularly
- [ ] Implement proper user session management

---

## 🧪 Testing Checklist

- [ ] Unit tests for all services (>80% coverage)
- [ ] Integration tests for API endpoints
- [ ] E2E tests for critical flows
  - [ ] User registration and login
  - [ ] Product browsing and filtering
  - [ ] Add to cart and checkout
  - [ ] Payment processing
  - [ ] Order creation and tracking
- [ ] Load testing for production readiness
- [ ] Security testing (penetration testing)

---

## 📦 Frontend Integration Checklist

- [ ] Configure API base URL in Angular environment files
- [ ] Implement HTTP interceptor for JWT tokens
- [ ] Handle token refresh logic
- [ ] Implement error handling and user feedback
- [ ] Add loading states for API calls
- [ ] Implement proper logout (clear tokens)
- [ ] Test all API endpoints from frontend
- [ ] Implement proper CORS handling
- [ ] Add retry logic for failed requests
- [ ] Implement optimistic UI updates where appropriate

**Angular HTTP Interceptor Example:**
```typescript
// src/app/interceptors/auth.interceptor.ts
import { Injectable } from '@angular/core';
import { HttpInterceptor, HttpRequest, HttpHandler } from '@angular/common/http';

@Injectable()
export class AuthInterceptor implements HttpInterceptor {
  intercept(req: HttpRequest<any>, next: HttpHandler) {
    const token = localStorage.getItem('accessToken');
    
    if (token) {
      req = req.clone({
        setHeaders: {
          Authorization: `Bearer ${token}`,
        },
      });
    }

    return next.handle(req);
  }
}
```

---

## 🎯 MVP Feature Priority

**Phase 1 (Week 1-2): Essential Features**
- ✅ User authentication (email + password)
- ✅ Product catalog (list, filter, details)
- ✅ Shopping cart
- ✅ Checkout and order creation
- ✅ Basic Stripe integration
- ✅ Order confirmation emails

**Phase 2 (Week 3): Enhanced Features**
- ✅ Google OAuth login
- ✅ User profile management
- ✅ Order tracking
- ✅ Admin dashboard
- ✅ Inventory management
- ✅ Product media upload

**Phase 3 (Week 4): Polish & Deploy**
- ✅ Email verification
- ✅ Password reset
- ✅ Advanced search
- ✅ Product reviews (optional)
- ✅ Wishlist (optional)
- ✅ Analytics integration
- ✅ Production deployment

---

## 📞 Support & Maintenance

**Post-Launch Checklist:**
- [ ] Monitor error logs daily
- [ ] Check payment webhook status
- [ ] Monitor database performance
- [ ] Track API response times
- [ ] Review security logs
- [ ] Backup database daily
- [ ] Update dependencies monthly
- [ ] Review and optimize slow queries
- [ ] Monitor storage costs (S3/GCS)
- [ ] Track email delivery rates

**Recommended Tools:**
- Error Tracking: Sentry
- Monitoring: DataDog / New Relic
- Uptime: Pingdom / UptimeRobot
- Analytics: Google Analytics / Mixpanel
- Log Management: Loggly / Papertrail

---

## 🎓 Learning Resources

**For NestJS:**
- Official Docs: https://docs.nestjs.com
- NestJS Course: https://courses.nestjs.com

**For TypeORM:**
- Official Docs: https://typeorm.io
- Migrations Guide: https://typeorm.io/migrations

**For Stripe:**
- Stripe Docs: https://stripe.com/docs
- Webhooks Guide: https://stripe.com/docs/webhooks

**For AWS:**
- AWS Documentation: https://docs.aws.amazon.com
- S3 Guide: https://docs.aws.amazon.com/s3

**For PostgreSQL:**
- PostgreSQL Docs: https://www.postgresql.org/docs
- Performance Tuning: https://wiki.postgresql.org/wiki/Performance_Optimization

---

## 🏁 Final Checklist for LLM Agent

When implementing this backend, ensure:

✅ **Architecture**
- [ ] NestJS project structure follows best practices
- [ ] Modular design (one module per domain)
- [ ] Clear separation of concerns (controller, service, repository)

✅ **Database**
- [ ] All tables created with proper constraints
- [ ] Foreign keys and indexes in place
- [ ] Migrations set up for version control
- [ ] Seed data populated

✅ **API**
- [ ] All endpoints from Part 3 & 3B implemented
- [ ] Proper validation on all inputs
- [ ] Consistent response format
- [ ] Error handling with proper status codes
- [ ] API documentation (Swagger)

✅ **Security**
- [ ] JWT authentication working
- [ ] Google OAuth integrated
- [ ] Password hashing with bcrypt
- [ ] Rate limiting enabled
- [ ] CORS configured properly
- [ ] Input sanitization in place

✅ **Payments**
- [ ] Stripe payment intents working
- [ ] Webhook handler implemented
- [ ] Payment status updates order
- [ ] Refund functionality (admin)

✅ **Email**
- [ ] Brevo SMTP configured
- [ ] Email templates created
- [ ] Order confirmation emails
- [ ] Shipping notification emails
- [ ] Verification and password reset emails

✅ **Media**
- [ ] S3 or GCS configured
- [ ] File upload working
- [ ] Image optimization (sharp)
- [ ] CDN URLs generated

✅ **Testing**
- [ ] Unit tests for services
- [ ] Integration tests for APIs
- [ ] E2E tests for critical flows
- [ ] >80% code coverage

✅ **Deployment**
- [ ] Environment variables configured
- [ ] Production database set up
- [ ] Backend deployed to cloud
- [ ] Health check endpoint working
- [ ] Monitoring and logging enabled

✅ **Documentation**
- [ ] README with setup instructions
- [ ] API documentation (Swagger)
- [ ] Environment variables documented
- [ ] Deployment guide

---

## 🎉 Conclusion

This comprehensive backend specification provides everything needed to build a production-ready e-commerce backend for the Tibetan Singing Bowls website.

**Key Points for LLM Implementation:**

1. **Follow the phases** - Don't try to do everything at once
2. **Test as you go** - Write tests alongside implementation
3. **Security first** - Never compromise on security
4. **Use TypeScript** - Leverage type safety throughout
5. **Document decisions** - Comment complex logic
6. **Performance matters** - Implement caching and optimization
7. **Monitor everything** - Set up proper logging and monitoring

**Estimated Timeline:**
- **Simple MVP**: 2-3 weeks
- **Full Features**: 4-6 weeks
- **Production Ready**: 6-8 weeks

**Total Cost (Monthly, Small Scale):**
- AWS: $30-50
- Google Cloud: $20-35
- Stripe: Transaction fees only (2.9% + €0.30)
- Brevo: Free tier (300 emails/day) or paid plans from $25/month
- **Total: $50-100/month**

---

## 📧 Questions?

For any clarifications or additional details, refer back to the specific part documents:
- Part 1: Architecture overview
- Part 2: Database schema
- Part 3 & 3B: API specifications
- Part 4: Implementation details

**Good luck with the implementation!** 🚀

---

**END OF BACKEND SPECIFICATION PACKAGE**

All documentation is now complete and ready for LLM agent implementation.
