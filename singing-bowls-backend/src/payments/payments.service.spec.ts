import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { PaymentsService } from './payments.service';

/**
 * End-to-end integration tests for the PayPal checkout flow.
 *
 * The only thing mocked at the boundary is the PayPal SDK (the two controllers
 * the service talks to) plus the DB repositories and sibling services. Every
 * line of PaymentsService's PayPal logic runs for real, so these tests verify
 * the create -> capture -> (success | stock-failure refund | failure) paths and
 * the amount-breakdown maths that PayPal validates server-side. When real
 * sandbox/live keys are added, the same code paths execute — only the mocked
 * SDK calls become real network calls.
 */

// ----- helpers ---------------------------------------------------------------

/** A chainable TypeORM QueryBuilder stub for markPaymentSucceeded(). */
function makeQueryBuilder(affected = 1) {
  const qb: any = {};
  qb.update = jest.fn(() => qb);
  qb.set = jest.fn(() => qb);
  qb.where = jest.fn(() => qb);
  qb.andWhere = jest.fn(() => qb);
  qb.execute = jest.fn(async () => ({ affected }));
  return qb;
}

/** Build a plausible pending order. Overrides let each test tweak pricing. */
function makeOrder(overrides: Record<string, any> = {}) {
  return {
    id: 'order-1',
    orderNumber: 'AUM-0001',
    userId: 'user-1',
    currency: 'EUR',
    subtotal: 50,
    shippingCost: 7,
    tax: 0,
    discount: 0,
    discountCode: null,
    storeCreditApplied: 0,
    total: 57,
    status: 'pending',
    items: [{ productTitle: 'Tibetan Singing Bowl', quantity: 1, unitPrice: 50 }],
    ...overrides,
  };
}

/** A COMPLETED capture response with a single COMPLETED capture id. */
function completedCapture(captureId = 'CAP-1') {
  return {
    result: {
      id: 'PP-1',
      status: 'COMPLETED',
      purchaseUnits: [
        { payments: { captures: [{ id: captureId, status: 'COMPLETED' }] } },
      ],
    },
  };
}

interface Mocks {
  paymentsRepo: any;
  ordersRepo: any;
  productsRepo: any;
  configService: any;
  emailService: any;
  ordersService: any;
  discountCodesService: any;
  storeCreditService: any;
  paypalOrders: any;
  paypalPayments: any;
}

function createService(): { service: PaymentsService; mocks: Mocks } {
  const paymentsRepo = {
    findOne: jest.fn(),
    create: jest.fn((x: any) => ({ ...x })),
    save: jest.fn(async (x: any) => x),
    createQueryBuilder: jest.fn(() => makeQueryBuilder(1)),
  };
  const ordersRepo = {
    findOne: jest.fn(),
    save: jest.fn(async (x: any) => x),
  };
  const productsRepo = { findOne: jest.fn() };

  const configService = {
    get: jest.fn((key: string) => {
      const map: Record<string, string> = {
        STRIPE_SECRET_KEY: 'sk_test_dummy',
        STRIPE_WEBHOOK_SECRET: 'whsec_dummy',
        PAYPAL_CLIENT_ID: 'paypal-client-id',
        PAYPAL_CLIENT_SECRET: 'paypal-client-secret',
        NODE_ENV: 'test',
      };
      return map[key];
    }),
  };

  const emailService = { sendOrderConfirmation: jest.fn(async () => undefined) };
  const ordersService = {
    deductStockForOrder: jest.fn(async () => undefined),
    restoreStockForOrder: jest.fn(async () => undefined),
  };
  const discountCodesService = {
    recordUsage: jest.fn(async () => undefined),
    releaseUsageForOrder: jest.fn(async () => undefined),
  };
  const storeCreditService = { releaseForOrder: jest.fn(async () => undefined) };

  const service = new PaymentsService(
    paymentsRepo as any,
    ordersRepo as any,
    productsRepo as any,
    configService as any,
    emailService as any,
    ordersService as any,
    discountCodesService as any,
    storeCreditService as any,
  );

  // Swap the real PayPal SDK controllers (built in the constructor) for mocks.
  const paypalOrders = { createOrder: jest.fn(), captureOrder: jest.fn() };
  const paypalPayments = { refundCapturedPayment: jest.fn() };
  (service as any).paypalOrdersController = paypalOrders;
  (service as any).paypalPaymentsController = paypalPayments;

  return {
    service,
    mocks: {
      paymentsRepo,
      ordersRepo,
      productsRepo,
      configService,
      emailService,
      ordersService,
      discountCodesService,
      storeCreditService,
      paypalOrders,
      paypalPayments,
    },
  };
}

