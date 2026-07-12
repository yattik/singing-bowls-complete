import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  DeleteDateColumn,
  OneToMany,
} from 'typeorm';
import { Exclude } from 'class-transformer';
import { UserAddress } from './user-address.entity';
import { Order } from '../../orders/entities/order.entity';
import { CartItem } from '../../cart/entities/cart-item.entity';

@Entity('users')
export class User {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ unique: true, length: 255 })
  email: string;

  @Column({ nullable: true })
  @Exclude()
  passwordHash: string;

  @Column({ length: 100 })
  firstName: string;

  @Column({ length: 100 })
  lastName: string;

  @Column({ length: 100, nullable: true })
  displayName: string;

  @Column({ length: 255, nullable: true })
  profilePhoto: string;

  @Column({
    type: 'enum',
    enum: ['email', 'google'],
    default: 'email',
  })
  authProvider: string;

  @Column({ nullable: true })
  googleId: string;

  @Column({ default: false })
  emailVerified: boolean;

  @Column({ type: 'timestamptz', nullable: true })
  emailVerifiedAt: Date;

  @Column({ nullable: true })
  @Exclude()
  emailVerificationToken: string;

  @Column({ nullable: true, length: 6 })
  @Exclude()
  emailVerificationOtp: string;

  @Column({ type: 'timestamptz', nullable: true })
  emailVerificationOtpExpires: Date;

  @Column({ nullable: true })
  @Exclude()
  passwordResetToken: string;

  @Column({ nullable: true, length: 6 })
  @Exclude()
  passwordResetOtp: string;

  @Column({ type: 'timestamptz', nullable: true })
  passwordResetExpires: Date;

  // Failed reset-OTP attempts for the current reset token. Once this crosses the
  // limit the OTP is invalidated so it can't be brute-forced (1M code space).
  @Column({ type: 'int', default: 0 })
  @Exclude()
  passwordResetAttempts: number;

  @Column({ default: false })
  isAdmin: boolean;

  // ─── Consent (GDPR / French law) ─────────────────────────────────────────
  // Mandatory acceptance of the Terms & Conditions (CGV) + Privacy Policy at
  // sign-up. We keep the timestamp and the wording version as proof of consent.
  @Column({ default: false })
  acceptedTerms: boolean;

  @Column({ type: 'timestamptz', nullable: true })
  termsAcceptedAt: Date;

  @Column({ length: 20, nullable: true })
  termsVersion: string;

  // Optional, opt-in marketing consent (newsletter / promotions). Must be a
  // free, specific, unambiguous choice — never pre-ticked (CNIL/RGPD). The
  // newsletter_subscribers ledger holds the full proof-of-consent record; this
  // flag is the quick per-user view used by the admin panel.
  @Column({ default: false })
  acceptsMarketing: boolean;

  @Column({ type: 'timestamptz', nullable: true })
  marketingConsentAt: Date;

  // Authoritative store-credit balance (refunds for returns, goodwill grants,
  // etc.). Mutated only inside pessimistic-locked transactions in
  // StoreCreditService so concurrent checkouts can't double-spend. The
  // store_credit_transactions table is the audit trail for every change here.
  @Column({ type: 'decimal', precision: 10, scale: 2, default: 0 })
  storeCreditBalance: number;

  @Column({ type: 'timestamptz', nullable: true })
  lastLoginAt: Date;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;

  @DeleteDateColumn({ type: 'timestamptz', nullable: true })
  deletedAt: Date;

  // Relations
  @OneToMany(() => UserAddress, (address) => address.user)
  addresses: UserAddress[];

  @OneToMany(() => Order, (order) => order.user)
  orders: Order[];

  @OneToMany(() => CartItem, (cartItem) => cartItem.user)
  cartItems: CartItem[];
}
