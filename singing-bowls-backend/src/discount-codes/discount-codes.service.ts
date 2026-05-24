import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { DiscountCode } from './entities/discount-code.entity';
import { DiscountCodeUsage } from './entities/discount-code-usage.entity';
import { CreateDiscountCodeDto, UpdateDiscountCodeDto } from './dto/discount-code.dto';

@Injectable()
export class DiscountCodesService {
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

  // ─── Record usage (called when order is finalized) ────────

  async recordUsage(codeString: string, userId: string, orderId: string): Promise<void> {
    const code = await this.discountCodeRepo.findOne({
      where: { code: codeString.toUpperCase() },
    });
    if (!code) return;

    code.totalUsed += 1;
    await this.discountCodeRepo.save(code);

    const usage = this.usageRepo.create({
      discountCodeId: code.id,
      userId,
      orderId,
    });
    await this.usageRepo.save(usage);
  }
}