// ----- createPayPalOrder -----------------------------------------------------

describe('PaymentsService — createPayPalOrder', () => {
  it('builds a breakdown that reconciles for a plain order (no discount, no store credit)', async () => {
    const { service, mocks } = createService();
    mocks.ordersRepo.findOne.mockResolvedValue(makeOrder());
    mocks.paymentsRepo.findOne.mockResolvedValue(null);
    mocks.paypalOrders.createOrder.mockResolvedValue({
      result: { id: 'PP-NEW', status: 'CREATED' },
    });

    const res = await service.createPayPalOrder('order-1', 'user-1');

    expect(res).toEqual({ paypalOrderId: 'PP-NEW', status: 'CREATED' });

    const body = mocks.paypalOrders.createOrder.mock.calls[0][0].body;
    const unit = body.purchaseUnits[0];
    expect(unit.amount.value).toBe('57.00');
    expect(unit.amount.breakdown.itemTotal.value).toBe('50.00');
    expect(unit.amount.breakdown.shipping.value).toBe('7.00');
    expect(unit.amount.breakdown.discount).toBeUndefined();
    expect(unit.items[0].unitAmount.value).toBe('50.00');
    expect(unit.items[0].quantity).toBe('1');

    // itemTotal + shipping - discount === amount.value
    expect(50 + 7).toBeCloseTo(Number(unit.amount.value), 2);

    // Payment row persisted as pending PayPal.
    expect(mocks.paymentsRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        paymentProvider: 'paypal',
        paypalOrderId: 'PP-NEW',
        status: 'pending',
      }),
    );
  });

  it('folds store credit into the discount bucket so the breakdown reconciles (regression)', async () => {
    const { service, mocks } = createService();
    // €20 store credit applied -> total drops to €37, but itemTotal is still €50.
    mocks.ordersRepo.findOne.mockResolvedValue(
      makeOrder({ storeCreditApplied: 20, total: 37 }),
    );
    mocks.paymentsRepo.findOne.mockResolvedValue(null);
    mocks.paypalOrders.createOrder.mockResolvedValue({
      result: { id: 'PP-SC', status: 'CREATED' },
    });

    await service.createPayPalOrder('order-1', 'user-1');

    const unit = mocks.paypalOrders.createOrder.mock.calls[0][0].body.purchaseUnits[0];
    expect(unit.amount.value).toBe('37.00');
    expect(unit.amount.breakdown.discount.value).toBe('20.00');

    // The equation PayPal enforces: itemTotal + shipping - discount === value.
    const b = unit.amount.breakdown;
    const reconciled =
      Number(b.itemTotal.value) + Number(b.shipping.value) - Number(b.discount.value);
    expect(reconciled).toBeCloseTo(Number(unit.amount.value), 2);
  });

  it('uses the discount bucket for a discount code', async () => {
    const { service, mocks } = createService();
    mocks.ordersRepo.findOne.mockResolvedValue(
      makeOrder({ discount: 10, discountCode: 'SAVE10', total: 47 }),
    );
    mocks.paymentsRepo.findOne.mockResolvedValue(null);
    mocks.paypalOrders.createOrder.mockResolvedValue({
      result: { id: 'PP-DC', status: 'CREATED' },
    });

    await service.createPayPalOrder('order-1', 'user-1');

    const unit = mocks.paypalOrders.createOrder.mock.calls[0][0].body.purchaseUnits[0];
    expect(unit.amount.value).toBe('47.00');
    expect(unit.amount.breakdown.discount.value).toBe('10.00');
  });

  it('reuses an existing pending PayPal payment instead of creating a new order (idempotent)', async () => {
    const { service, mocks } = createService();
    mocks.ordersRepo.findOne.mockResolvedValue(makeOrder());
    mocks.paymentsRepo.findOne.mockResolvedValue({
      paymentProvider: 'paypal',
      status: 'pending',
      paypalOrderId: 'PP-EXISTING',
    });

    const res = await service.createPayPalOrder('order-1', 'user-1');

    expect(res).toEqual({ paypalOrderId: 'PP-EXISTING', status: 'CREATED' });
    expect(mocks.paypalOrders.createOrder).not.toHaveBeenCalled();
  });

  it('blocks a different user from creating a PayPal order for someone else’s order (IDOR)', async () => {
    const { service, mocks } = createService();
    mocks.ordersRepo.findOne.mockResolvedValue(makeOrder({ userId: 'owner' }));
    mocks.paymentsRepo.findOne.mockResolvedValue(null);

    await expect(service.createPayPalOrder('order-1', 'attacker')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(mocks.paypalOrders.createOrder).not.toHaveBeenCalled();
  });

  it('surfaces a BadRequestException when PayPal rejects order creation', async () => {
    const { service, mocks } = createService();
    mocks.ordersRepo.findOne.mockResolvedValue(makeOrder());
    mocks.paymentsRepo.findOne.mockResolvedValue(null);
    mocks.paypalOrders.createOrder.mockRejectedValue({
      body: JSON.stringify({
        name: 'UNPROCESSABLE_ENTITY',
        details: [
          {
            issue: 'PAYMENT_AMOUNT_NOT_PATTERN_MATCHING_ITEM_AMOUNT',
            description: 'Should equal item_total.',
          },
        ],
      }),
    });

    await expect(service.createPayPalOrder('order-1', 'user-1')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});

// ----- capturePayPalOrder ----------------------------------------------------

describe('PaymentsService — capturePayPalOrder', () => {
  it('marks the order paid, records discount usage and sends confirmation on COMPLETED', async () => {
    const { service, mocks } = createService();
    const order = makeOrder({ discountCode: 'SAVE10' });
    const payment = {
      id: 'pay-1',
      orderId: 'order-1',
      paypalOrderId: 'PP-1',
      status: 'pending',
      amount: 47,
      order,
    };
    mocks.paymentsRepo.findOne.mockResolvedValue(payment);
    mocks.paypalOrders.captureOrder.mockResolvedValue(completedCapture());

    const res = await service.capturePayPalOrder('PP-1', 'user-1');

    expect(res).toEqual({
      status: 'COMPLETED',
      orderId: 'order-1',
      orderNumber: 'AUM-0001',
    });
    expect(mocks.ordersService.deductStockForOrder).toHaveBeenCalledWith('order-1');
    expect(payment.status).toBe('succeeded');
    expect(order.status).toBe('paid');
    expect(mocks.discountCodesService.recordUsage).toHaveBeenCalledWith(
      'SAVE10',
      'user-1',
      'order-1',
    );
    expect(mocks.emailService.sendOrderConfirmation).toHaveBeenCalledWith(order);
    expect(mocks.paypalPayments.refundCapturedPayment).not.toHaveBeenCalled();
  });

  it('auto-refunds the capture when stock can no longer be honoured', async () => {
    const { service, mocks } = createService();
    const order = makeOrder({ storeCreditApplied: 20, total: 37 });
    const payment = {
      id: 'pay-1',
      orderId: 'order-1',
      paypalOrderId: 'PP-1',
      status: 'pending',
      amount: 37,
      order,
    };
    mocks.paymentsRepo.findOne.mockResolvedValue(payment);
    mocks.paypalOrders.captureOrder.mockResolvedValue(completedCapture('CAP-9'));
    mocks.ordersService.deductStockForOrder.mockRejectedValue(
      new Error('Insufficient stock for SKU-1'),
    );
    mocks.paypalPayments.refundCapturedPayment.mockResolvedValue({
      result: { id: 'REF-1', amount: { value: '37.00' } },
    });

    const res = await service.capturePayPalOrder('PP-1', 'user-1');

    expect(res.status).toBe('REFUNDED');
    expect(mocks.paypalPayments.refundCapturedPayment).toHaveBeenCalledWith(
      expect.objectContaining({ captureId: 'CAP-9' }),
    );
    expect(payment.status).toBe('refunded');
    expect(order.status).toBe('refunded');
    // Store credit that was reserved is returned to the customer.
    expect(mocks.storeCreditService.releaseForOrder).toHaveBeenCalledWith('order-1');
    // Never mark it paid.
    expect(mocks.emailService.sendOrderConfirmation).not.toHaveBeenCalled();
  });

  it('fails the order and restores stock / store credit on a non-COMPLETED capture', async () => {
    const { service, mocks } = createService();
    const order = makeOrder({ storeCreditApplied: 20, total: 37 });
    const payment = {
      id: 'pay-1',
      orderId: 'order-1',
      paypalOrderId: 'PP-1',
      status: 'pending',
      amount: 37,
      order,
    };
    mocks.paymentsRepo.findOne.mockResolvedValue(payment);
    mocks.paypalOrders.captureOrder.mockResolvedValue({
      result: { id: 'PP-1', status: 'DECLINED' },
    });

    const res = await service.capturePayPalOrder('PP-1', 'user-1');

    expect(res.status).toBe('DECLINED');
    expect(payment.status).toBe('failed');
    expect(order.status).toBe('payment_failed');
    expect(mocks.ordersService.restoreStockForOrder).toHaveBeenCalledWith('order-1');
    expect(mocks.storeCreditService.releaseForOrder).toHaveBeenCalledWith('order-1');
    expect(mocks.emailService.sendOrderConfirmation).not.toHaveBeenCalled();
  });

  it('does not mark paid twice when the payment is already in a terminal state (idempotent)', async () => {
    const { service, mocks } = createService();
    const order = makeOrder({ status: 'paid' });
    const payment = {
      id: 'pay-1',
      orderId: 'order-1',
      paypalOrderId: 'PP-1',
      status: 'succeeded',
      amount: 57,
      order,
    };
    mocks.paymentsRepo.findOne.mockResolvedValue(payment);
    mocks.paypalOrders.captureOrder.mockResolvedValue(completedCapture());
    // markPaymentSucceeded's guarded UPDATE affects 0 rows for a terminal payment.
    mocks.paymentsRepo.createQueryBuilder.mockReturnValue(makeQueryBuilder(0));

    const res = await service.capturePayPalOrder('PP-1', 'user-1');

    expect(res.status).toBe('COMPLETED');
    // No second confirmation email / discount recording on the replay.
    expect(mocks.emailService.sendOrderConfirmation).not.toHaveBeenCalled();
    expect(mocks.discountCodesService.recordUsage).not.toHaveBeenCalled();
  });

  it('blocks capturing a payment for another user’s order (IDOR)', async () => {
    const { service, mocks } = createService();
    const payment = {
      id: 'pay-1',
      orderId: 'order-1',
      paypalOrderId: 'PP-1',
      status: 'pending',
      amount: 57,
      order: makeOrder({ userId: 'owner' }),
    };
    mocks.paymentsRepo.findOne.mockResolvedValue(payment);

    await expect(service.capturePayPalOrder('PP-1', 'attacker')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(mocks.paypalOrders.captureOrder).not.toHaveBeenCalled();
  });

  it('throws NotFound when no payment matches the PayPal order id', async () => {
    const { service, mocks } = createService();
    mocks.paymentsRepo.findOne.mockResolvedValue(null);

    await expect(service.capturePayPalOrder('PP-UNKNOWN', 'user-1')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(mocks.paypalOrders.captureOrder).not.toHaveBeenCalled();
  });
});
