import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MailerService } from '@nestjs-modules/mailer';
import { User } from '../users/entities/user.entity';
import { Order } from '../orders/entities/order.entity';

@Injectable()
export class EmailService {
  private emailEnabled: boolean;
  private sentTimestamps: number[] = [];

  constructor(
    private mailerService: MailerService,
    private configService: ConfigService,
  ) {
    const smtpUser = this.configService.get('SMTP_USER');
    const smtpKey = this.configService.get('SMTP_KEY');
    this.emailEnabled = !!(smtpUser && smtpKey && !smtpUser.includes('example.com'));

    console.log('🔧 Email Service Configuration:');
    console.log('   - SMTP User:', smtpUser);
    console.log('   - SMTP Key:', smtpKey ? '✓ Set' : '✗ Missing');
    console.log('   - Email Enabled:', this.emailEnabled);
    console.log('   - From Address:', this.configService.get('EMAIL_FROM'));
    console.log('   - From Name:', this.configService.get('EMAIL_FROM_NAME'));
  }

  /**
   * Single clean site base URL for email links. FRONTEND_URL may be a
   * comma-separated CORS allow-list, so use the first entry (no trailing slash).
   */
  private getSiteUrl(): string {
    const raw = this.configService.get('FRONTEND_URL') || 'https://www.aumvibrations.com';
    return raw.split(',')[0].trim().replace(/\/+$/, '');
  }

  /**
   * Sends mail through the provider while enforcing a local hourly cap, so we
   * never exceed the email provider's rate limit (Mailjet imposes a temporary
   * 10 emails/hour limit on new accounts). Configurable via EMAIL_MAX_PER_HOUR.
   * Uses an in-memory sliding window (single-instance deployment). Transactional
   * callers already treat send failures as non-blocking.
   */
  private async deliver(options: any): Promise<any> {
    const maxPerHour = +this.configService.get('EMAIL_MAX_PER_HOUR') || 10;
    const now = Date.now();
    const windowStart = now - 60 * 60 * 1000;
    this.sentTimestamps = this.sentTimestamps.filter((t) => t > windowStart);
    if (this.sentTimestamps.length >= maxPerHour) {
      throw new Error(
        `Email rate limit reached (${maxPerHour}/hour) — send skipped to respect provider limit`,
      );
    }
    this.sentTimestamps.push(now);
    return this.mailerService.sendMail(options);
  }

  async sendVerificationEmail(user: User, otp: string): Promise<void> {
    if (!this.emailEnabled) {
      console.log('📧 [DEV MODE] Verification email would be sent to:', user.email);
      console.log('🔢 Verification OTP:', otp);
      return;
    }

    try {
      if (!this.mailerService) {
        throw new Error('Mailer service not initialized');
      }
      
      console.log('📤 Attempting to send verification email...');
      console.log('   To:', user.email);
      console.log('   OTP:', otp);
      
      const result = await this.deliver({
        to: user.email,
        subject: 'Verify your AUMSHOP email address',
        template: './verification',
        context: {
          firstName: user.firstName,
          otp,
        },
      });
      
      console.log('✅ Verification email sent successfully!');
      console.log('   Response:', JSON.stringify(result, null, 2));
    } catch (error) {
      console.error('❌ Failed to send verification email!');
      console.error('   Error:', error.message);
      console.error('   Stack:', error.stack);
      // Re-throw to let caller handle it
      throw new Error(`Email service error: ${error.message}`);
    }
  }

  async sendPasswordResetEmail(user: User, otp: string): Promise<void> {
    if (!this.emailEnabled) {
      console.log('📧 [DEV MODE] Password reset email would be sent to:', user.email);
      console.log('🔢 Reset OTP:', otp);
      return;
    }

    try {
      if (!this.mailerService) {
        throw new Error('Mailer service not initialized');
      }
      await this.deliver({
        to: user.email,
        subject: 'Reset your AUMSHOP password',
        template: './password-reset',
        context: {
          firstName: user.firstName,
          otp,
        },
      });
      console.log('✅ Password reset email sent successfully to:', user.email);
    } catch (error) {
      console.error('❌ Failed to send password reset email:', error.message);
      // Re-throw to let caller handle it
      throw new Error(`Email service error: ${error.message}`);
    }
  }

