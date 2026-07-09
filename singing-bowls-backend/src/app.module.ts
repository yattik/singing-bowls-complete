import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ThrottlerModule } from '@nestjs/throttler';
import { ScheduleModule } from '@nestjs/schedule';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard } from '@nestjs/throttler';

// Modules
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { ProductsModule } from './products/products.module';
import { CartModule } from './cart/cart.module';
import { OrdersModule } from './orders/orders.module';
import { PaymentsModule } from './payments/payments.module';
import { EmailModule } from './email/email.module';
import { AdminModule } from './admin/admin.module';
import { FeaturedProductsModule } from './featured-products/featured-products.module';
import { ContactModule } from './contact/contact.module';
import { DiscountCodesModule } from './discount-codes/discount-codes.module';
import { StoreCreditModule } from './store-credit/store-credit.module';
import { NewsletterModule } from './newsletter/newsletter.module';
import { HealthModule } from './health/health.module';

@Module({
  imports: [
    // Configuration
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),

    // Scheduled tasks (e.g. auto-cancelling stale pending orders)
    ScheduleModule.forRoot(),

    // Database
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (configService: ConfigService) => {
        const nodeEnv = configService.get('NODE_ENV');
        const isDevelopment = nodeEnv === 'development';

        // Schema auto-sync: always on in development. In other environments it is
        // opt-in via DB_SYNCHRONIZE=true (used once to bootstrap the schema on a
        // fresh database, then turned back off). Never leave it on in production
        // long-term — it can alter/drop columns.
        const synchronize =
          isDevelopment || configService.get('DB_SYNCHRONIZE') === 'true';

        // SSL: managed databases like AWS RDS often require/force SSL. Enable with
        // DB_SSL=true. Left off by default so local Postgres keeps working unchanged.
        const sslEnabled = configService.get('DB_SSL') === 'true';

        return {
          type: 'postgres',
          host: configService.get('DB_HOST'),
          port: +configService.get('DB_PORT'),
          username: configService.get('DB_USERNAME'),
          password: configService.get('DB_PASSWORD'),
          database: configService.get('DB_NAME'),
          entities: [__dirname + '/**/*.entity{.ts,.js}'],
          synchronize,
          logging: isDevelopment,
          ssl: sslEnabled ? { rejectUnauthorized: false } : false,
        };
      },
      inject: [ConfigService],
    }),

    // Rate limiting
    ThrottlerModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (configService: ConfigService) => [
        {
          ttl: +configService.get('THROTTLE_TTL') || 60,
          limit: +configService.get('THROTTLE_LIMIT') || 10,
        },
      ],
      inject: [ConfigService],
    }),

    // Feature modules
    AuthModule,
    UsersModule,
    ProductsModule,
    CartModule,
    OrdersModule,
    PaymentsModule,
    EmailModule,
    AdminModule,
    FeaturedProductsModule,
    ContactModule,
    DiscountCodesModule,
    StoreCreditModule,
    NewsletterModule,
    HealthModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}
