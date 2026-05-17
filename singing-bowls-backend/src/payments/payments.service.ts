import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import Stripe from 'stripe';
import {
  Client,
  Environment,
  LogLevel,
  OrdersController,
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
  private paypalOrdersController: OrdersController;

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
    
    this.paypalOrdersController = new OrdersController(this.paypalClient);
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
        payment.status = 'succeeded';
        payment.paymentMethod = 'paypal';
        await this.paymentsRepository.save(payment);

        payment.order.status = 'paid';
        await this.ordersRepository.save(payment.order);

        // Send confirmation email (non-blocking)
        try {
          await this.emailService.sendOrderConfirmation(payment.order);
        } catch (error) {
          console.error('Failed to send order confirmation email:', error.message);
        }
      } else {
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

    if (payment && payment.status !== 'succeeded') {
      payment.status = 'succeeded';
      payment.paymentMethod = paymentIntent.payment_method_types[0];
      await this.paymentsRepository.save(payment);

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

  /**
   * Called by the frontend after Stripe redirects back to the app.
   * Retrieves the PaymentIntent directly from Stripe and processes the result.
   * This is the fallback for local dev where webhooks cannot reach localhost.
   */
  async verifyPaymentIntent(paymentIntentId: string) {
    const paymentIntent = await this.stripe.paymentIntents.retrieve(paymentIntentId);

    if (paymentIntent.status === 'succeeded') {
      await this.handlePaymentSuccess(paymentIntent);
    } else if (paymentIntent.status === 'canceled' || paymentIntent.last_payment_error) {
      await this.handlePaymentFailed(paymentIntent);
    }

    const payment = await this.paymentsRepository.findOne({
      where: { stripePaymentIntentId: paymentIntentId },
      relations: ['order'],
    });

    return {
      status: paymentIntent.status,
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
}
