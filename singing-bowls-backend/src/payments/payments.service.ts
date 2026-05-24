import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import Stripe from 'stripe';
import {
  Client,
  Environment,
  LogLevel,
  OrdersController as PayPalOrdersController,
  PaymentsController as PayPalPaymentsController,
  CheckoutPaymentIntent,
  OrderRequest,
} from '@paypal/paypal-server-sdk';
import { Payment } from './entities/payment.entity';
import { Order } from '../orders/entities/order.entity';
import { Product } from '../products/entities/product.entity';
import { EmailService } from '../email/email.service';
import { OrdersService } from '../orders/orders.service';

@Injectable()
export class PaymentsService {
  private stripe: Stripe;
  private paypalClient: Client;
  private paypalOrdersController: PayPalOrdersController;
  private paypalPaymentsController: PayPalPaymentsController;

  constructor(
    @InjectRepository(Payment)
    private paymentsRepository: Repository<Payment>,
    @InjectRepository(Order)
    private ordersRepository: Repository<Order>,
    @InjectRepository(Product)
    private productsRepository: Repository<Product>,
    private configService: ConfigService,
    private emailService: EmailService,
    private ordersService: OrdersService,
  ) {
    this.stripe = new Stripe(configService.get('STRIPE_SECRET_KEY'), {
      apiVersion: '2023-10-16',
    });

    // Initialize PayPal client
    const paypalClientId = configService.get('PAYPAL_CLIENT_ID');
    const paypalClientSecret = configService.get('PAYPAL_CLIENT_SECRET');
    const isProduction = configService.get('NODE_ENV') === 'production';
    
    this.paypalClient = new Client({
      clientCredentialsAuthCredentials: {
        oAuthClientId: paypalClientId,
        oAuthClientSecret: paypalClientSecret,
      },
      timeout: 0,
      environment: isProduction ? Environment.Production : Environment.Sandbox,
      logging: {
        logLevel: LogLevel.Info,
        logRequest: { logBody: true },
        logResponse: { logHeaders: true },
      },
    });
    
    this.paypalOrdersController = new PayPalOrdersController(this.paypalClient);
    this.paypalPaymentsController = new PayPalPaymentsController(this.paypalClient);
  }

  async createPaymentIntent(orderId: string) {
    const order = await this.ordersRepository.findOne({
      where: { id: orderId },
      relations: ['items'],
    });

    if (!order) {
      throw new Error('Order not found');
    }

    const paymentIntent = await this.stripe.paymentIntents.create({
      amount: Math.round(parseFloat(order.total.toString()) * 100), // Convert to cents
      currency: order.currency.toLowerCase(),
      metadata: {
        orderId: order.id,
        orderNumber: order.orderNumber,
      },
    });

    const payment = this.paymentsRepository.create({
      orderId: order.id,
      paymentProvider: 'stripe',
      stripePaymentIntentId: paymentIntent.id,
      amount: order.total,
      currency: order.currency,
      status: 'pending',
    });

    await this.paymentsRepository.save(payment);

    return {
      clientSecret: paymentIntent.client_secret,
      paymentIntentId: paymentIntent.id,
    };
  }

  // ================= PayPal Methods =================

  /**
   * Create a PayPal order for the given order ID
   */
  async createPayPalOrder(orderId: string) {
    const order = await this.ordersRepository.findOne({
      where: { id: orderId },
      relations: ['items'],
    });

    if (!order) {
      throw new Error('Order not found');
    }

    const orderRequest: OrderRequest = {
      intent: CheckoutPaymentIntent.Capture,
      purchaseUnits: [
        {
          referenceId: order.id,
          customId: order.orderNumber,
          amount: {
            currencyCode: order.currency,
            value: parseFloat(order.total.toString()).toFixed(2),
            breakdown: {
              itemTotal: {
                currencyCode: order.currency,
                value: parseFloat(order.subtotal.toString()).toFixed(2),
              },
              shipping: {
                currencyCode: order.currency,
                value: parseFloat(order.shippingCost.toString()).toFixed(2),
              },
            },
          },
          items: order.items.map((item) => ({
            name: item.productTitle || 'Product',
            quantity: item.quantity.toString(),
            unitAmount: {
              currencyCode: order.currency,
              value: parseFloat(item.unitPrice.toString()).toFixed(2),
            },
          })),
        },
      ],
    };

    const { result } = await this.paypalOrdersController.createOrder({
      body: orderRequest,
      prefer: 'return=representation',
    });

    const paypalOrderId = result.id;

    // Create payment record
    const payment = this.paymentsRepository.create({
      orderId: order.id,
      paymentProvider: 'paypal',
      paypalOrderId: paypalOrderId,
      amount: order.total,
      currency: order.currency,
      status: 'pending',
    });

    await this.paymentsRepository.save(payment);

    return {
      paypalOrderId: paypalOrderId,
      status: result.status,
    };
  }

