import {
  Injectable,
  Logger,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { User } from '../users/entities/user.entity';
import {
  StoreCreditTransaction,
  StoreCreditReason,
} from './entities/store-credit-transaction.entity';

/**
 * Rounds a monetary value to 2 decimal places, guarding against floating-point
 * drift (e.g. 0.1 + 0.2). Always returns a number with at most 2 decimals.
 */
function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

// Stripe (and most card processors) reject amounts below €0.50. If applying
// store credit would leave a payable remainder in the "dust" range (0, 0.50)
// we hold back just enough credit to keep the remainder chargeable.
const MIN_CHARGEABLE_AMOUNT = 0.5;

export interface ReserveResult {
  appliedAmount: number; // how much credit was actually consumed (>= 0)
  remainingTotal: number; // order total the customer still has to pay
}

@Injectable()
export class StoreCreditService {
  private readonly logger = new Logger(StoreCreditService.name);

  constructor(
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
    @InjectRepository(StoreCreditTransaction)
    private readonly txRepository: Repository<StoreCreditTransaction>,
  ) {}

  // ─── Reads ────────────────────────────────────────────────

  async getBalance(userId: string): Promise<number> {
    const user = await this.usersRepository.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');
    return round2(Number(user.storeCreditBalance ?? 0));
  }

  async getHistory(userId: string): Promise<StoreCreditTransaction[]> {
    return this.txRepository.find({
      where: { userId },
      order: { createdAt: 'DESC' },
    });
  }

  async getBalanceAndHistory(userId: string) {
    const [balance, transactions] = await Promise.all([
      this.getBalance(userId),
      this.getHistory(userId),
    ]);
    return { balance, currency: 'EUR', transactions };
  }

  // ─── Issuing credit (e.g. after a returned item) ──────────

  /**
   * Credit a customer's account. Used by the admin "issue store credit" flow
   * when a returned item is refunded as store credit, and for goodwill grants.
   * Atomic: locks the user row so concurrent issue/reserve calls stay consistent.
   */
  async issueCredit(params: {
    userId: string;
    amount: number;
    reason?: StoreCreditReason;
    orderId?: string | null;
    note?: string | null;
    createdByAdminId?: string | null;
  }): Promise<{ balance: number; transaction: StoreCreditTransaction }> {
    const amount = round2(params.amount);
    if (!(amount > 0)) {
      throw new BadRequestException('Credit amount must be greater than zero');
    }

    return this.usersRepository.manager.transaction(async (em) => {
      const user = await em.getRepository(User).findOne({
        where: { id: params.userId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!user) throw new NotFoundException('User not found');

      const newBalance = round2(Number(user.storeCreditBalance ?? 0) + amount);
      user.storeCreditBalance = newBalance;
      await em.getRepository(User).save(user);

      const tx = em.getRepository(StoreCreditTransaction).create({
        userId: user.id,
        type: 'credit',
        amount,
        reason: params.reason ?? 'admin_adjustment',
        balanceAfter: newBalance,
        currency: 'EUR',
        orderId: params.orderId ?? null,
        createdByAdminId: params.createdByAdminId ?? null,
        note: params.note ?? null,
      });
      const saved = await em.getRepository(StoreCreditTransaction).save(tx);

      this.logger.log(
        `Issued €${amount} store credit to user ${user.id} ` +
          `(reason=${saved.reason}, balance=${newBalance})`,
      );

      return { balance: newBalance, transaction: saved };
    });
  }

  // ─── Reserving credit against an order (checkout) ─────────

  /**
   * Reserve (debit) store credit for an order at creation time.
   *
   * We debit at creation rather than at payment success because credit is
   * money: debiting up front prevents a customer from spending the same
   * balance across two concurrent checkouts. If the order later fails, is
   * cancelled, or is refunded, the credit is returned via `releaseForOrder`.
   *
   * Runs inside the caller's order-creation transaction (shared EntityManager)
   * so the debit and the order are committed atomically. Locks the user row.
   *
   * - Clamps the applied amount to the available balance AND to `payableTotal`
   *   (never credit more than the order is worth).
   * - Keeps the remaining payable amount out of the un-chargeable (0, 0.50)
   *   range so the card/PayPal charge that follows is always valid. A fully
   *   covered order (remainder 0) is allowed and settled without a provider.
   * - Idempotent on (orderId): a second call returns the already-reserved row.
   */
  async reserveForOrder(
    em: EntityManager,
    userId: string,
    requestedAmount: number,
    payableTotal: number,
    orderId: string,
  ): Promise<ReserveResult> {
    const total = round2(payableTotal);

    // Idempotency: if we already reserved for this order, don't double-debit.
    const existing = await em.getRepository(StoreCreditTransaction).findOne({
      where: { orderId, type: 'debit', reason: 'order_payment' },
    });
    if (existing) {
      const applied = round2(Number(existing.amount));
      return { appliedAmount: applied, remainingTotal: round2(total - applied) };
    }

    const user = await em.getRepository(User).findOne({
      where: { id: userId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!user) throw new NotFoundException('User not found');

    const balance = round2(Number(user.storeCreditBalance ?? 0));
    const requested = round2(Math.max(0, requestedAmount));

    // Can't apply more than they have, nor more than the order is worth.
    let applied = round2(Math.min(requested, balance, total));

    if (applied <= 0) {
      return { appliedAmount: 0, remainingTotal: total };
    }

    let remaining = round2(total - applied);

    // Avoid leaving an un-chargeable remainder in (0, 0.50). Either cover the
    // whole order, or hold back enough credit to keep the remainder chargeable.
    if (remaining > 0 && remaining < MIN_CHARGEABLE_AMOUNT) {
      if (balance >= total) {
        // Customer can cover everything — apply the full total, charge nothing.
        applied = total;
      } else {
        // Hold back so the remainder reaches the minimum chargeable amount.
        applied = round2(total - MIN_CHARGEABLE_AMOUNT);
      }
      applied = round2(Math.max(0, Math.min(applied, balance, total)));
      remaining = round2(total - applied);
    }

    if (applied <= 0) {
      return { appliedAmount: 0, remainingTotal: total };
    }

    const newBalance = round2(balance - applied);
    user.storeCreditBalance = newBalance;
    await em.getRepository(User).save(user);

    const tx = em.getRepository(StoreCreditTransaction).create({
      userId: user.id,
      type: 'debit',
      amount: applied,
      reason: 'order_payment',
      balanceAfter: newBalance,
      currency: 'EUR',
      orderId,
      note: null,
    });
    await em.getRepository(StoreCreditTransaction).save(tx);

    this.logger.log(
      `Reserved €${applied} store credit for order ${orderId} ` +
        `(user ${user.id}, balance ${balance} -> ${newBalance})`,
    );

    return { appliedAmount: applied, remainingTotal: remaining };
  }

  /**
   * Return reserved credit to the customer when an order is cancelled, fails,
   * or is fully refunded. Idempotent: if nothing was reserved for the order, or
   * it was already released, this is a no-op. Safe to call from multiple
   * payment-failure / cancellation paths.
   */
  async releaseForOrder(orderId: string): Promise<void> {
    await this.usersRepository.manager.transaction(async (em) => {
      const debit = await em.getRepository(StoreCreditTransaction).findOne({
        where: { orderId, type: 'debit', reason: 'order_payment' },
      });
      if (!debit) return; // nothing was reserved for this order

      // Already released? (idempotency)
      const released = await em.getRepository(StoreCreditTransaction).findOne({
        where: { orderId, type: 'credit', reason: 'order_release' },
      });
      if (released) {
        this.logger.log(
          `Store credit for order ${orderId} already released, skipping`,
        );
        return;
      }

      const amount = round2(Number(debit.amount));
      if (amount <= 0) return;

      const user = await em.getRepository(User).findOne({
        where: { id: debit.userId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!user) return;

      const newBalance = round2(Number(user.storeCreditBalance ?? 0) + amount);
      user.storeCreditBalance = newBalance;
      await em.getRepository(User).save(user);

      const tx = em.getRepository(StoreCreditTransaction).create({
        userId: user.id,
        type: 'credit',
        amount,
        reason: 'order_release',
        balanceAfter: newBalance,
        currency: 'EUR',
        orderId,
        note: 'Reserved store credit returned (order not completed)',
      });
      await em.getRepository(StoreCreditTransaction).save(tx);

      this.logger.log(
        `Released €${amount} store credit for order ${orderId} ` +
          `(user ${user.id}, balance -> ${newBalance})`,
      );
    });
  }
}
