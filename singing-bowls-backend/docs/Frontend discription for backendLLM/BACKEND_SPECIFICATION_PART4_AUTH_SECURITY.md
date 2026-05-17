# Backend Specification for Tibetan Singing Bowls E-commerce Website
## Part 4: Complete Implementation Guide

**Document Version:** 1.0  
**Created:** November 27, 2025  
**Prerequisites:** Read Parts 1, 2, 3, and 3B

---

## 📋 Table of Contents
1. [Authentication Implementation](#1-authentication-implementation)
2. [Security Best Practices](#2-security-best-practices)
3. [Payment Integration (Stripe)](#3-payment-integration-stripe)
4. [Email System](#4-email-system)
5. [Media Storage & CDN](#5-media-storage--cdn)
6. [Database Migrations](#6-database-migrations)
7. [Testing Strategy](#7-testing-strategy)
8. [Deployment Guide](#8-deployment-guide)
9. [Monitoring & Logging](#9-monitoring--logging)
10. [Performance Optimization](#10-performance-optimization)

---

## 1. Authentication Implementation

### 1.1 JWT Token Strategy

**Token Types:**
```typescript
// Access Token (short-lived)
{
  "type": "access",
  "userId": "user-uuid",
  "email": "user@example.com",
  "isAdmin": false,
  "iat": 1732707600,
  "exp": 1732708500  // 15 minutes
}

// Refresh Token (long-lived)
{
  "type": "refresh",
  "userId": "user-uuid",
  "tokenId": "token-uuid",  // For revocation
  "iat": 1732707600,
  "exp": 1733312400  // 7 days
}
```

**Token Generation (NestJS Example):**
```typescript
// src/auth/auth.service.ts
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';

export class AuthService {
  constructor(
    private jwtService: JwtService,
    private configService: ConfigService,
  ) {}

  generateTokens(user: User): {accessToken: string, refreshToken: string} {
    const payload = {
      userId: user.id,
      email: user.email,
      isAdmin: user.isAdmin,
    };

    const accessToken = this.jwtService.sign(
      { ...payload, type: 'access' },
      {
        secret: this.configService.get('JWT_SECRET'),
        expiresIn: '15m',
      },
    );

    const refreshToken = this.jwtService.sign(
      { ...payload, type: 'refresh', tokenId: uuidv4() },
      {
        secret: this.configService.get('JWT_REFRESH_SECRET'),
        expiresIn: '7d',
      },
    );

    return { accessToken, refreshToken };
  }
}
```

**JWT Guard (NestJS Example):**
```typescript
// src/auth/guards/jwt-auth.guard.ts
import { Injectable, ExecutionContext } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  canActivate(context: ExecutionContext) {
    return super.canActivate(context);
  }
}

// src/auth/strategies/jwt.strategy.ts
import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(private configService: ConfigService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.get('JWT_SECRET'),
    });
  }

  async validate(payload: any) {
    return {
      userId: payload.userId,
      email: payload.email,
      isAdmin: payload.isAdmin,
    };
  }
}
```

---

### 1.2 Password Hashing

**Using bcrypt:**
```typescript
// src/auth/auth.service.ts
import * as bcrypt from 'bcrypt';

export class AuthService {
  private readonly SALT_ROUNDS = 12;

  async hashPassword(password: string): Promise<string> {
    return bcrypt.hash(password, this.SALT_ROUNDS);
  }

  async comparePasswords(
    plainPassword: string,
    hashedPassword: string,
  ): Promise<boolean> {
    return bcrypt.compare(plainPassword, hashedPassword);
  }

  async register(dto: RegisterDto): Promise<AuthResponse> {
    // Validate password strength
    this.validatePasswordStrength(dto.password);

    // Hash password
    const passwordHash = await this.hashPassword(dto.password);

    // Create user
    const user = await this.usersService.create({
      email: dto.email,
      passwordHash,
      firstName: dto.firstName,
      lastName: dto.lastName,
      authProvider: 'email',
    });

    // Generate tokens
    const tokens = this.generateTokens(user);

    // Send verification email
    await this.emailService.sendVerificationEmail(user.email);

    return {
      success: true,
      user: this.sanitizeUser(user),
      ...tokens,
    };
  }

  private validatePasswordStrength(password: string): void {
    const minLength = 8;
    const hasUpperCase = /[A-Z]/.test(password);
    const hasLowerCase = /[a-z]/.test(password);
    const hasNumber = /\d/.test(password);
    const hasSpecialChar = /[!@#$%^&*(),.?":{}|<>]/.test(password);

    if (password.length < minLength) {
      throw new BadRequestException(
        `Password must be at least ${minLength} characters`,
      );
    }

    if (!hasUpperCase || !hasLowerCase || !hasNumber) {
      throw new BadRequestException(
        'Password must contain uppercase, lowercase, and number',
      );
    }
  }
}
```

---

### 1.3 Google OAuth Implementation

**Google OAuth Strategy (NestJS):**
```typescript
// src/auth/strategies/google.strategy.ts
import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy, VerifyCallback } from 'passport-google-oauth20';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class GoogleStrategy extends PassportStrategy(Strategy, 'google') {
  constructor(private configService: ConfigService) {
    super({
      clientID: configService.get('GOOGLE_OAUTH_CLIENT_ID'),
      clientSecret: configService.get('GOOGLE_OAUTH_CLIENT_SECRET'),
      callbackURL: configService.get('GOOGLE_OAUTH_CALLBACK_URL'),
      scope: ['email', 'profile'],
    });
  }

  async validate(
    accessToken: string,
    refreshToken: string,
    profile: any,
    done: VerifyCallback,
  ): Promise<any> {
    const { emails, name, photos } = profile;
    
    const user = {
      email: emails[0].value,
      firstName: name.givenName,
      lastName: name.familyName,
      photoURL: photos[0].value,
      authProvider: 'google',
    };

    done(null, user);
  }
}

// src/auth/auth.controller.ts
@Controller('auth')
export class AuthController {
  constructor(private authService: AuthService) {}

  @Post('google')
  async googleAuth(@Body() dto: GoogleAuthDto): Promise<AuthResponse> {
    // Verify Google ID token
    const ticket = await this.authService.verifyGoogleToken(dto.idToken);
    const payload = ticket.getPayload();

    // Find or create user
    let user = await this.usersService.findByEmail(payload.email);
    
    if (!user) {
      user = await this.usersService.create({
        email: payload.email,
        firstName: payload.given_name,
        lastName: payload.family_name,
        photoURL: payload.picture,
        authProvider: 'google',
        emailVerified: true,
      });
    }

    // Generate tokens
    const tokens = this.authService.generateTokens(user);

    return {
      success: true,
      user: this.authService.sanitizeUser(user),
      ...tokens,
      isNewUser: !user.lastLogin,
    };
  }
}
```

**Frontend Integration:**
```typescript
// Angular Google Sign-In
import { GoogleAuthProvider, signInWithPopup } from 'firebase/auth';

async loginWithGoogle() {
  const provider = new GoogleAuthProvider();
  const result = await signInWithPopup(auth, provider);
  const idToken = await result.user.getIdToken();

  // Send to backend
  const response = await this.http.post('/auth/google', { idToken }).toPromise();
  this.authService.saveTokens(response.accessToken, response.refreshToken);
}
```

---

### 1.4 Email Verification

**Email Verification Flow:**
```typescript
// src/auth/auth.service.ts
export class AuthService {
  async sendVerificationEmail(user: User): Promise<void> {
    // Generate verification token (valid for 24 hours)
    const token = this.jwtService.sign(
      { userId: user.id, type: 'email_verification' },
      { expiresIn: '24h', secret: this.configService.get('JWT_SECRET') },
    );

    // Create verification link
    const verificationLink = `${this.configService.get('FRONTEND_URL')}/verify-email?token=${token}`;

    // Send email
    await this.emailService.send({
      to: user.email,
      subject: 'Verify your AUMSHOP account',
      template: 'email-verification',
      context: {
        firstName: user.firstName,
        verificationLink,
      },
    });
  }

  async verifyEmail(token: string): Promise<void> {
    try {
      const payload = this.jwtService.verify(token, {
        secret: this.configService.get('JWT_SECRET'),
      });

      if (payload.type !== 'email_verification') {
        throw new BadRequestException('Invalid token type');
      }

      await this.usersService.update(payload.userId, {
        emailVerified: true,
      });
    } catch (error) {
      throw new BadRequestException('Invalid or expired verification token');
    }
  }
}
```

---

### 1.5 Password Reset

**Password Reset Flow:**
```typescript
// src/auth/auth.service.ts
export class AuthService {
  async requestPasswordReset(email: string): Promise<void> {
    const user = await this.usersService.findByEmail(email);
    
    // Always return success (prevent email enumeration)
    if (!user) {
      return;
    }

    // Generate reset token (valid for 1 hour)
    const token = this.jwtService.sign(
      { userId: user.id, type: 'password_reset' },
      { expiresIn: '1h', secret: this.configService.get('JWT_SECRET') },
    );

    // Create reset link
    const resetLink = `${this.configService.get('FRONTEND_URL')}/reset-password?token=${token}`;

    // Send email
    await this.emailService.send({
      to: user.email,
      subject: 'Reset your AUMSHOP password',
      template: 'password-reset',
      context: {
        firstName: user.firstName,
        resetLink,
      },
    });
  }

  async resetPassword(token: string, newPassword: string): Promise<void> {
    try {
      const payload = this.jwtService.verify(token, {
        secret: this.configService.get('JWT_SECRET'),
      });

      if (payload.type !== 'password_reset') {
        throw new BadRequestException('Invalid token type');
      }

      // Validate new password
      this.validatePasswordStrength(newPassword);

      // Hash and update password
      const passwordHash = await this.hashPassword(newPassword);
      await this.usersService.update(payload.userId, { passwordHash });

      // Invalidate all existing refresh tokens (optional security measure)
      await this.tokenBlacklistService.blacklistUserTokens(payload.userId);
    } catch (error) {
      throw new BadRequestException('Invalid or expired reset token');
    }
  }
}
```

---

## 2. Security Best Practices

### 2.1 Input Validation

**Using class-validator (NestJS):**
```typescript
// src/users/dto/create-user.dto.ts
import {
  IsEmail,
  IsString,
  MinLength,
  MaxLength,
  Matches,
} from 'class-validator';

export class CreateUserDto {
  @IsEmail()
  @MaxLength(255)
  email: string;

  @IsString()
  @MinLength(8)
  @MaxLength(128)
  @Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/, {
    message: 'Password too weak',
  })
  password: string;

  @IsString()
  @MinLength(2)
  @MaxLength(100)
  firstName: string;

  @IsString()
  @MinLength(2)
  @MaxLength(100)
  lastName: string;
}

// src/products/dto/get-products.dto.ts
import { IsOptional, IsInt, Min, Max, IsEnum, IsString } from 'class-validator';
import { Type } from 'class-transformer';

export class GetProductsDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;

  @IsOptional()
  @IsString()
  category?: string;

  @IsOptional()
  @IsEnum(['root', 'sacral', 'solar', 'heart', 'throat', 'third', 'crown'])
  chakra?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  minPrice?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  maxPrice?: number;
}
```

---

### 2.2 SQL Injection Prevention

**Using TypeORM (parameterized queries):**
```typescript
// src/products/products.service.ts
export class ProductsService {
  constructor(
    @InjectRepository(Product)
    private productsRepository: Repository<Product>,
  ) {}

  // SAFE: Using TypeORM query builder (parameterized)
  async findByCategory(category: string): Promise<Product[]> {
    return this.productsRepository
      .createQueryBuilder('product')
      .where('product.categorySlug = :category', { category })
      .andWhere('product.isActive = :isActive', { isActive: true })
      .getMany();
  }

  // SAFE: Using TypeORM find methods
  async findById(id: string): Promise<Product> {
    return this.productsRepository.findOne({
      where: { id },
    });
  }

  // DANGEROUS: Never do this (vulnerable to SQL injection)
  // async findByCategory(category: string): Promise<Product[]> {
  //   return this.productsRepository.query(
  //     `SELECT * FROM products WHERE category = '${category}'`
  //   );
  // }
}
```

---

### 2.3 XSS Protection

**Sanitization Middleware:**
```typescript
// src/common/middleware/sanitize.middleware.ts
import { Injectable, NestMiddleware } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import * as sanitizeHtml from 'sanitize-html';

@Injectable()
export class SanitizeMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction) {
    if (req.body) {
      req.body = this.sanitizeObject(req.body);
    }
    next();
  }

  private sanitizeObject(obj: any): any {
    if (typeof obj === 'string') {
      return sanitizeHtml(obj, {
        allowedTags: [],
        allowedAttributes: {},
      });
    }
    
    if (Array.isArray(obj)) {
      return obj.map(item => this.sanitizeObject(item));
    }
    
    if (typeof obj === 'object' && obj !== null) {
      const sanitized: any = {};
      for (const key in obj) {
        sanitized[key] = this.sanitizeObject(obj[key]);
      }
      return sanitized;
    }
    
    return obj;
  }
}
```

---

### 2.4 CORS Configuration

```typescript
// src/main.ts
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // CORS configuration
  app.enableCors({
    origin: [
      'http://localhost:4200',          // Development
      'https://www.aumshop.com',        // Production
      'https://aumshop.com',            // Production
    ],
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'Accept-Language',
      'X-Session-ID',
    ],
  });

  await app.listen(3000);
}
bootstrap();
```

---

### 2.5 Rate Limiting

**Using @nestjs/throttler:**
```typescript
// src/app.module.ts
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';

@Module({
  imports: [
    ThrottlerModule.forRoot({
      ttl: 60,      // Time window in seconds
      limit: 100,   // Max requests per window
    }),
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}

// Custom rate limits per endpoint
// src/auth/auth.controller.ts
import { Throttle } from '@nestjs/throttler';

@Controller('auth')
export class AuthController {
  @Post('login')
  @Throttle(5, 900) // 5 attempts per 15 minutes
  async login(@Body() dto: LoginDto) {
    // ...
  }

  @Post('register')
  @Throttle(3, 3600) // 3 registrations per hour
  async register(@Body() dto: RegisterDto) {
    // ...
  }
}
```

---

## 3. Payment Integration (Stripe)

### 3.1 Stripe Setup

**Install Dependencies:**
```bash
npm install stripe @nestjs/stripe
```

**Configuration:**
```typescript
// src/payments/payments.module.ts
import { Module } from '@nestjs/common';
import { StripeModule } from '@nestjs/stripe';
import { ConfigModule, ConfigService } from '@nestjs/config';

@Module({
  imports: [
    StripeModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (configService: ConfigService) => ({
        apiKey: configService.get('STRIPE_SECRET_KEY'),
        apiVersion: '2023-10-16',
      }),
      inject: [ConfigService],
    }),
  ],
})
export class PaymentsModule {}
```

---

### 3.2 Create Payment Intent

```typescript
// src/payments/payments.service.ts
import { Injectable } from '@nestjs/common';
import { InjectStripe } from '@nestjs/stripe';
import Stripe from 'stripe';

@Injectable()
export class PaymentsService {
  constructor(
    @InjectStripe() private stripe: Stripe,
    private ordersService: OrdersService,
  ) {}

  async createPaymentIntent(orderId: string): Promise<Stripe.PaymentIntent> {
    const order = await this.ordersService.findById(orderId);

    if (!order) {
      throw new NotFoundException('Order not found');
    }

    // Create payment intent
    const paymentIntent = await this.stripe.paymentIntents.create({
      amount: Math.round(order.totalAmount * 100), // Convert to cents
      currency: order.currency.toLowerCase(),
      metadata: {
        orderId: order.id,
        orderNumber: order.orderNumber,
      },
      automatic_payment_methods: {
        enabled: true,
      },
    });

    // Save payment record
    await this.createPaymentRecord({
      orderId: order.id,
      transactionId: paymentIntent.id,
      amount: order.totalAmount,
      currency: order.currency,
      status: 'pending',
    });

    return paymentIntent;
  }
}
```

---

### 3.3 Stripe Webhook Handler

```typescript
// src/payments/payments.controller.ts
import { Controller, Post, Headers, RawBodyRequest, Req } from '@nestjs/common';
import { Request } from 'express';

@Controller('webhooks')
export class WebhooksController {
  constructor(
    private paymentsService: PaymentsService,
    private configService: ConfigService,
  ) {}

  @Post('stripe')
  async handleStripeWebhook(
    @Headers('stripe-signature') signature: string,
    @Req() request: RawBodyRequest<Request>,
  ) {
    const webhookSecret = this.configService.get('STRIPE_WEBHOOK_SECRET');
    
    let event: Stripe.Event;

    try {
      // Verify webhook signature
      event = this.paymentsService.constructEvent(
        request.rawBody,
        signature,
        webhookSecret,
      );
    } catch (err) {
      throw new BadRequestException(`Webhook Error: ${err.message}`);
    }

    // Handle event
    switch (event.type) {
      case 'payment_intent.succeeded':
        await this.handlePaymentSucceeded(event.data.object);
        break;
      
      case 'payment_intent.payment_failed':
        await this.handlePaymentFailed(event.data.object);
        break;
      
      case 'charge.refunded':
        await this.handleChargeRefunded(event.data.object);
        break;
      
      default:
        console.log(`Unhandled event type: ${event.type}`);
    }

    return { received: true };
  }

  private async handlePaymentSucceeded(paymentIntent: Stripe.PaymentIntent) {
    const orderId = paymentIntent.metadata.orderId;

    // Update payment status
    await this.paymentsService.updatePaymentStatus(
      paymentIntent.id,
      'succeeded',
    );

    // Update order status
    await this.ordersService.updateStatus(orderId, 'paid');

    // Update inventory
    await this.ordersService.decrementInventory(orderId);

    // Send confirmation email
    const order = await this.ordersService.findById(orderId);
    await this.emailService.sendOrderConfirmation(order);
  }

  private async handlePaymentFailed(paymentIntent: Stripe.PaymentIntent) {
    const orderId = paymentIntent.metadata.orderId;

    await this.paymentsService.updatePaymentStatus(
      paymentIntent.id,
      'failed',
    );

    await this.ordersService.updateStatus(orderId, 'payment_failed');

    // Send payment failed email
    const order = await this.ordersService.findById(orderId);
    await this.emailService.sendPaymentFailedNotification(order);
  }
}
```

---

## 4. Email System

### 4.1 Email Configuration (Brevo SMTP)

```typescript
// src/email/email.module.ts
import { Module } from '@nestjs/common';
import { MailerModule } from '@nestjs-modules/mailer';
import { HandlebarsAdapter } from '@nestjs-modules/mailer/dist/adapters/handlebars.adapter';
import { ConfigModule, ConfigService } from '@nestjs/config';

@Module({
  imports: [
    MailerModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (configService: ConfigService) => ({
        transport: {
          host: 'smtp-relay.brevo.com',
          port: 587,
          secure: false,
          auth: {
            user: configService.get('BREVO_SMTP_USER'),
            pass: configService.get('BREVO_SMTP_KEY'),
          },
        },
        defaults: {
          from: '"AUMSHOP" <noreply@aumshop.com>',
        },
        template: {
          dir: __dirname + '/templates',
          adapter: new HandlebarsAdapter(),
          options: {
            strict: true,
          },
        },
      }),
      inject: [ConfigService],
    }),
  ],
})
export class EmailModule {}
```

---

### 4.2 Email Templates

**Order Confirmation Template:**
```handlebars
<!-- src/email/templates/order-confirmation.hbs -->
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>Order Confirmation</title>
</head>
<body style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
  <h1>Thank you for your order, {{firstName}}!</h1>
  
  <p>Your order <strong>{{orderNumber}}</strong> has been confirmed.</p>
  
  <h2>Order Details:</h2>
  <table style="width: 100%; border-collapse: collapse;">
    {{#each items}}
    <tr>
      <td style="padding: 10px; border-bottom: 1px solid #eee;">
        {{this.productTitle}} x {{this.quantity}}
      </td>
      <td style="text-align: right; padding: 10px; border-bottom: 1px solid #eee;">
        €{{this.lineTotal}}
      </td>
    </tr>
    {{/each}}
    
    <tr>
      <td style="padding: 10px;"><strong>Subtotal:</strong></td>
      <td style="text-align: right; padding: 10px;">€{{subtotal}}</td>
    </tr>
    <tr>
      <td style="padding: 10px;"><strong>Shipping:</strong></td>
      <td style="text-align: right; padding: 10px;">€{{shippingCost}}</td>
    </tr>
    <tr>
      <td style="padding: 10px;"><strong>Total:</strong></td>
      <td style="text-align: right; padding: 10px;"><strong>€{{total}}</strong></td>
    </tr>
  </table>
  
  <h2>Shipping Address:</h2>
  <p>
    {{shippingAddress.fullName}}<br>
    {{shippingAddress.addressLine1}}<br>
    {{#if shippingAddress.addressLine2}}{{shippingAddress.addressLine2}}<br>{{/if}}
    {{shippingAddress.city}}, {{shippingAddress.postalCode}}<br>
    {{shippingAddress.country}}
  </p>
  
  <p>
    <a href="{{orderTrackingLink}}" style="display: inline-block; padding: 12px 24px; background: #8B4513; color: white; text-decoration: none; border-radius: 4px;">
      Track Your Order
    </a>
  </p>
  
  <p style="color: #666; font-size: 12px;">
    If you have any questions, please contact us at support@aumshop.com
  </p>
</body>
</html>
```

---

### 4.3 Email Service

```typescript
// src/email/email.service.ts
import { Injectable } from '@nestjs/common';
import { MailerService } from '@nestjs-modules/mailer';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class EmailService {
  constructor(
    private mailerService: MailerService,
    private configService: ConfigService,
  ) {}

  async sendOrderConfirmation(order: Order): Promise<void> {
    const trackingLink = `${this.configService.get('FRONTEND_URL')}/orders/${order.id}/tracking`;

    await this.mailerService.sendMail({
      to: order.customerEmail,
      subject: `Order Confirmation - ${order.orderNumber}`,
      template: 'order-confirmation',
      context: {
        firstName: order.customerFirstName,
        orderNumber: order.orderNumber,
        items: order.items,
        subtotal: order.subtotal,
        shippingCost: order.shippingCost,
        total: order.totalAmount,
        shippingAddress: order.shippingAddress,
        orderTrackingLink: trackingLink,
      },
    });
  }

  async sendShippingNotification(order: Order): Promise<void> {
    const trackingLink = `${order.carrier === 'DHL' 
      ? `https://www.dhl.com/track?id=${order.trackingNumber}`
      : `#`}`;

    await this.mailerService.sendMail({
      to: order.customerEmail,
      subject: `Your Order Has Shipped - ${order.orderNumber}`,
      template: 'shipping-notification',
      context: {
        firstName: order.customerFirstName,
        orderNumber: order.orderNumber,
        trackingNumber: order.trackingNumber,
        carrier: order.carrier,
        estimatedDelivery: order.estimatedDeliveryDate,
        trackingLink,
      },
    });
  }

  async sendWelcomeEmail(user: User, verificationLink: string): Promise<void> {
    await this.mailerService.sendMail({
      to: user.email,
      subject: 'Welcome to AUMSHOP',
      template: 'welcome',
      context: {
        firstName: user.firstName,
        verificationLink,
      },
    });
  }
}
```

---

## 5. Media Storage & CDN

### 5.1 AWS S3 Configuration

```typescript
// src/media/media.module.ts
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import * as AWS from 'aws-sdk';

@Module({
  providers: [
    {
      provide: 'S3',
      useFactory: (configService: ConfigService) => {
        AWS.config.update({
          accessKeyId: configService.get('AWS_ACCESS_KEY_ID'),
          secretAccessKey: configService.get('AWS_SECRET_ACCESS_KEY'),
          region: configService.get('AWS_REGION'),
        });
        return new AWS.S3();
      },
      inject: [ConfigService],
    },
  ],
  exports: ['S3'],
})
export class MediaModule {}
```

---

### 5.2 File Upload Service

```typescript
// src/media/media.service.ts
import { Injectable, Inject } from '@nestjs/common';
import * as AWS from 'aws-sdk';
import { v4 as uuidv4 } from 'uuid';
import * as sharp from 'sharp';

@Injectable()
export class MediaService {
  constructor(
    @Inject('S3') private s3: AWS.S3,
    private configService: ConfigService,
  ) {}

  async uploadProductImage(
    file: Express.Multer.File,
    productId: string,
  ): Promise<string> {
    const bucket = this.configService.get('AWS_S3_BUCKET');
    const fileId = uuidv4();
    const extension = file.originalname.split('.').pop();
    const key = `products/${productId}/${fileId}.${extension}`;

    // Optimize image
    const optimizedBuffer = await sharp(file.buffer)
      .resize(1200, 1200, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 85 })
      .toBuffer();

    // Upload to S3
    await this.s3
      .upload({
        Bucket: bucket,
        Key: key,
        Body: optimizedBuffer,
        ContentType: file.mimetype,
        ACL: 'public-read',
      })
      .promise();

    // Create thumbnail
    const thumbnailBuffer = await sharp(file.buffer)
      .resize(300, 300, { fit: 'cover' })
      .jpeg({ quality: 80 })
      .toBuffer();

    const thumbnailKey = `products/${productId}/${fileId}_thumb.${extension}`;
    await this.s3
      .upload({
        Bucket: bucket,
        Key: thumbnailKey,
        Body: thumbnailBuffer,
        ContentType: file.mimetype,
        ACL: 'public-read',
      })
      .promise();

    // Return CDN URL
    const cdnUrl = this.configService.get('CDN_URL');
    return `${cdnUrl}/${key}`;
  }

  async uploadAudio(
    file: Express.Multer.File,
    productId: string,
  ): Promise<string> {
    const bucket = this.configService.get('AWS_S3_BUCKET');
    const fileId = uuidv4();
    const extension = file.originalname.split('.').pop();
    const key = `audio/${productId}/${fileId}.${extension}`;

    await this.s3
      .upload({
        Bucket: bucket,
        Key: key,
        Body: file.buffer,
        ContentType: file.mimetype,
        ACL: 'public-read',
      })
      .promise();

    const cdnUrl = this.configService.get('CDN_URL');
    return `${cdnUrl}/${key}`;
  }

  async deleteFile(url: string): Promise<void> {
    const bucket = this.configService.get('AWS_S3_BUCKET');
    const cdnUrl = this.configService.get('CDN_URL');
    const key = url.replace(`${cdnUrl}/`, '');

    await this.s3
      .deleteObject({
        Bucket: bucket,
        Key: key,
      })
      .promise();
  }
}
```

---

**CONTINUED IN FINAL SUMMARY DOCUMENT**

Due to length, the final sections (Database Migrations, Testing, Deployment, Monitoring, and Performance) are summarized in **BACKEND_SPECIFICATION_FINAL_SUMMARY.md**
