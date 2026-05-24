import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { DiscountCode } from './discount-code.entity';
import { User } from '../../users/entities/user.entity';

@Entity('discount_code_usages')
export class DiscountCodeUsage {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  discountCodeId: string;

  @Column({ type: 'uuid' })
  userId: string;

  @Column({ type: 'uuid' })
  orderId: string;

  @CreateDateColumn({ type: 'timestamptz' })
  usedAt: Date;

  @ManyToOne(() => DiscountCode)
  @JoinColumn({ name: 'discountCodeId' })
  discountCode: DiscountCode;

  @ManyToOne(() => User)
  @JoinColumn({ name: 'userId' })
  user: User;
}
