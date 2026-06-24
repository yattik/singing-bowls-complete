import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
} from 'typeorm';
import { Exclude } from 'class-transformer';

@Entity('pending_registrations')
export class PendingRegistration {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ unique: true, length: 255 })
  email: string;

  @Column()
  @Exclude()
  passwordHash: string;

  @Column({ length: 100 })
  firstName: string;

  @Column({ length: 100 })
  lastName: string;

  @Column({ length: 6 })
  @Exclude()
  otp: string;

  @Column({ type: 'timestamptz' })
  otpExpires: Date;

  // Failed verification-OTP attempts. Once over the limit the pending
  // registration is discarded so the OTP can't be brute-forced.
  @Column({ type: 'int', default: 0 })
  @Exclude()
  otpAttempts: number;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
