import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    rawBody: true, // For Stripe webhooks
  });

  const configService = app.get(ConfigService);

  // Global exception filter to catch all errors and prevent server crashes
  app.useGlobalFilters(new AllExceptionsFilter());

  // Global prefix
  app.setGlobalPrefix('api/v1');

  // Security
  app.use(helmet());

  // CORS
  // FRONTEND_URL may be a single origin or a comma-separated list (e.g. apex + www).
  const frontendUrlConfig = configService.get('FRONTEND_URL') || 'http://localhost:4200';
  const allowedOrigins = frontendUrlConfig
    .split(',')
    .map((url: string) => url.trim().replace(/\/$/, ''))
    .filter((url: string) => url.length > 0);

  app.enableCors({
    origin: (origin, callback) => {
      // Allow localhost dev, any trycloudflare.com tunnel, and configured frontend URL(s)
      const normalizedOrigin = origin ? origin.replace(/\/$/, '') : origin;
      if (
        !origin ||
        allowedOrigins.includes(normalizedOrigin) ||
        normalizedOrigin === 'http://localhost:4200' ||
        /^https:\/\/[a-z0-9-]+\.trycloudflare\.com$/.test(normalizedOrigin)
      ) {
        callback(null, true);
      } else {
        callback(new Error(`CORS blocked: ${origin}`));
      }
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Accept-Language'],
  });

  // Global validation pipe
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: {
        enableImplicitConversion: true,
      },
    }),
  );

  // Swagger documentation
  const config = new DocumentBuilder()
    .setTitle('AUMSHOP API')
    .setDescription('Tibetan Singing Bowls E-commerce Backend API')
    .setVersion('1.0')
    .addBearerAuth()
    .addTag('auth', 'Authentication endpoints')
    .addTag('products', 'Product catalog endpoints')
    .addTag('cart', 'Shopping cart endpoints')
    .addTag('orders', 'Order management endpoints')
    .addTag('users', 'User account endpoints')
    .addTag('payments', 'Payment processing endpoints')
    .addTag('admin', 'Admin management endpoints')
    .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api/docs', app, document);

  const port = configService.get('PORT') || 3000;
  await app.listen(port);

  console.log(`🚀 Application is running on: http://localhost:${port}`);
  console.log(`📚 API Documentation: http://localhost:${port}/api/docs`);
}

bootstrap();