  async sendOrderConfirmation(order: Order): Promise<void> {
    if (!this.emailEnabled) {
      console.log('📧 [DEV MODE] Order confirmation would be sent to:', order.shippingEmail);
      console.log('📦 Order:', order.orderNumber);
      return;
    }

    try {
      if (!this.mailerService) {
        throw new Error('Mailer service not initialized');
      }
      await this.deliver({
        to: order.shippingEmail,
        subject: `Order Confirmation - ${order.orderNumber}`,
        template: './order-confirmation',
        context: {
          firstName: order.shippingFullName.split(' ')[0],
          orderNumber: order.orderNumber,
          order,
          frontendUrl: this.getSiteUrl(),
          isPickup: order.deliveryMethod === 'pickup',
        },
      });
      console.log('✅ Order confirmation email sent successfully to:', order.shippingEmail);
    } catch (error) {
      console.error('❌ Failed to send order confirmation email:', error.message);
      // Don't re-throw for order confirmation - log only
    }
  }

  async sendShippingNotification(order: Order): Promise<void> {
    if (!this.emailEnabled) {
      console.log('📧 [DEV MODE] Shipping notification would be sent to:', order.shippingEmail);
      console.log('📦 Order:', order.orderNumber, 'Tracking:', order.trackingNumber);
      return;
    }

    try {
      if (!this.mailerService) {
        throw new Error('Mailer service not initialized');
      }
      await this.deliver({
        to: order.shippingEmail,
        subject: `Your order has been shipped - ${order.orderNumber}`,
        template: './shipping-notification',
        context: {
          firstName: order.shippingFullName.split(' ')[0],
          orderNumber: order.orderNumber,
          trackingNumber: order.trackingNumber,
          carrier: order.carrier,
          frontendUrl: this.getSiteUrl(),
        },
      });
      console.log('✅ Shipping notification email sent successfully to:', order.shippingEmail);
    } catch (error) {
      console.error('❌ Failed to send shipping notification email:', error.message);
      // Don't re-throw for shipping notification - log only
    }
  }

  /**
   * Notify the admin that a shopper wants a specific bowl restocked. Reuses
   * the same delivery path (hourly cap + dev-mode console fallback) as every
   * other transactional email. Cooldown/spam guarding lives in
   * RestockService — by the time this is called we've already decided the
   * email should go out.
   */
  async sendRestockRequestEmail(
    productTitle: string,
    productSku: string,
    requesterEmail: string,
  ): Promise<void> {
    const adminEmail = this.configService.get('ADMIN_EMAIL') || 'contact@aumvibrations.com';

    if (!this.emailEnabled) {
      console.log('📧 [DEV MODE] Restock request email would be sent');
      console.log('   Product:', productTitle, `(${productSku})`);
      console.log('   Requested by:', requesterEmail);
      console.log('   To:', adminEmail);
      return;
    }

    try {
      if (!this.mailerService) {
        throw new Error('Mailer service not initialized');
      }
      await this.deliver({
        to: adminEmail,
        replyTo: requesterEmail,
        subject: `[Restock Request] ${productTitle}`,
        html: `
          <h2>Restock Request</h2>
          <p><strong>Product:</strong> ${productTitle}</p>
          <p><strong>SKU:</strong> ${productSku}</p>
          <p><strong>Requested by:</strong> ${requesterEmail}</p>
          <p>A customer would like to be notified when this product is back in stock.</p>
        `,
      });
      console.log('✅ Restock request email sent successfully for:', productTitle);
    } catch (error) {
      console.error('❌ Failed to send restock request email:', error.message);
      throw new Error(`Email service error: ${error.message}`);
    }
  }

  async sendContactEmail(name: string, email: string, message: string): Promise<void> {
    const adminEmail = this.configService.get('ADMIN_EMAIL') || 'contact@aumvibrations.com';
    
    if (!this.emailEnabled) {
      console.log('📧 [DEV MODE] Contact email would be sent');
      console.log('   From:', name, `<${email}>`);
      console.log('   To:', adminEmail);
      console.log('   Message:', message);
      return;
    }

    try {
      if (!this.mailerService) {
        throw new Error('Mailer service not initialized');
      }
      await this.deliver({
        to: adminEmail,
        replyTo: email,
        subject: `[Contact Form] Message from ${name}`,
        html: `
          <h2>New Contact Form Submission</h2>
          <p><strong>Name:</strong> ${name}</p>
          <p><strong>Email:</strong> ${email}</p>
          <p><strong>Message:</strong></p>
          <p>${message.replace(/\n/g, '<br>')}</p>
        `,
      });
      console.log('✅ Contact email sent successfully from:', email);
    } catch (error) {
      console.error('❌ Failed to send contact email:', error.message);
      throw new Error(`Email service error: ${error.message}`);
    }
  }
}