  /**
   * Capture a PayPal order after user approval
   */
  async capturePayPalOrder(paypalOrderId: string) {
    const { result } = await this.paypalOrdersController.captureOrder({
      id: paypalOrderId,
      prefer: 'return=representation',
    });

    const payment = await this.paymentsRepository.findOne({
      where: { paypalOrderId },
      relations: ['order'],
    });

    if (payment) {
      if (result.status === 'COMPLETED') {
        try {
          await this.ordersService.deductStockForOrder(payment.orderId);
        } catch (error) {
          console.error(
            `[capturePayPalOrder] Stock deduction failed for order ${payment.orderId}, ` +
            `PayPal order ${paypalOrderId}. Issuing automatic refund.`,
            error instanceof Error ? error.message : error,
          );
          const captureId = this.getPayPalCaptureId(result);
          await this.refundPayPalCaptureForStockFailure(payment, captureId, error);

          return {
            status: payment.status === 'refunded' ? 'REFUNDED' : 'REFUND_FAILED',
            orderId: payment.orderId,
            orderNumber: payment.order?.orderNumber ?? null,
          };
        }

        const paymentUpdated = await this.markPaymentSucceeded(payment, 'paypal');
        if (!paymentUpdated) {
          return {
            status: result.status,
            orderId: payment.orderId,
            orderNumber: payment.order?.orderNumber ?? null,
          };
        }

        payment.status = 'succeeded';
        payment.paymentMethod = 'paypal';

        payment.order.status = 'paid';
        await this.ordersRepository.save(payment.order);

        // Send confirmation email (non-blocking)
        try {
          await this.emailService.sendOrderConfirmation(payment.order);
        } catch (error) {
          console.error('Failed to send order confirmation email:', error.message);
        }
      } else if (!['succeeded', 'refunded', 'partially_refunded'].includes(payment.status)) {
        payment.status = 'failed';
        payment.failureReason = `PayPal order status: ${result.status}`;
        await this.paymentsRepository.save(payment);

        payment.order.status = 'payment_failed';
        await this.ordersRepository.save(payment.order);

        // Restore stock using the idempotent method
        // This is safe to call multiple times - it will only restore once
        await this.ordersService.restoreStockForOrder(payment.orderId);
      }
    }

    return {
      status: result.status,
      orderId: payment?.orderId ?? null,
      orderNumber: payment?.order?.orderNumber ?? null,
    };
  }

  // ================= Stripe Methods =================

  async handleWebhook(signature: string, rawBody: Buffer) {
    const webhookSecret = this.configService.get('STRIPE_WEBHOOK_SECRET');

    let event: Stripe.Event;

    try {
      event = this.stripe.webhooks.constructEvent(
        rawBody,
        signature,
        webhookSecret,
      );
    } catch (err) {
      throw new Error(`Webhook signature verification failed: ${err.message}`);
    }

    switch (event.type) {
      case 'payment_intent.succeeded':
        await this.handlePaymentSuccess(event.data.object as Stripe.PaymentIntent);
        break;
      case 'payment_intent.payment_failed':
        await this.handlePaymentFailed(event.data.object as Stripe.PaymentIntent);
        break;
      case 'charge.refunded':
        await this.handleRefund(event.data.object as Stripe.Charge);
        break;
    }

    return { received: true };
  }

