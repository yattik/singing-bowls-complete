import { Injectable, BadRequestException, NotFoundException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { DiscountCode } from './entities/discount-code.entity';
import { DiscountCodeUsage } from './entities/discount-code-usage.entity';
import { CreateDiscountCodeDto, UpdateDiscountCodeDto } from './dto/discount-code.dto';

@Injectable()
export class DiscountCodesService {
  private readonly logger = new Logger(DiscountCodesService.name);

  constructor(
    @InjectRepository(DiscountCode)
    private readonly discountCodeRepo: Repository<DiscountCode>,
    @InjectRepository(DiscountCodeUsage)
    private readonly usageRepo: Repository<DiscountCodeUsage>,
  ) {}

  // ─── Admin CRUD ───────────────────────────────────────────

  async create(dto: CreateDiscountCodeDto): Promise<DiscountCode> {
    // Enforce max 50% discount
    if (dto.percentage > 50) {
      throw new BadRequestException('Discount percentage cannot exceed 50%');
    }

    const existing = await this.discountCodeRepo.findOne({ where: { code: dto.code.toUpperCase() } });
    if (existing) {
      throw new BadRequestException('A discount code with this code already exists');
    }

    const code = this.discountCodeRepo.create({
      ...dto,
      code: dto.code.toUpperCase(),
      minimumOrderAmount: dto.minimumOrderAmount ?? 0,
      maxUsesPerCustomer: dto.maxUsesPerCustomer ?? 1,
    });

    return this.discountCodeRepo.save(code);
  }

  async findAll(): Promise<DiscountCode[]> {
    return this.discountCodeRepo.find({ order: { createdAt: 'DESC' } });
  }

  async findOne(id: string): Promise<DiscountCode> {
    const code = await this.discountCodeRepo.findOne({ where: { id } });
    if (!code) throw new NotFoundException('Discount code not found');
    return code;
  }

  async update(id: string, dto: UpdateDiscountCodeDto): Promise<DiscountCode> {
    const code = await this.findOne(id);

    // Enforce max 50% discount
    if (dto.percentage !== undefined && dto.percentage > 50) {
      throw new BadRequestException('Discount percentage cannot exceed 50%');
    }

    Object.assign(code, dto);
    return this.discountCodeRepo.save(code);
  }

  async remove(id: string): Promise<void> {
    const code = await this.findOne(id);
    await this.discountCodeRepo.remove(code);
  }

  // ─── Validation for cart ──────────────────────────────────

  async validate(codeString: string, subtotal: number, userId?: string): Promise<{
    valid: boolean;
    discountPercent: number;
    discountAmount: number;
    message?: string;
  }> {
    const code = await this.discountCodeRepo.findOne({
      where: { code: codeString.toUpperCase() },
    });

    if (!code) {
      return { valid: false, discountPercent: 0, discountAmount: 0, message: 'Invalid discount code' };
    }

    if (!code.isActive) {
      return { valid: false, discountPercent: 0, discountAmount: 0, message: 'This discount code is no longer active' };
    }

    // Check expiry
    if (code.expiresAt && new Date(code.expiresAt) < new Date()) {
      return { valid: false, discountPercent: 0, discountAmount: 0, message: 'This discount code has expired' };
    }

    // Check max total uses
    if (code.maxTotalUses && code.totalUsed >= code.maxTotalUses) {
      return { valid: false, discountPercent: 0, discountAmount: 0, message: 'This discount code has reached its maximum usage limit' };
    }

    // Check per-customer usage
    if (userId && code.maxUsesPerCustomer) {
      const userUsageCount = await this.usageRepo.count({
        where: { discountCodeId: code.id, userId },
      });
      if (userUsageCount >= code.maxUsesPerCustomer) {
        return { valid: false, discountPercent: 0, discountAmount: 0, message: 'You have already used this discount code' };
      }
    }

    // Check minimum order amount
    if (code.minimumOrderAmount && subtotal < Number(code.minimumOrderAmount)) {
      return {
        valid: false,
        discountPercent: 0,
        discountAmount: 0,
        message: `Minimum order amount of €${code.minimumOrderAmount} required`,
      };
    }

    const discountAmount = Math.round(subtotal * (Number(code.percentage) / 100) * 100) / 100;

    return {
      valid: true,
      discountPercent: Number(code.percentage),
      discountAmount,
    };
  }

  // ─── Record usage (called when order is finalized / paid) ────────
  //
  // IMPORTANT: This must only run AFTER a successful payment (capture
  // confirmed, order moved to `paid`). Recording on order creation would
  // permanently consume the customer's slot even when payment fails or is
  // cancelled — locking them out of retrying with the same code.
  //
  // Idempotent on (discountCodeId, orderId) so safe to call from multiple
  // payment-success paths (PayPal capture, Stripe webhook, Stripe verify).
  // Uses a pessimistic lock to keep `totalUsed` consistent under concurrency.

  async recordUsage(codeString: string, userId: string, orderId: string): Promise<void> {
    const code = await this.discountCodeRepo.findOne({
      where: { code: codeString.toUpperCase() },
    });
    if (!code) return;

    await this.discountCodeRepo.manager.transaction(async (em) => {
      const lockedCode = await em.getRepository(DiscountCode).findOne({
        where: { id: code.id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!lockedCode) return;

      // Idempotency check inside the lock — safe against retries / racing
      // payment-success handlers (Stripe webhook + verify-intent fallback).
      const existing = await em.getRepository(DiscountCodeUsage).findOne({
        where: { discountCodeId: lockedCode.id, orderId },
      });
      if (existing) {
        this.logger.log(
          `Discount code ${lockedCode.code} usage already recorded for order ${orderId}, skipping`,
        );
        return;
      }

      lockedCode.totalUsed += 1;
      await em.getRepository(DiscountCode).save(lockedCode);

      const usage = em.getRepository(DiscountCodeUsage).create({
        discountCodeId: lockedCode.id,
        userId,
        orderId,
      });
      await em.getRepository(DiscountCodeUsage).save(usage);
    });
  }

  /**
   * Reverse a recorded usage when an order is cancelled or fully refunded.
   * Idempotent: if no usage row exists (e.g. the order never reached the
   * paid state, or this has already been called), it's a no-op.
   */
  async releaseUsageForOrder(orderId: string): Promise<void> {
    const usage = await this.usageRepo.findOne({ where: { orderId } });
    if (!usage) return; // never recorded — nothing to release

    await this.discountCodeRepo.manager.transaction(async (em) => {
      const lockedCode = await em.getRepository(DiscountCode).findOne({
        where: { id: usage.discountCodeId },
        lock: { mode: 'pessimistic_write' },
      });

      if (lockedCode && lockedCode.totalUsed > 0) {
        lockedCode.totalUsed -= 1;
        await em.getRepository(DiscountCode).save(lockedCode);
      }

      await em.getRepository(DiscountCodeUsage).delete({ orderId });
      this.logger.log(
        `Released discount code usage for order ${orderId} (code ${lockedCode?.code ?? 'unknown'})`,
      );
    });
  }
}
