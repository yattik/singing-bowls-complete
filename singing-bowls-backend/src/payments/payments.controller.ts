import {
  Controller,
  Post,
  Body,
  Headers,
  RawBodyRequest,
  Req,
  UseGuards,
  Request,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { Request as ExpressRequest } from 'express';
import { PaymentsService } from './payments.service';
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard';

@ApiTags('payments')
@Controller('payments')
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  // ================= Stripe Endpoints =================

  @Post('create-intent')
  @UseGuards(OptionalJwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create Stripe payment intent' })
  async createIntent(@Body() body: { orderId: string }, @Request() req) {
    return this.paymentsService.createPaymentIntent(body.orderId, req.user?.id);
  }

  @Post('verify-intent')
  @UseGuards(OptionalJwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Verify Stripe payment intent status (fallback for local dev without webhooks)' })
  async verifyIntent(@Body() body: { paymentIntentId: string }, @Request() req) {
    return this.paymentsService.verifyPaymentIntent(
      body.paymentIntentId,
      req.user?.id,
    );
  }

  @Post('webhook')
  @ApiOperation({ summary: 'Stripe webhook handler' })
  async handleWebhook(
    @Headers('stripe-signature') signature: string,
    @Req() request: RawBodyRequest<ExpressRequest>,
  ) {
    return this.paymentsService.handleWebhook(
      signature,
      request.rawBody,
    );
  }

  // ================= PayPal Endpoints =================

  @Post('paypal/create-order')
  @UseGuards(OptionalJwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create PayPal order for checkout' })
  async createPayPalOrder(@Body() body: { orderId: string }, @Request() req) {
    return this.paymentsService.createPayPalOrder(body.orderId, req.user?.id);
  }

  @Post('paypal/capture-order')
  @UseGuards(OptionalJwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Capture PayPal order after user approval' })
  async capturePayPalOrder(
    @Body() body: { paypalOrderId: string },
    @Request() req,
  ) {
    return this.paymentsService.capturePayPalOrder(
      body.paypalOrderId,
      req.user?.id,
    );
  }
}
