import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { NewsletterSubscriber } from './entities/newsletter-subscriber.entity';
import { SubscribeNewsletterDto } from './dto/newsletter.dto';

/**
 * Canonical, versioned consent wording. The frontend displays the same text
 * (i18n key NEWSLETTER.CONSENT). Bump the version whenever the wording changes
 * so historical consent records stay accurate.
 */
export const NEWSLETTER_CONSENT_VERSION = '1.0';

export const NEWSLETTER_CONSENT_STATEMENTS: Record<string, string> = {
  en:
    'I agree to receive the AumVibrations newsletter (news, blog articles and offers) by email. ' +
    'I can unsubscribe at any time via the link in each email.',
  fr:
    "J'accepte de recevoir la newsletter AumVibrations (actualités, articles de blog et offres) par email. " +
    'Je peux me désinscrire à tout moment via le lien présent dans chaque email.',
};

interface ConsentContext {
  ipAddress?: string;
  userAgent?: string;
}

@Injectable()
export class NewsletterService {
  private readonly logger = new Logger(NewsletterService.name);

  constructor(
    @InjectRepository(NewsletterSubscriber)
    private readonly subscribersRepository: Repository<NewsletterSubscriber>,
  ) {}

  async subscribe(dto: SubscribeNewsletterDto, ctx: ConsentContext) {
    return this.upsertSubscription(dto.email, dto.language, ctx);
  }

  /**
   * Record newsletter/marketing consent captured during account registration or
   * social sign-up. Uses the same proof-of-consent ledger as the public form,
   * minus the CAPTCHA: the surrounding auth flow already gates abuse and, for
   * email sign-ups, the address is verified by OTP before this runs (effectively
   * a double opt-in). Best-effort — callers must not let a newsletter write break
   * account creation.
   */
  async recordAccountConsent(
    email: string,
    language: string | undefined,
    ctx: ConsentContext = {},
  ) {
    return this.upsertSubscription(email, language, ctx);
  }

  private async upsertSubscription(
    rawEmail: string,
    rawLanguage: string | undefined,
    ctx: ConsentContext,
  ) {
    const email = rawEmail.trim().toLowerCase();
    const language = rawLanguage === 'fr' ? 'fr' : 'en';
    const consentStatement =
      NEWSLETTER_CONSENT_STATEMENTS[language] || NEWSLETTER_CONSENT_STATEMENTS.en;

    const existing = await this.subscribersRepository.findOne({ where: { email } });

    if (existing) {
      // Refresh the consent record (re-subscribe or renewed consent).
      existing.status = 'subscribed';
      existing.consentMethod = 'website_form';
      existing.consentStatement = consentStatement;
      existing.consentVersion = NEWSLETTER_CONSENT_VERSION;
      existing.language = language;
      existing.ipAddress = ctx.ipAddress || null;
      existing.userAgent = ctx.userAgent || null;
      existing.consentedAt = new Date();
      existing.unsubscribedAt = null;
      await this.subscribersRepository.save(existing);
      this.logger.log(`Newsletter consent refreshed for ${email}`);
      return { success: true, message: 'You are subscribed to the newsletter.' };
    }

    const subscriber = this.subscribersRepository.create({
      email,
      status: 'subscribed',
      consentMethod: 'website_form',
      consentStatement,
      consentVersion: NEWSLETTER_CONSENT_VERSION,
      language,
      ipAddress: ctx.ipAddress || null,
      userAgent: ctx.userAgent || null,
      consentedAt: new Date(),
    });
    await this.subscribersRepository.save(subscriber);
    this.logger.log(`New newsletter subscriber ${email}`);
    return { success: true, message: 'Thank you for subscribing to the newsletter.' };
  }

  async unsubscribe(rawEmail: string) {
    const email = rawEmail.trim().toLowerCase();
    const subscriber = await this.subscribersRepository.findOne({ where: { email } });
    if (subscriber && subscriber.status !== 'unsubscribed') {
      subscriber.status = 'unsubscribed';
      subscriber.unsubscribedAt = new Date();
      await this.subscribersRepository.save(subscriber);
      this.logger.log(`Newsletter unsubscribe for ${email}`);
    }
    // Always report success (don't leak whether an address is on the list).
    return { success: true, message: 'You have been unsubscribed.' };
  }

  /** Admin: full consent ledger, newest first (proof of consent export). */
  async findAll() {
    return this.subscribersRepository.find({ order: { consentedAt: 'DESC' } });
  }
}
