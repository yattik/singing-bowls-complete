import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { Product } from '../../products/entities/product.entity';
import { User } from '../../users/entities/user.entity';

/**
 * One "notify me when back in stock" request for a (product, email) pair.
 *
 * There is at most one row per (productId, email) — a repeat request from the
 * same shopper for the same bowl updates `updatedAt`/`requestCount` on the
 * existing row instead of inserting a new one. `updatedAt` is what
 * `RestockService` checks against `RESTOCK_REQUEST_COOLDOWN_HOURS` to decide
 * whether a new notification email should actually go out — this is the
 * per-product spam guardrail. A shopper requesting restock for a *different*
 * product is a different row entirely, so that's never blocked.
 */
@Entity('restock_requests')
@Index(['productId', 'email'], { unique: true })
export class RestockRequest {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  productId: string;

  @Column({ length: 255 })
  email: string;

  // Set when the request came from a signed-in user (null for guests).
  @Column({ type: 'uuid', nullable: true })
  userId: string;

  // How many times this (product, email) pair has asked — the vast majority
  // notify-email sends are suppressed by the cooldown, but this still counts
  // every click for admin visibility into real demand.
  @Column({ type: 'int', default: 1 })
  requestCount: number;

  // Whether the last request actually triggered a notification email to the
  // admin (false when it was suppressed by the cooldown).
  @Column({ default: true })
  lastNotificationSent: boolean;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  // Bumped every time the shopper asks again — this is the cooldown clock.
  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;

  // Relations
  @ManyToOne(() => Product, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'productId' })
  product: Product;

  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'userId' })
  user: User;
}
