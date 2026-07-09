import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { ConfigService } from '@nestjs/config';
import { OrdersService } from './orders.service';

/**
 * Periodically cancels stale `pending` orders left behind by abandoned
 * checkouts (e.g. a customer who cancels PayPal and then closes the tab, so the
 * client never reports the cancellation). The frontend already cancels on an
 * explicit PayPal cancel/error/close; this is the backend safety net for the
 * cases it can't catch.
 *
 * Window is configurable via `PENDING_ORDER_EXPIRY_MINUTES` (default 120,
 * `<= 0` disables the sweep). Keep it comfortably longer than any legitimate
 * checkout so a slow-but-genuine payment is never cancelled out from under the
 * customer.
 */
@Injectable()
export class OrdersCleanupService {
  private readonly logger = new Logger(OrdersCleanupService.name);
  private readonly DEFAULT_EXPIRY_MINUTES = 120;

  /** Guards against overlapping runs if a sweep outlives the cron interval. */
  private running = false;

  constructor(
    private readonly ordersService: OrdersService,
    private readonly configService: ConfigService,
  ) {}

  @Cron('*/15 * * * *', { name: 'expire-stale-pending-orders' })
  async handleStalePendingOrders(): Promise<void> {
    if (this.running) {
      return;
    }

    const minutes = this.getExpiryMinutes();
    if (minutes <= 0) {
      // Explicitly disabled via config.
      return;
    }

    this.running = true;
    try {
      await this.ordersService.expireStalePendingOrders(minutes);
    } catch (error) {
      this.logger.error(
        `Stale pending-order sweep failed: ` +
          (error instanceof Error ? error.message : error),
      );
    } finally {
      this.running = false;
    }
  }

  private getExpiryMinutes(): number {
    const raw = this.configService.get<string>('PENDING_ORDER_EXPIRY_MINUTES');
    if (raw === undefined || raw === null || raw === '') {
      return this.DEFAULT_EXPIRY_MINUTES;
    }
    const parsed = parseInt(raw, 10);
    return Number.isFinite(parsed) ? parsed : this.DEFAULT_EXPIRY_MINUTES;
  }
}