  private async handlePaymentSuccess(paymentIntent: Stripe.PaymentIntent) {
    const payment = await this.paymentsRepository.findOne({
      where: { stripePaymentIntentId: paymentIntent.id },
      relations: ['order'],
    });

    if (!payment || payment.status === 'succeeded') {
      return;
    }

    if (['refunded', 'partially_refunded'].includes(payment.status)) {
      return;
    }

    if (['cancelled', 'refunded'].includes(payment.order.status)) {
      await this.refundStripePaymentForStockFailure(
        payment,
        paymentIntent,
        new Error(`Order is ${payment.order.status}`),
      );
      return;
    }

    try {
      await this.ordersService.deductStockForOrder(payment.orderId);
    } catch (error) {
      console.error(
        `[handlePaymentSuccess] Stock deduction failed for order ${payment.orderId}, ` +
        `payment intent ${paymentIntent.id}. Issuing automatic refund.`,
        error instanceof Error ? error.message : error,
      );
      await this.refundStripePaymentForStockFailure(payment, paymentIntent, error);
      return;
    }

    const paymentMethod = paymentIntent.payment_method_types[0];
    const paymentUpdated = await this.markPaymentSucceeded(payment, paymentMethod);
    if (paymentUpdated) {
      payment.status = 'succeeded';
      payment.paymentMethod = paymentMethod;

      payment.order.status = 'paid';
      await this.ordersRepository.save(payment.order);

      // Send confirmation email (non-blocking)
      try {
        await this.emailService.sendOrderConfirmation(payment.order);
      } catch (error) {
        console.error('Failed to send order confirmation email:', error.message);
        // Continue with payment processing even if email fails
      }
    }
  }

  private async markPaymentSucceeded(payment: Payment, paymentMethod: string): Promise<boolean> {
    const result = await this.paymentsRepository
      .createQueryBuilder()
      .update(Payment)
      .set({ status: 'succeeded', paymentMethod })
      .where('id = :paymentId', { paymentId: payment.id })
      .andWhere('status NOT IN (:...terminalStatuses)', {
        terminalStatuses: ['succeeded', 'refunded', 'partially_refunded'],
      })
      .execute();

    return result.affected === 1;
  }

  /**
   * Called by the frontend after Stripe redirects back to the app.
   * Retrieves the PaymentIntent directly from Stripe and processes the result.
   * This is the fallback for local dev where webhooks cannot reach localhost.
   */
  async verifyPaymentIntent(paymentIntentId: string) {
    const paymentIntent = await this.stripe.paymentIntents.retrieve(paymentIntentId);

    if (paymentIntent.status === 'succeeded') {
      await this.handlePaymentSuccess(paymentIntent);
    } else if (
      paymentIntent.status === 'canceled' ||
      paymentIntent.last_payment_error
    ) {
      await this.handlePaymentFailed(paymentIntent);
    }
    // 'requires_action' and 'processing' are transitional states — no action needed

    const payment = await this.paymentsRepository.findOne({
      where: { stripePaymentIntentId: paymentIntentId },
      relations: ['order'],
    });

    return {
      status: payment?.status ?? paymentIntent.status,
      providerStatus: paymentIntent.status,
      orderStatus: payment?.order?.status ?? null,
      orderId: payment?.orderId ?? null,
      orderNumber: payment?.order?.orderNumber ?? null,
    };
  }

  private async handlePaymentFailed(paymentIntent: Stripe.PaymentIntent) {
    const payment = await this.paymentsRepository.findOne({
      where: { stripePaymentIntentId: paymentIntent.id },
      relations: ['order', 'order.items'],
    });

    if (payment) {
      // Only process if not already marked as failed (idempotency)
      if (payment.status === 'failed') {
        console.log(`Payment ${paymentIntent.id} already marked as failed, skipping`);
        return;
      }

      if (['succeeded', 'refunded', 'partially_refunded'].includes(payment.status)) {
        console.log(`Payment ${paymentIntent.id} is ${payment.status}, skipping failure handling`);
        return;
      }

      payment.status = 'failed';
      payment.failureReason = paymentIntent.last_payment_error?.message;
      await this.paymentsRepository.save(payment);

      payment.order.status = 'payment_failed';
      await this.ordersRepository.save(payment.order);

      // Restore stock using the idempotent method
      // This is safe to call multiple times - it will only restore once
      await this.ordersService.restoreStockForOrder(payment.orderId);
    }
  }

