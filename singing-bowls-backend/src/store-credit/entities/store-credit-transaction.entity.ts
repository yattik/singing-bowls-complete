import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { User } from '../../users/entities/user.entity';

/**
 * Append-only ledger of every change to a customer's store-credit balance.
 *
 * The authoritative balance lives on `User.storeCreditBalance` (so it can be
 * read/locked atomically during checkout). This table is the audit trail that
 * explains how that balance got to where it is — every credit (refund/return,
 * goodwill gesture) and every debit (applied to an order, then released back
 * if the order is cancelled/refunded) is recorded here.
 */
export type StoreCreditType = 'credit' | 'debit';

// Reasons are free-form-ish but constrained to a known set for reporting.
export type StoreCreditReason =
  | 'return_refund' // money returned for a returned item -> credit
  | 'admin_adjustment' // manual admin grant/correction -> credit
  | 'order_payment' // applied to an order at checkout -> debit
  | 'order_release'; // order cancelled/refunded, reserved credit returned -> credit

@Entity('store_credit_transactions')
export class StoreCreditTransaction {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ type: 'uuid' })
  userId: string;

  @Column({
    type: 'enum',
    enum: ['credit', 'debit'],
  })
  type: StoreCreditType;

  // Always stored as a positive magnitude; `type` gives the direction.
  @Column({ type: 'decimal', precision: 10, scale: 2 })
  amount: number;

  @Column({
    type: 'enum',
    enum: ['return_refund', 'admin_adjustment', 'order_payment', 'order_release'],
  })
  reason: StoreCreditReason;

  // Snapshot of the balance immediately after this transaction was applied.
  @Column({ type: 'decimal', precision: 10, scale: 2 })
  balanceAfter: number;

  @Column({ length: 3, default: 'EUR' })
  currency: string;

  // The order this transaction relates to (for order_payment / order_release /
  // a return that triggered the credit). Null for pure admin adjustments.
  @Column({ type: 'uuid', nullable: true })
  orderId: string | null;

  // The admin who triggered this (for credits issued from the admin panel).
  @Column({ type: 'uuid', nullable: true })
  createdByAdminId: string | null;

  @Column({ type: 'text', nullable: true })
  note: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @ManyToOne(() => User)
  @JoinColumn({ name: 'userId' })
  user: User;
}
