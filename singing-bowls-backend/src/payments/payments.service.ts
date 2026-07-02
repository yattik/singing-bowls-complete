import {
  Injectable,
  Logger,
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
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
import { DiscountCodesService } from '../discount-codes/discount-codes.service';
import { StoreCreditService } from '../store-credit/store-credit.service';

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);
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
    private discountCodesService: DiscountCodesService,
    private storeCreditService: StoreCreditService,
  ) {
    this.stripe = new Stripe(configService.get('STRIPE_SECRET_KEY'), {
      apiVersion: '2023-10-16',
    });

    // Initialize PayPal client
    const paypalClientId = configService.get('PAYPAL_CLIENT_ID');
    const paypalClientSecret = configService.get('PAYPAL_CLIENT_SECRET');
    const isProduction = configService.get('NODE_ENV') === 'production';

    if (!paypalClientId || !paypalClientSecret) {
      this.logger.warn(
        'PayPal credentials are missing. PAYPAL_CLIENT_ID and PAYPAL_CLIENT_SECRET ' +
          'must be set for PayPal checkout to work.',
      );
    } else {
      this.logger.log(
        `PayPal client initialized in ${isProduction ? 'Production' : 'Sandbox'} mode.`,
      );
    }
    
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

  /**
   * Enforce that the caller is allowed to act on this order's payment.
   *
   * Orders owned by a registered user (userId set) may only be paid/captured by
   * that user. Without this check any anonymous caller who learned an order id
   * could drive another customer's payment lifecycle or harvest Stripe client
   * secrets. Guest orders (userId null) have no owner to match against, so the
   * order id acts as the access secret — consistent with guest checkout.
   */
  private assertOrderAccess(order: Order, requesterId?: string) {
    if (order.userId && order.userId !== requesterId) {
      throw new ForbiddenException('You do not have access to this order');
    }
  }

  async createPaymentIntent(orderId: string, requesterId?: string) {
    const order = await this.ordersRepository.findOne({
      where: { id: orderId },
      relations: ['items'],
    });

    if (!order) {
      throw new NotFoundException('Order not found');
    }

    this.assertOrderAccess(order, requesterId);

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
  async createPayPalOrder(orderId: string, requesterId?: string) {
    const order = await this.ordersRepository.findOne({
      where: { id: orderId },
      relations: ['items'],
    });

    if (!order) {
      throw new BadRequestException('Order not found');
    }

    this.assertOrderAccess(order, requesterId);

    if (!order.items || order.items.length === 0) {
      throw new BadRequestException('Order has no items');
    }

    // Idempotency: if a pending PayPal payment already exists for this order,
    // reuse it instead of creating a new one (avoids OneToOne constraint violation
    // when the user clicks PayPal twice).
    const existingPayment = await this.paymentsRepository.findOne({
      where: { orderId: order.id },
    });
    if (
      existingPayment &&
      existingPayment.paymentProvider === 'paypal' &&
      existingPayment.status === 'pending' &&
      existingPayment.paypalOrderId
    ) {
      this.logger.log(
        `Reusing existing pending PayPal order ${existingPayment.paypalOrderId} for order ${order.id}`,
      );
      return {
        paypalOrderId: existingPayment.paypalOrderId,
        status: 'CREATED',
      };
    }

    // PayPal requires:
    //   amount.value === itemTotal + shipping + taxTotal + handling + insurance
    //                    - discount - shippingDiscount
    // and itemTotal === sum(items[i].unitAmount * items[i].quantity)
    // Any mismatch returns PAYMENT_AMOUNT_NOT_PATTERN_MATCHING_ITEM_AMOUNT.
    const subtotal = parseFloat(order.subtotal.toString());
    const shippingCost = parseFloat(order.shippingCost.toString());
    const tax = parseFloat((order.tax ?? 0).toString());
    const discount = parseFloat((order.discount ?? 0).toString());
    const storeCredit = parseFloat((order.storeCreditApplied ?? 0).toString());
    const total = parseFloat(order.total.toString());

    // PayPal's breakdown equation is:
    //   amount.value === itemTotal + shipping + taxTotal − discount
    // and it exposes only a single `discount` bucket. Store credit is money
    // already deducted from order.total (reserved from the customer's balance at
    // order creation), so from PayPal's perspective it behaves exactly like a
    // discount. Discount codes and store credit are mutually exclusive (enforced
    // in OrdersService.create), so folding both into the one discount bucket is
    // safe and always reconciles. Without subtracting store credit here, any
    // order paid partly with store credit fails creation with
    // PAYMENT_AMOUNT_NOT_PATTERN_MATCHING_ITEM_AMOUNT.
    const discountTotal = discount + storeCredit;

    const breakdown: any = {
      itemTotal: {
        currencyCode: order.currency,
        value: subtotal.toFixed(2),
      },
      shipping: {
        currencyCode: order.currency,
        value: shippingCost.toFixed(2),
      },
    };
    if (tax > 0) {
      breakdown.taxTotal = {
        currencyCode: order.currency,
        value: tax.toFixed(2),
      };
    }
    if (discountTotal > 0) {
      breakdown.discount = {
        currencyCode: order.currency,
        value: discountTotal.toFixed(2),
      };
    }

    const orderRequest: OrderRequest = {
      intent: CheckoutPaymentIntent.Capture,
      purchaseUnits: [
        {
          referenceId: order.id,
          customId: order.orderNumber,
          amount: {
            currencyCode: order.currency,
            value: total.toFixed(2),
            breakdown,
          },
          items: order.items.map((item) => ({
            name: (item.productTitle || 'Product').slice(0, 127),
            quantity: item.quantity.toString(),
            unitAmount: {
              currencyCode: order.currency,
              value: parseFloat(item.unitPrice.toString()).toFixed(2),
            },
          })),
        },
      ],
    };

    let result: any;
    try {
      const response = await this.paypalOrdersController.createOrder({
        body: orderRequest,
        prefer: 'return=representation',
      });
      result = response.result;
    } catch (error) {
      this.logger.error(
        `Failed to create PayPal order for order ${order.id}: ${this.getPayPalErrorDetails(error)}`,
      );
      throw new BadRequestException(
        `PayPal order creation failed: ${this.getPayPalErrorDetails(error)}`,
      );
    }

    const paypalOrderId = result.id;

    // Either update the existing payment record or create a new one.
    if (existingPayment) {
      existingPayment.paymentProvider = 'paypal';
      existingPayment.paypalOrderId = paypalOrderId;
      existingPayment.amount = order.total;
      existingPayment.currency = order.currency;
      existingPayment.status = 'pending';
      existingPayment.failureReason = null;
      await this.paymentsRepository.save(existingPayment);
    } else {
      const payment = this.paymentsRepository.create({
        orderId: order.id,
        paymentProvider: 'paypal',
        paypalOrderId: paypalOrderId,
        amount: order.total,
        currency: order.currency,
        status: 'pending',
      });
      await this.paymentsRepository.save(payment);
    }

    return {
      paypalOrderId: paypalOrderId,
      status: result.status,
    };
  }

  /**
   * Capture a PayPal order after user approval
   */
  async capturePayPalOrder(paypalOrderId: string, requesterId?: string) {
    // Resolve and authorize ownership BEFORE hitting PayPal, so an anonymous
    // caller can't capture (settle) a payment against someone else's order.
    const payment = await this.paymentsRepository.findOne({
      where: { paypalOrderId },
      relations: ['order'],
    });

    if (!payment || !payment.order) {
      throw new NotFoundException('PayPal order not found');
    }

    this.assertOrderAccess(payment.order, requesterId);

    let result: any;
    try {
      const response = await this.paypalOrdersController.captureOrder({
        id: paypalOrderId,
        prefer: 'return=representation',
      });
      result = response.result;
    } catch (error) {
      this.logger.error(
        `Failed to capture PayPal order ${paypalOrderId}: ${this.getPayPalErrorDetails(error)}`,
      );
      throw new BadRequestException(
        `PayPal capture failed: ${this.getPayPalErrorDetails(error)}`,
      );
    }

    {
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

          // Stock failure → automatic refund. The discount-code slot was never
          // recorded (we only record after a confirmed paid state) so nothing
          // to release here. Just return.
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

        // Now that the order is confirmed paid, record the discount-code usage.
        // This is the single source of truth for "the customer used their slot",
        // so cancelled / failed / refunded orders never consume a slot. The
        // call is idempotent on (discountCodeId, orderId).
        if (payment.order.discountCode) {
          try {
            await this.discountCodesService.recordUsage(
              payment.order.discountCode,
              payment.order.userId,
              payment.order.id,
            );
          } catch (error) {
            this.logger.error(
              `Failed to record discount code usage for order ${payment.order.id}: ` +
              (error instanceof Error ? error.message : error),
            );
          }
        }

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

        // Defensive release in case usage was somehow recorded for this order
        // already (e.g. webhook + manual capture race). Idempotent no-op
        // when there's nothing to release.
        if (payment.order.discountCode) {
          await this.discountCodesService
            .releaseUsageForOrder(payment.order.id)
            .catch((err) => this.logger.error(
              `Failed to release discount code for failed order ${payment.order.id}: ${this.getErrorMessage(err)}`,
            ));
        }

        // Return any reserved store credit so the customer gets it back.
        await this.releaseStoreCreditForOrder(payment.order);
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

      // Record discount-code usage now that the order is confirmed paid.
      // Idempotent — safe even if the webhook fires alongside verifyPaymentIntent.
      if (payment.order.discountCode) {
        try {
          await this.discountCodesService.recordUsage(
            payment.order.discountCode,
            payment.order.userId,
            payment.order.id,
          );
        } catch (error) {
          this.logger.error(
            `Failed to record discount code usage for order ${payment.order.id}: ` +
            this.getErrorMessage(error),
          );
        }
      }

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
  async verifyPaymentIntent(paymentIntentId: string, requesterId?: string) {
    // Authorize against the local payment/order record before doing anything,
    // so a caller can't probe or finalize another customer's payment intent.
    const existingPayment = await this.paymentsRepository.findOne({
      where: { stripePaymentIntentId: paymentIntentId },
      relations: ['order'],
    });

    if (!existingPayment || !existingPayment.order) {
      throw new NotFoundException('Payment intent not found');
    }

    this.assertOrderAccess(existingPayment.order, requesterId);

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

      // Release any recorded discount-code usage so the customer can retry.
      // Idempotent if nothing was recorded yet (typical case for a failed
      // payment, since recordUsage only fires on success).
      if (payment.order.discountCode) {
        await this.discountCodesService
          .releaseUsageForOrder(payment.order.id)
          .catch((err) => this.logger.error(
            `Failed to release discount code for failed order ${payment.order.id}: ${this.getErrorMessage(err)}`,
          ));
      }

      // Return any reserved store credit to the customer's balance.
      await this.releaseStoreCreditForOrder(payment.order);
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

        // Release the discount-code slot so the customer can use it again.
        if (payment.order.discountCode) {
          await this.discountCodesService
            .releaseUsageForOrder(payment.order.id)
            .catch((err) => this.logger.error(
              `Failed to release discount code for refunded order ${payment.order.id}: ${this.getErrorMessage(err)}`,
            ));
        }

        // The card refund only returns the card-paid remainder. Return the
        // store-credit portion to the balance too so the customer is whole.
        await this.releaseStoreCreditForOrder(payment.order);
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

      // Defensive release. Usage shouldn't have been recorded yet (we record
      // only after a successful markPaymentSucceeded), but with concurrent
      // webhook/verify paths this stays safe and idempotent.
      if (payment.order.discountCode) {
        await this.discountCodesService
          .releaseUsageForOrder(payment.order.id)
          .catch((err) => this.logger.error(
            `Failed to release discount code after stock-failure refund (order ${payment.order.id}): ${this.getErrorMessage(err)}`,
          ));
      }

      // Return the store-credit portion to the customer's balance.
      await this.releaseStoreCreditForOrder(payment.order);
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

      // Defensive release: see comment in refundStripePaymentForStockFailure.
      if (payment.order.discountCode) {
        await this.discountCodesService
          .releaseUsageForOrder(payment.order.id)
          .catch((err) => this.logger.error(
            `Failed to release discount code after PayPal stock-failure refund (order ${payment.order.id}): ${this.getErrorMessage(err)}`,
          ));
      }

      // Return the store-credit portion to the customer's balance.
      await this.releaseStoreCreditForOrder(payment.order);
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

  /**
   * Return any store credit reserved for an order back to the customer.
   * Idempotent and self-contained (logs its own failures) so it can be called
   * defensively from every failure/refund path without extra try/catch noise.
   */
  private async releaseStoreCreditForOrder(order: Order): Promise<void> {
    if (!order || Number(order.storeCreditApplied) <= 0) return;
    await this.storeCreditService
      .releaseForOrder(order.id)
      .catch((err) =>
        this.logger.error(
          `Failed to release store credit for order ${order.id}: ${this.getErrorMessage(err)}`,
        ),
      );
  }

  /**
   * Extract a useful error message from a PayPal SDK error so we can log the
   * real reason (e.g. invalid breakdown, invalid currency, expired token) instead
   * of a generic "Internal Server Error".
   */
  private getPayPalErrorDetails(error: unknown): string {
    const anyErr = error as any;
    if (anyErr?.body) {
      try {
        const body =
          typeof anyErr.body === 'string' ? JSON.parse(anyErr.body) : anyErr.body;
        const issue =
          body?.details?.[0]?.issue ||
          body?.name ||
          body?.error ||
          body?.message;
        const description =
          body?.details?.[0]?.description ||
          body?.error_description ||
          body?.message;
        if (issue && description) {
          return `${issue} - ${description}`;
        }
        return issue || description || JSON.stringify(body);
      } catch {
        return String(anyErr.body);
      }
    }
    if (anyErr?.message) {
      return anyErr.message;
    }
    return String(error);
  }
}
