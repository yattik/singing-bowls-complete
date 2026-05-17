import {
  Controller,
  Post,
  Body,
  Headers,
  RawBodyRequest,
  Req,
} from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { Request } from 'express';
import { PaymentsService } from './payments.service';

@ApiTags('payments')
@Controller('payments')
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  // ================= Stripe Endpoints =================

  @Post('create-intent')
  @ApiOperation({ summary: 'Create Stripe payment intent' })
  async createIntent(@Body() body: { orderId: string }) {
    return this.paymentsService.createPaymentIntent(body.orderId);
  }

  @Post('verify-intent')
  @ApiOperation({ summary: 'Verify Stripe payment intent status (fallback for local dev without webhooks)' })
  async verifyIntent(@Body() body: { paymentIntentId: string }) {
    return this.paymentsService.verifyPaymentIntent(body.paymentIntentId);
  }

  @Post('webhook')
  @ApiOperation({ summary: 'Stripe webhook handler' })
  async handleWebhook(
    @Headers('stripe-signature') signature: string,
    @Req() request: RawBodyRequest<Request>,
  ) {
    return this.paymentsService.handleWebhook(
      signature,
      request.rawBody,
    );
  }

  // ================= PayPal Endpoints =================

  @Post('paypal/create-order')
  @ApiOperation({ summary: 'Create PayPal order for checkout' })
  async createPayPalOrder(@Body() body: { orderId: string }) {
    return this.paymentsService.createPayPalOrder(body.orderId);
  }

  @Post('paypal/capture-order')
  @ApiOperation({ summary: 'Capture PayPal order after user approval' })
  async capturePayPalOrder(@Body() body: { paypalOrderId: string }) {
    return this.paymentsService.capturePayPalOrder(body.paypalOrderId);
  }
}
