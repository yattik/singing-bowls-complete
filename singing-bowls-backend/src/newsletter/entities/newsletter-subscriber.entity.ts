import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

/**
 * A newsletter subscriber together with the proof-of-consent record required by
 * email providers (Mailjet AUP rule 1d): who consented, when, how, from where,
 * and to exactly what statement.
 */
@Entity('newsletter_subscribers')
export class NewsletterSubscriber {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index({ unique: true })
  @Column({ length: 255 })
  email: string;

  // 'subscribed' | 'unsubscribed'
  @Column({ length: 20, default: 'subscribed' })
  status: string;

  // How consent was collected, e.g. 'website_form'.
  @Column({ length: 50, default: 'website_form' })
  consentMethod: string;

  // The exact consent statement shown to the user at subscription time.
  @Column({ type: 'text' })
  consentStatement: string;

  // Version of the consent wording/form presented (bump when the wording changes).
  @Column({ length: 20 })
  consentVersion: string;

  // Language the consent statement was presented in ('en' | 'fr').
  @Column({ length: 10, default: 'en' })
  language: string;

  // IP address captured at subscription time (proof of online consent).
  @Column({ length: 64, nullable: true })
  ipAddress: string;

  @Column({ type: 'text', nullable: true })
  userAgent: string;

  // Timestamp of the (most recent) consent.
  @Column({ type: 'timestamptz' })
  consentedAt: Date;

  @Column({ type: 'timestamptz', nullable: true })
  unsubscribedAt: Date;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
