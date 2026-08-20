import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThan, Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { Order } from './entities/order.entity';
import { OrderItem } from './entities/order-item.entity';
import { Product } from '../products/entities/product.entity';
import { CreateOrderDto, UpdateOrderStatusDto } from './dto/order.dto';
import { EmailService } from '../email/email.service';
import { DiscountCodesService } from '../discount-codes/discount-codes.service';
import { StoreCreditService } from '../store-credit/store-credit.service';
import { resolveMediaUrl } from '../common/media-url.util';
import {
  calculateShipping,
  SHIPPING_MAX_WEIGHT_KG,
  SHIPPING_QUOTE_EMAIL,
} from './shipping.util';

// In-store pickup location (by appointment / RDV only). For pickup orders we
// snapshot this onto the order's shipping-address fields (which are NOT NULL)
// while keeping the customer's own name/email/phone for contact. Pickup never
// incurs a postage charge — shippingCost is forced to 0.
const STORE_PICKUP_ADDRESS = {
  addressLine1: '800 Avenue de la Libération',
  addressLine2: null as string | null,
  city: 'Cucq',
  state: null as string | null,
  postalCode: '62780',
  country: 'FR',
};

@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name);
  private readonly mediaBaseUrl: string | undefined;

  constructor(
    @InjectRepository(Order)
    private ordersRepository: Repository<Order>,
    @InjectRepository(OrderItem)
    private orderItemsRepository: Repository<OrderItem>,
    @InjectRepository(Product)
    private productsRepository: Repository<Product>,
    private configService: ConfigService,
    private emailService: EmailService,
    private discountCodesService: DiscountCodesService,
    private storeCreditService: StoreCreditService,
  ) {
    this.mediaBaseUrl = this.configService.get<string>('MEDIA_BASE_URL');
  }

  /**
   * Resolve product-media URLs on an order for display (item image snapshot +
   * any loaded product.media). Mutates the in-memory entity only — not persisted.
   */
  private resolveOrderMedia<T extends { items?: any[] }>(order: T): T {
    order?.items?.forEach((item) => {
      if (item.productImageUrl) {
        item.productImageUrl = resolveMediaUrl(item.productImageUrl, this.mediaBaseUrl);
      }
      item.product?.media?.forEach((m: any) => {
        m.url = resolveMediaUrl(m.url, this.mediaBaseUrl);
      });
    });
    return order;
  }

  private generateOrderNumber(): string {
    // Keep within DB length constraint (20 chars max): AUM-YYYYMMDD-XXXXXX (19 chars)
    const now = new Date();
    const year = now.getUTCFullYear().toString();
    const month = String(now.getUTCMonth() + 1).padStart(2, '0');
    const day = String(now.getUTCDate()).padStart(2, '0');
    const random = Math.random().toString(36).substring(2, 8).toUpperCase();
    return `AUM-${year}${month}${day}-${random}`;
  }

  async create(createOrderDto: CreateOrderDto, userId?: string) {
    const { items, discountCode, storeCreditAmount, ...shippingInfo } = createOrderDto;

    // Normalize the fulfilment method so we never persist an unexpected value.
    const isPickup = shippingInfo.deliveryMethod === 'pickup';
    shippingInfo.deliveryMethod = isPickup ? 'pickup' : 'delivery';

    // For in-store pickup the customer supplies no delivery address — snapshot
    // the store address onto the (NOT NULL) shipping fields and keep their
    // name/email/phone for the appointment. This is authoritative: whatever the
    // client sent for the address is ignored for pickup.
    if (isPickup) {
      Object.assign(shippingInfo, {
        shippingAddressLine1: STORE_PICKUP_ADDRESS.addressLine1,
        shippingAddressLine2: STORE_PICKUP_ADDRESS.addressLine2,
        shippingCity: STORE_PICKUP_ADDRESS.city,
        shippingState: STORE_PICKUP_ADDRESS.state,
        shippingPostalCode: STORE_PICKUP_ADDRESS.postalCode,
        shippingCountry: STORE_PICKUP_ADDRESS.country,
      });
    }

    const orderId = await this.ordersRepository.manager.transaction(
      async (transactionalEntityManager) => {
        const transactionalProductsRepo = transactionalEntityManager.getRepository(Product);
        const transactionalOrdersRepo = transactionalEntityManager.getRepository(Order);
        const transactionalOrderItemsRepo = transactionalEntityManager.getRepository(OrderItem);

        // Validate products and calculate totals
        let subtotal = 0;
        let totalWeightKg = 0;
        const orderItems = [];
        const requestedQuantities = new Map<string, number>();

        for (const item of items) {
          const requestedQuantity = (requestedQuantities.get(item.productId) || 0) + item.quantity;
          requestedQuantities.set(item.productId, requestedQuantity);

          const product = await transactionalProductsRepo.findOne({
            where: { id: item.productId },
            relations: ['translations', 'media'],
          });

          if (!product) {
            throw new NotFoundException(`Product ${item.productId} not found`);
          }

          if (product.stockQuantity < requestedQuantity) {
            throw new BadRequestException(`Insufficient stock for ${product.sku}`);
          }

          const itemSubtotal = parseFloat(product.price.toString()) * item.quantity;
          const itemWeight = parseFloat(product.weightKg?.toString() || '0.5') * item.quantity;

          subtotal += itemSubtotal;
          totalWeightKg += itemWeight;

          orderItems.push({
            productId: product.id,
            productSku: product.sku,
            productTitle: product.translations[0]?.title || product.sku,
            quantity: item.quantity,
            unitPrice: product.price,
            subtotal: itemSubtotal,
            productImageUrl:
              product.media?.find(m => m.mediaType === 'image' && m.isPrimary)?.url ||
              product.media?.find(m => m.mediaType === 'image')?.url ||
              null,
          });
        }

        // Calculate shipping — weight tiers × destination zone (see shipping.util.ts).
        // Free shipping (≥ threshold) is mainland-France only; each international zone
        // (EU+CH / UK+non-EU Europe / Rest of World) pays its own weight-tiered rate;
        // in-store pickup is always free; a cart over 30 kg needs a custom quote.
        const freeShippingThreshold = parseFloat(
          this.configService.get('FREE_SHIPPING_THRESHOLD') || '200',
        );

        const shippingResult = calculateShipping({
          subtotal,
          totalWeightKg,
          countryCode: shippingInfo.shippingCountry,
          isPickup,
          freeShippingThreshold,
        });

        // Carts over the carrier limit can't be checked out via the standard matrix —
        // the customer must request a custom quote (mirrors the frontend guard).
        if (shippingResult.requiresQuote) {
          throw new BadRequestException(
            `For orders exceeding ${SHIPPING_MAX_WEIGHT_KG} kg, please contact us at ${SHIPPING_QUOTE_EMAIL} for a custom shipping quote.`,
          );
        }

        const shippingCost = shippingResult.cost;

        // Apply discount code (discount applies to product subtotal only, NOT shipping)
        // We don't call recordUsage here — that's deferred until payment success
        // (see PaymentsService) so failed/cancelled orders don't consume a slot.
        let discountAmount = 0;
        if (discountCode && userId) {
          // Discount codes and store credit are mutually exclusive.
          if (storeCreditAmount && storeCreditAmount > 0) {
            throw new BadRequestException(
              'Discount codes cannot be used together with store credit',
            );
          }

          const validation = await this.discountCodesService.validate(discountCode, subtotal, userId);
          if (validation.valid) {
            discountAmount = validation.discountAmount;
          } else {
            // Surface a clear error instead of silently dropping the discount.
            // The frontend should re-validate before placing the order, but if a
            // race slips through (e.g. the code expired between cart and submit),
            // tell the user honestly rather than charging them full price.
            throw new BadRequestException(
              validation.message || 'Discount code is no longer valid',
            );
          }
        }

        const total = subtotal - discountAmount + shippingCost;

        // Generate order number that fits DB constraint.
        const orderNumber = this.generateOrderNumber();

        const order = transactionalOrdersRepo.create({
          orderNumber,
          userId,
          ...shippingInfo,
          subtotal,
          shippingCost,
          discount: discountAmount,
          discountCode: discountAmount > 0 ? discountCode?.toUpperCase() : null,
          storeCreditApplied: 0,
          total,
          status: 'pending',
        });

        await transactionalOrdersRepo.save(order);

        for (const itemData of orderItems) {
          const orderItem = transactionalOrderItemsRepo.create({
            ...itemData,
            orderId: order.id,
          });
          await transactionalOrderItemsRepo.save(orderItem);
        }

        // Apply store credit AFTER the order exists (reserveForOrder keys on the
        // order id and runs in this same transaction, so the debit + order are
        // committed atomically). Only authenticated users have a balance.
        // Credit is reserved (debited) now to prevent double-spend across
        // concurrent checkouts; it's returned if the order fails/cancels/refunds.
        if (userId && storeCreditAmount && storeCreditAmount > 0) {
          const { appliedAmount, remainingTotal } =
            await this.storeCreditService.reserveForOrder(
              transactionalEntityManager,
              userId,
              storeCreditAmount,
              total,
              order.id,
            );

          if (appliedAmount > 0) {
            order.storeCreditApplied = appliedAmount;
            order.total = remainingTotal;
            await transactionalOrdersRepo.save(order);
          }
        }

        return order.id;
      },
    );

    return this.findOne(orderId);
  }

  /**
   * Settle an order whose total is fully covered by store credit (€0 to pay),
   * so there's no Stripe/PayPal charge to make. Deducts stock and marks the
   * order paid, mirroring the payment-success path. If stock can't be
   * deducted, the order is failed and the reserved store credit is returned.
   *
   * Only valid for the order's owner, a pending order, and a zero total that
   * actually used store credit (so this can't be abused to free-checkout a
   * normal order).
   */
  async completeFreeOrder(orderId: string, userId: string) {
    const order = await this.findOne(orderId);

    if (order.userId !== userId) {
      throw new BadRequestException('Unauthorized');
    }
    if (order.status !== 'pending') {
      // Idempotent: if it's already paid, just return it.
      if (order.status === 'paid') return order;
      throw new BadRequestException('Order cannot be completed in its current status');
    }
    if (Number(order.total) > 0 || Number(order.storeCreditApplied) <= 0) {
      throw new BadRequestException(
        'This order has an outstanding balance and must be paid',
      );
    }

    // Deduct stock first. If it fails (item sold out between create and
    // settle), fail the order and return the reserved credit.
    try {
      await this.deductStockForOrder(orderId);
    } catch (error) {
      order.status = 'payment_failed';
      await this.ordersRepository.save(order);
      await this.storeCreditService
        .releaseForOrder(orderId)
        .catch((err) =>
          console.error(
            `Failed to release store credit for free order ${orderId}:`,
            err instanceof Error ? err.message : err,
          ),
        );
      await this.restoreStockForOrder(orderId).catch(() => undefined);
      throw new BadRequestException(
        error instanceof Error ? error.message : 'Item is no longer available',
      );
    }

    order.status = 'paid';
    await this.ordersRepository.save(order);

    // Record discount-code usage now that the order is confirmed paid, matching
    // the PaymentsService success path (idempotent on order id).
    if (order.discountCode) {
      try {
        await this.discountCodesService.recordUsage(
          order.discountCode,
          order.userId,
          order.id,
        );
      } catch (error) {
        console.error(
          `Failed to record discount code usage for free order ${order.id}:`,
          error instanceof Error ? error.message : error,
        );
      }
    }

    // Confirmation email (non-blocking)
    try {
      await this.emailService.sendOrderConfirmation(order);
    } catch (error) {
      console.error(
        'Failed to send order confirmation email:',
        error instanceof Error ? error.message : error,
      );
    }

    return this.findOne(orderId);
  }

  async findAll(userId: string) {    const orders = await this.ordersRepository.find({
      where: { userId },
      order: { createdAt: 'DESC' },
      relations: ['items', 'items.product', 'items.product.media'],
    });

    return orders.map((order) => this.resolveOrderMedia(order));
  }

  async findOne(id: string) {
    const order = await this.ordersRepository.findOne({
      where: { id },
      relations: ['items', 'items.product', 'payment'],
    });

    if (!order) {
      throw new NotFoundException('Order not found');
    }

    return this.resolveOrderMedia(order);
  }

  /**
   * Fetch an order, enforcing access control.
   *
   * - Admins may view any order.
   * - An order owned by a registered user (userId set) is only visible to that
   *   user. This closes the IDOR where anyone could read another customer's PII
   *   (name, address, email, phone, line items) by guessing/leaking the order id.
   * - Guest orders (userId null) have no owner to match against, so the order id
   *   itself acts as the access secret — consistent with the guest-checkout flow.
   */
  async findOneForRequester(
    id: string,
    requesterId?: string,
    isAdmin = false,
  ) {
    const order = await this.findOne(id);

    if (isAdmin) {
      return order;
    }

    if (order.userId && order.userId !== requesterId) {
      throw new ForbiddenException('You do not have access to this order');
    }

    return order;
  }

  async updateStatus(id: string, updateDto: UpdateOrderStatusDto) {
    const order = await this.findOne(id);

    order.status = updateDto.status;
    if (updateDto.trackingNumber) {
      order.trackingNumber = updateDto.trackingNumber;
    }
    if (updateDto.carrier) {
      order.carrier = updateDto.carrier;
    }
    if (updateDto.adminNotes) {
      order.adminNotes = updateDto.adminNotes;
    }

    if (updateDto.status === 'shipped' && updateDto.trackingNumber) {
      order.shippedAt = new Date();
      // Send shipping notification (non-blocking)
      try {
        await this.emailService.sendShippingNotification(order);
      } catch (error) {
        console.error('Failed to send shipping notification:', error.message);
        // Continue with order update even if email fails
      }
    }

    if (updateDto.status === 'delivered') {
      order.deliveredAt = new Date();
    }

    await this.ordersRepository.save(order);

    return order;
  }

  async cancelOrder(id: string, userId: string) {
    const order = await this.findOne(id);

    if (order.userId !== userId) {
      throw new BadRequestException('Unauthorized');
    }

    if (!['pending', 'paid'].includes(order.status)) {
      throw new BadRequestException('Cannot cancel order in current status');
    }

    order.status = 'cancelled';
    await this.ordersRepository.save(order);

    await this.releaseOrderReservations(order);

    return this.findOne(id);
  }

  /**
   * Return everything a cancelled/failed order was holding: recorded
   * discount-code usage, reserved store credit, and deducted stock. Every step
   * is idempotent (no-ops if nothing was reserved / already released), so this
   * is safe to call from the user cancel, the payment-failure path, and the
   * stale-order sweep alike.
   */
  private async releaseOrderReservations(order: Order): Promise<void> {
    // Release any recorded discount-code usage so the customer can retry.
    // Idempotent: if the code was never recorded (order never paid), no-op.
    if (order.discountCode) {
      try {
        await this.discountCodesService.releaseUsageForOrder(order.id);
      } catch (error) {
        console.error(
          `Failed to release discount code usage for order ${order.id}:`,
          error instanceof Error ? error.message : error,
        );
      }
    }

    // Return any store credit reserved for this order to the customer's
    // balance. Idempotent: no-op if nothing was reserved / already released.
    if (Number(order.storeCreditApplied) > 0) {
      try {
        await this.storeCreditService.releaseForOrder(order.id);
      } catch (error) {
        console.error(
          `Failed to release store credit for order ${order.id}:`,
          error instanceof Error ? error.message : error,
        );
      }
    }

    // Restore stock using the idempotent method.
    await this.restoreStockForOrder(order.id);
  }

  /**
   * Safety net for abandoned checkouts. An order is created as `pending` before
   * payment, so a customer who closes the tab mid-payment (e.g. after cancelling
   * PayPal) leaves it stuck at `pending` — cluttering the admin dashboard and
   * holding reserved store credit / stock. This sweeps orders that have been
   * `pending` longer than `olderThanMinutes` and cancels them, releasing their
   * reservations via the same idempotent path as a normal cancel.
   *
   * Safety:
   * - Skips any order whose payment actually succeeded (defends against a
   *   delayed Stripe webhook that hasn't flipped the order to `paid` yet).
   * - Uses an atomic guarded UPDATE (`WHERE status = 'pending'`) so it can never
   *   race a concurrent payment success to `paid`.
   * - `olderThanMinutes <= 0` disables the sweep entirely.
   *
   * @returns the number of orders cancelled.
   */
  async expireStalePendingOrders(olderThanMinutes: number): Promise<number> {
    if (!Number.isFinite(olderThanMinutes) || olderThanMinutes <= 0) {
      return 0;
    }

    const cutoff = new Date(Date.now() - olderThanMinutes * 60 * 1000);

    const staleOrders = await this.ordersRepository.find({
      where: { status: 'pending', createdAt: LessThan(cutoff) },
      relations: ['payment'],
    });

    let cancelledCount = 0;

    for (const order of staleOrders) {
      // Never cancel an order whose payment went through. The order status
      // should already reflect this, but a payment row in a settled state is
      // the authoritative guard against a webhook/verify race.
      if (
        order.payment &&
        ['succeeded', 'refunded', 'partially_refunded'].includes(
          order.payment.status,
        )
      ) {
        continue;
      }

      // Atomic transition: only flip if still `pending`. If a concurrent payment
      // moved it to `paid`, `affected` is 0 and we leave it (and its stock)
      // untouched.
      const result = await this.ordersRepository
        .createQueryBuilder()
        .update(Order)
        .set({
          status: 'cancelled',
          adminNotes:
            'Auto-cancelled: payment was not completed within the allowed window.',
        })
        .where('id = :id', { id: order.id })
        .andWhere('status = :pending', { pending: 'pending' })
        .execute();

      if (!result.affected) {
        continue;
      }

      order.status = 'cancelled';
      try {
        await this.releaseOrderReservations(order);
      } catch (error) {
        this.logger.error(
          `Failed to release reservations for auto-cancelled order ${order.id}: ` +
            (error instanceof Error ? error.message : error),
        );
      }
      cancelledCount++;
    }

    if (cancelledCount > 0) {
      this.logger.log(
        `Auto-cancelled ${cancelledCount} stale pending order(s) older than ${olderThanMinutes} min.`,
      );
    }

    return cancelledCount;
  }

  async deductStockForOrder(orderId: string): Promise<boolean> {
    return await this.ordersRepository.manager.transaction(
      async (transactionalEntityManager) => {
        const transactionalOrdersRepo = transactionalEntityManager.getRepository(Order);
        const transactionalProductsRepo = transactionalEntityManager.getRepository(Product);
        const transactionalItemsRepo = transactionalEntityManager.getRepository(OrderItem);

        // Lock the order row WITHOUT relations to avoid FOR UPDATE + LEFT JOIN issues
        const order = await transactionalOrdersRepo.findOne({
          where: { id: orderId },
          lock: { mode: 'pessimistic_write' },
        });

        if (!order) {
          throw new NotFoundException('Order not found');
        }

        if (order.stockDeducted) {
          console.log(`Stock already deducted for order ${order.orderNumber}, skipping`);
          return false;
        }

        // Load items separately within the same transaction
        const items = await transactionalItemsRepo.find({
          where: { orderId: order.id },
        });

        if (!items || items.length === 0) {
          throw new BadRequestException(`Order ${order.orderNumber} has no items`);
        }

        for (const item of items) {
          const qty = Number(item.quantity);
          if (!Number.isInteger(qty) || qty < 1) {
            throw new BadRequestException(`Invalid quantity for ${item.productSku}`);
          }

          // Check current stock level for logging
          const product = await transactionalProductsRepo.findOne({
            where: { id: item.productId },
          });
          console.log(
            `[deductStock] order=${order.orderNumber}, product=${item.productSku}, ` +
            `currentStock=${product?.stockQuantity ?? 'NOT_FOUND'}, requested=${qty}`,
          );

          if (!product) {
            throw new BadRequestException(
              `Product ${item.productSku} not found when deducting stock`,
            );
          }

          const result = await transactionalProductsRepo
            .createQueryBuilder()
            .update(Product)
            .set({ stockQuantity: () => `"stockQuantity" - ${qty}` })
            .where('id = :productId', { productId: item.productId })
            .andWhere('"stockQuantity" >= :minQty', { minQty: qty })
            .execute();

          if (!result.affected || result.affected < 1) {
            throw new BadRequestException(
              `Insufficient stock for ${item.productSku}: requested ${qty}, available ${product.stockQuantity}`,
            );
          }
        }

        order.stockDeducted = true;
        order.stockRestored = false;
        await transactionalOrdersRepo.save(order);

        console.log(`Stock deducted successfully for order ${order.orderNumber}`);
        return true;
      },
    );
  }

  /**
   * Idempotent stock restoration method.
   * This method can be safely called multiple times - it will only restore stock once.
   * Uses database transaction with row-level locking to prevent race conditions.
   * 
   * @param orderId - The order ID to restore stock for
   * @returns true if stock was restored, false if already restored
   */
  async restoreStockForOrder(orderId: string): Promise<boolean> {
    return await this.ordersRepository.manager.transaction(
      async (transactionalEntityManager) => {
        const transactionalOrdersRepo = transactionalEntityManager.getRepository(Order);
        const transactionalProductsRepo = transactionalEntityManager.getRepository(Product);
        const transactionalItemsRepo = transactionalEntityManager.getRepository(OrderItem);

        // Lock the order row WITHOUT relations to avoid FOR UPDATE + LEFT JOIN issues
        const order = await transactionalOrdersRepo.findOne({
          where: { id: orderId },
          lock: { mode: 'pessimistic_write' },
        });

        if (!order) {
          throw new NotFoundException('Order not found');
        }

        if (!order.stockDeducted) {
          if (!order.stockRestored) {
            order.stockRestored = true;
            await transactionalOrdersRepo.save(order);
          }
          console.log(`No stock was deducted for order ${order.orderNumber}, skipping restore`);
          return false;
        }

        // Check if stock was already restored (idempotency check)
        if (order.stockRestored) {
          console.log(`Stock already restored for order ${order.orderNumber}, skipping`);
          return false;
        }

        // Load items separately within the same transaction
        const items = await transactionalItemsRepo.find({
          where: { orderId: order.id },
        });

        // Restore stock for each item
        for (const item of items) {
          await transactionalProductsRepo.increment(
            { id: item.productId },
            'stockQuantity',
            item.quantity,
          );
        }

        // Mark stock as restored
        order.stockRestored = true;
        order.stockDeducted = false;
        await transactionalOrdersRepo.save(order);

        console.log(`Stock restored for order ${order.orderNumber}`);
        return true;
      },
    );
  }
}
