import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  OneToMany,
  OneToOne,
  JoinColumn,
} from 'typeorm';
import { User } from '../../users/entities/user.entity';
import { OrderItem } from './order-item.entity';
import { Payment } from '../../payments/entities/payment.entity';

@Entity('orders')
export class Order {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ unique: true, length: 20 })
  orderNumber: string;

  @Column({ type: 'uuid', nullable: true })
  userId: string;

  @Column({
    type: 'enum',
    enum: [
      'pending',
      'paid',
      'processing',
      'shipped',
      'delivered',
      'cancelled',
      'refunded',
      'payment_failed',
    ],
    default: 'pending',
  })
  status: string;

  // Fulfilment method: 'delivery' (ship to the shipping address) or 'pickup'
  // (collect in store at the Cucq address, by appointment — no postage charge).
  // Stored as a plain varchar (not a DB enum) so it can be added to the live
  // production schema with a simple idempotent ALTER TABLE.
  @Column({ length: 20, default: 'delivery' })
  deliveryMethod: string;

  // Shipping Address
  @Column({ length: 200 })
  shippingFullName: string;

  @Column({ length: 255 })
  shippingEmail: string;

  @Column({ length: 20, nullable: true })
  shippingPhone: string;

  @Column({ length: 500 })
  shippingAddressLine1: string;

  @Column({ length: 500, nullable: true })
  shippingAddressLine2: string;

  @Column({ length: 100 })
  shippingCity: string;

  @Column({ length: 100, nullable: true })
  shippingState: string;

  @Column({ length: 20 })
  shippingPostalCode: string;

  @Column({ length: 2 })
  shippingCountry: string;

  // Billing Address
  @Column({ length: 200, nullable: true })
  billingFullName: string;

  @Column({ length: 255, nullable: true })
  billingEmail: string;

  @Column({ length: 20, nullable: true })
  billingPhone: string;

  @Column({ length: 500, nullable: true })
  billingAddressLine1: string;

  @Column({ length: 500, nullable: true })
  billingAddressLine2: string;

  @Column({ length: 100, nullable: true })
  billingCity: string;

  @Column({ length: 100, nullable: true })
  billingState: string;

  @Column({ length: 20, nullable: true })
  billingPostalCode: string;

  @Column({ length: 2, nullable: true })
  billingCountry: string;

  // Pricing
  @Column({ type: 'decimal', precision: 10, scale: 2 })
  subtotal: number;

  @Column({ type: 'decimal', precision: 10, scale: 2, default: 0 })
  shippingCost: number;

  @Column({ type: 'decimal', precision: 10, scale: 2, default: 0 })
  tax: number;

  @Column({ type: 'decimal', precision: 10, scale: 2, default: 0 })
  discount: number;

  @Column({ length: 50, nullable: true })
  discountCode: string;

  // Store credit applied to this order at checkout (debited from the user's
  // balance). Returned to the balance if the order is cancelled/failed/refunded.
  @Column({ type: 'decimal', precision: 10, scale: 2, default: 0 })
  storeCreditApplied: number;

  @Column({ type: 'decimal', precision: 10, scale: 2 })
  total: number;

  @Column({ length: 3, default: 'EUR' })
  currency: string;

  // Tracking
  @Column({ length: 100, nullable: true })
  trackingNumber: string;

  @Column({ length: 100, nullable: true })
  carrier: string;

  @Column({ type: 'timestamptz', nullable: true })
  shippedAt: Date;

  @Column({ type: 'timestamptz', nullable: true })
  deliveredAt: Date;

  // Notes
  @Column({ type: 'text', nullable: true })
  customerNotes: string;

  @Column({ type: 'text', nullable: true })
  adminNotes: string;

  // Stock management - tracks if stock was restored after order cancellation/failure
  // This prevents double-restoring stock if webhooks fire multiple times
  @Column({ type: 'boolean', default: false })
  stockRestored: boolean;

  // True only while this order is currently consuming product stock.
  @Column({ type: 'boolean', default: false })
  stockDeducted: boolean;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;

  // Relations
  @ManyToOne(() => User, (user) => user.orders)
  @JoinColumn({ name: 'userId' })
  user: User;

  @OneToMany(() => OrderItem, (orderItem) => orderItem.order, {
    cascade: true,
  })
  items: OrderItem[];

  @OneToOne(() => Payment, (payment) => payment.order)
  payment: Payment;
}
