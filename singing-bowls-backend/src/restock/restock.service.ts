import { Injectable, BadRequestException, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { Repository } from 'typeorm';
import { RestockRequest } from './entities/restock-request.entity';
import { Product } from '../products/entities/product.entity';
import { EmailService } from '../email/email.service';

@Injectable()
export class RestockService {
  private readonly logger = new Logger(RestockService.name);

  constructor(
    @InjectRepository(RestockRequest)
    private readonly restockRepository: Repository<RestockRequest>,
    @InjectRepository(Product)
    private readonly productsRepository: Repository<Product>,
    private readonly emailService: EmailService,
    private readonly configService: ConfigService,
  ) {}

  /**
   * Record a "notify me when back in stock" request and, unless the same
   * (product, email) pair asked within the cooldown window, email the admin.
   *
   * The cooldown is the spam guardrail the feature needs: it's keyed on
   * `(productId, email)`, so repeatedly clicking the button for the *same*
   * bowl is throttled, but asking about a *different* bowl is always a fresh
   * row and always sends — one shopper can request restock on ten different
   * products back-to-back without being blocked.
   */
  async requestRestock(
    productId: string,
    rawEmail: string,
    userId?: string | null,
  ): Promise<{
    success: boolean;
    alreadyInStock?: boolean;
    alreadyRequested?: boolean;
  }> {
    const email = rawEmail.trim().toLowerCase();

    const product = await this.productsRepository.findOne({
      where: { id: productId },
      relations: ['translations'],
    });
    if (!product) {
      throw new NotFoundException('Product not found');
    }

    if (product.stockQuantity > 0) {
      // Nothing to notify about — the bowl is already available.
      return { success: true, alreadyInStock: true };
    }

    const cooldownHours = +this.configService.get('RESTOCK_REQUEST_COOLDOWN_HOURS') || 24;
    const existing = await this.restockRepository.findOne({ where: { productId, email } });

    if (existing) {
      const hoursSinceLast =
        (Date.now() - existing.updatedAt.getTime()) / (1000 * 60 * 60);

      if (hoursSinceLast < cooldownHours) {
        // Same shopper, same bowl, within the cooldown — count the click but
        // suppress the email so the admin inbox isn't spammed by repeat taps.
        existing.requestCount += 1;
        existing.lastNotificationSent = false;
        await this.restockRepository.save(existing);
        return { success: true, alreadyRequested: true };
      }

      existing.requestCount += 1;
      existing.userId = userId || existing.userId;
      existing.lastNotificationSent = true;
      await this.restockRepository.save(existing);
    } else {
      const request = this.restockRepository.create({
        productId,
        email,
        userId: userId || null,
        requestCount: 1,
        lastNotificationSent: true,
      });
      await this.restockRepository.save(request);
    }

    const title = product.translations?.find((t) => t.language === 'en')?.title
      || product.translations?.[0]?.title
      || product.sku;

    try {
      await this.emailService.sendRestockRequestEmail(title, product.sku, email);
    } catch (error) {
      // Best-effort, same as every other transactional email in this app —
      // the request is already recorded, so a failed send doesn't lose data.
      this.logger.warn(`Failed to send restock request email: ${error.message}`);
    }

    return { success: true };
  }
}
