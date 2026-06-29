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
        const smtpUser = configService.get('SMTP_USER');
        const smtpKey = configService.get('SMTP_KEY');

        // Skip email in development if credentials not set
        if (!smtpUser || !smtpKey || smtpUser.includes('example.com')) {
          console.warn('⚠️  SMTP credentials not configured - email sending will be disabled');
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
                strict: false,
              },
            },
          };
        }

        return {
          transport: {
            host: configService.get('SMTP_HOST') || 'in-v3.mailjet.com',
            port: parseInt(configService.get('SMTP_PORT') || '587', 10),
            secure: false,
            auth: {
              user: smtpUser,
              pass: smtpKey,
            },
          },
          defaults: {
            from: `"${configService.get('EMAIL_FROM_NAME')}" <${configService.get('EMAIL_FROM')}>`,
          },
          template: {
            dir: join(__dirname, 'templates'),
            adapter: new HandlebarsAdapter(),
            options: {
              strict: false,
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
