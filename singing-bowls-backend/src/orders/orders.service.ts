import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { Order } from './entities/order.entity';
import { OrderItem } from './entities/order-item.entity';
import { Product } from '../products/entities/product.entity';
import { CreateOrderDto, UpdateOrderStatusDto } from './dto/order.dto';
import { EmailService } from '../email/email.service';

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
    const { items, ...shippingInfo } = createOrderDto;

    const orderId = await this.ordersRepository.manager.transaction(
      async (transactionalEntityManager) => {
        const transactionalProductsRepo = transactionalEntityManager.getRepository(Product);
        const transactionalOrdersRepo = transactionalEntityManager.getRepository(Order);
        const transactionalOrderItemsRepo = transactionalEntityManager.getRepository(OrderItem);

        // Validate products and calculate totals
        let subtotal = 0;
        let totalWeightKg = 0;
        const orderItems = [];

        for (const item of items) {
          const product = await transactionalProductsRepo.findOne({
            where: { id: item.productId },
            relations: ['translations'],
          });

          if (!product) {
            throw new NotFoundException(`Product ${item.productId} not found`);
          }

          if (product.stockQuantity < item.quantity) {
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
          });

          // Decrease stock in the same transaction as order creation.
          product.stockQuantity -= item.quantity;
          await transactionalProductsRepo.save(product);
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

        const total = subtotal + shippingCost;

        // Generate order number that fits DB constraint.
        const orderNumber = this.generateOrderNumber();

        const order = transactionalOrdersRepo.create({
          orderNumber,
          userId,
          ...shippingInfo,
          subtotal,
          shippingCost,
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

        // Lock the order row to prevent concurrent modifications
        const order = await transactionalOrdersRepo.findOne({
          where: { id: orderId },
          relations: ['items'],
          lock: { mode: 'pessimistic_write' },
        });

        if (!order) {
          throw new NotFoundException('Order not found');
        }

        // Check if stock was already restored (idempotency check)
        if (order.stockRestored) {
          console.log(`Stock already restored for order ${order.orderNumber}, skipping`);
          return false;
        }

        // Restore stock for each item
        for (const item of order.items) {
          await transactionalProductsRepo.increment(
            { id: item.productId },
            'stockQuantity',
            item.quantity,
          );
        }

        // Mark stock as restored
        order.stockRestored = true;
        await transactionalOrdersRepo.save(order);

        console.log(`Stock restored for order ${order.orderNumber}`);
        return true;
      },
    );
  }
}