  private async handleRefund(charge: Stripe.Charge) {
    const paymentIntent = charge.payment_intent as string;
    const payment = await this.paymentsRepository.findOne({
      where: { stripePaymentIntentId: paymentIntent },
      relations: ['order'],
    });

    if (payment) {
      const refundedAmount = charge.amount_refunded / 100;
      payment.amountRefunded = refundedAmount;
      const isFullRefund = refundedAmount >= parseFloat(payment.amount.toString());
      payment.status = isFullRefund ? 'refunded' : 'partially_refunded';
      await this.paymentsRepository.save(payment);

      payment.order.status = 'refunded';
      await this.ordersRepository.save(payment.order);

      // Restore stock on full refund using the idempotent method
      // This is safe to call multiple times - it will only restore once
      if (isFullRefund) {
        await this.ordersService.restoreStockForOrder(payment.orderId);
      }
    }
  }

  private async refundStripePaymentForStockFailure(
    payment: Payment,
    paymentIntent: Stripe.PaymentIntent,
    error: unknown,
  ) {
    const reason = this.getErrorMessage(error);
    payment.paymentMethod = paymentIntent.payment_method_types[0];

    try {
      const refund = await this.stripe.refunds.create({
        payment_intent: paymentIntent.id,
      });

      payment.status = 'refunded';
      payment.amountRefunded = refund.amount / 100;
      payment.failureReason = `Payment succeeded but stock could not be deducted: ${reason}. Automatic refund ${refund.id} created.`;
      await this.paymentsRepository.save(payment);

      payment.order.status = 'refunded';
      await this.ordersRepository.save(payment.order);
    } catch (refundError) {
      payment.status = 'failed';
      payment.failureReason = `Payment succeeded but stock could not be deducted: ${reason}. Automatic refund failed: ${this.getErrorMessage(refundError)}`;
      await this.paymentsRepository.save(payment);

      payment.order.status = 'payment_failed';
      await this.ordersRepository.save(payment.order);
    }
  }

  private async refundPayPalCaptureForStockFailure(
    payment: Payment,
    captureId: string | null,
    error: unknown,
  ) {
    const reason = this.getErrorMessage(error);
    payment.paymentMethod = 'paypal';

    if (!captureId) {
      payment.status = 'failed';
      payment.failureReason = `PayPal payment captured but stock could not be deducted: ${reason}. Capture ID missing; manual refund required.`;
      await this.paymentsRepository.save(payment);

      payment.order.status = 'payment_failed';
      await this.ordersRepository.save(payment.order);
      return;
    }

    try {
      const { result } = await this.paypalPaymentsController.refundCapturedPayment({
        captureId,
        prefer: 'return=representation',
      });

      payment.status = 'refunded';
      payment.amountRefunded = result.amount?.value
        ? parseFloat(result.amount.value)
        : parseFloat(payment.amount.toString());
      payment.failureReason = `PayPal payment captured but stock could not be deducted: ${reason}. Automatic refund ${result.id} created.`;
      await this.paymentsRepository.save(payment);

      payment.order.status = 'refunded';
      await this.ordersRepository.save(payment.order);
    } catch (refundError) {
      payment.status = 'failed';
      payment.failureReason = `PayPal payment captured but stock could not be deducted: ${reason}. Automatic refund failed: ${this.getErrorMessage(refundError)}`;
      await this.paymentsRepository.save(payment);

      payment.order.status = 'payment_failed';
      await this.ordersRepository.save(payment.order);
    }
  }

  private getPayPalCaptureId(paypalOrder: any): string | null {
    const captures = paypalOrder.purchaseUnits
      ?.flatMap((purchaseUnit) => purchaseUnit.payments?.captures || [])
      ?.filter((capture) => capture.status === 'COMPLETED' || capture.status === undefined);

    return captures?.[0]?.id ?? null;
  }

  private getErrorMessage(error: unknown): string {
    if (error instanceof Error) {
      return error.message;
    }

    return String(error);
  }
}
