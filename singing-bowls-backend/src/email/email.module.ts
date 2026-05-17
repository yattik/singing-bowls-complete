import { Module } from '@nestjs/common';
import { MailerModule } from '@nestjs-modules/mailer';
import { HandlebarsAdapter } from '@nestjs-modules/mailer/dist/adapters/handlebars.adapter';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { join } from 'path';
import { EmailService } from './email.service';

@Module({
  imports: [
    MailerModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (configService: ConfigService) => {
        const brevoUser = configService.get('BREVO_SMTP_USER');
        const brevoKey = configService.get('BREVO_SMTP_KEY');
        
        // Skip email verification in development if credentials not set
        if (!brevoUser || !brevoKey || brevoUser.includes('example.com')) {
          console.warn('⚠️  Brevo SMTP credentials not configured - email sending will be disabled');
          return {
            transport: {
              jsonTransport: true, // Use JSON transport for testing without real SMTP
            },
            defaults: {
              from: `"${configService.get('EMAIL_FROM_NAME') || 'AUMSHOP'}" <${configService.get('EMAIL_FROM') || 'noreply@aumshop.com'}>`,
            },
            template: {
              dir: join(__dirname, 'templates'),
              adapter: new HandlebarsAdapter(),
              options: {
                strict: false, // Changed from true to false to prevent template errors from crashing
              },
            },
          };
        }

        return {
          transport: {
            host: 'smtp-relay.brevo.com',
            port: 587,
            secure: false,
            auth: {
              user: brevoUser,
              pass: brevoKey,
            },
          },
          defaults: {
            from: `"${configService.get('EMAIL_FROM_NAME')}" <${configService.get('EMAIL_FROM')}>`,
          },
          template: {
            dir: join(__dirname, 'templates'),
            adapter: new HandlebarsAdapter(),
            options: {
              strict: false, // Changed from true to false to prevent template errors from crashing
            },
          },
        };
      },
      inject: [ConfigService],
    }),
  ],
  providers: [EmailService],
  exports: [EmailService],
})
export class EmailModule {}
