import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { Order } from './entities/order.entity';
import { OrderItem } from './entities/order-item.entity';
import { Product } from '../products/entities/product.entity';
import { CreateOrderDto, UpdateOrderStatusDto } from './dto/order.dto';
import { EmailService } from '../email/email.service';
import { DiscountCodesService } from '../discount-codes/discount-codes.service';

@Injectable()
export class OrdersService {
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
  ) {}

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
    const { items, discountCode, ...shippingInfo } = createOrderDto;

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

        // Calculate shipping
        const freeShippingThreshold = parseFloat(
          this.configService.get('FREE_SHIPPING_THRESHOLD') || '200',
        );

        let shippingCost = 0;
        if (subtotal < freeShippingThreshold) {
          if (totalWeightKg < 1) shippingCost = 7;
          else if (totalWeightKg >= 1 && totalWeightKg < 3) shippingCost = 12;
          else if (totalWeightKg >= 3 && totalWeightKg <= 5) shippingCost = 15;
          else shippingCost = 25; // more than 5kg
        }

        // Apply discount code (discount applies to product subtotal only, NOT shipping)
        let discountAmount = 0;
        if (discountCode && userId) {
          const validation = await this.discountCodesService.validate(discountCode, subtotal, userId);
          if (validation.valid) {
            discountAmount = validation.discountAmount;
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
          total,
          status: 'pending',
        });

        await transactionalOrdersRepo.save(order);

        // Record discount code usage
        if (discountCode && userId && discountAmount > 0) {
          await this.discountCodesService.recordUsage(discountCode, userId, order.id);
        }

        for (const itemData of orderItems) {
          const orderItem = transactionalOrderItemsRepo.create({
            ...itemData,
            orderId: order.id,
          });
          await transactionalOrderItemsRepo.save(orderItem);
        }

        return order.id;
      },
    );

    return this.findOne(orderId);
  }

  async findAll(userId: string) {
    const orders = await this.ordersRepository.find({
      where: { userId },
      order: { createdAt: 'DESC' },
      relations: ['items', 'items.product', 'items.product.media'],
    });

    return orders;
  }

  async findOne(id: string) {
    const order = await this.ordersRepository.findOne({
      where: { id },
      relations: ['items', 'items.product', 'payment'],
    });

    if (!order) {
      throw new NotFoundException('Order not found');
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

    // Restore stock using the idempotent method
    await this.restoreStockForOrder(id);

    return this.findOne(id);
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
