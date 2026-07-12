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

  // Consent captured at sign-up, carried over to the real User once the email
  // is verified (see AuthService.verifyEmail). Terms is mandatory; marketing is
  // an optional opt-in. `language` records which localized consent wording the
  // user was shown, for an accurate proof-of-consent record.
  @Column({ default: false })
  acceptedTerms: boolean;

  @Column({ length: 20, nullable: true })
  termsVersion: string;

  @Column({ default: false })
  acceptsMarketing: boolean;

  @Column({ length: 10, default: 'en' })
  language: string;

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
