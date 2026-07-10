import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';

/**
 * Shared Google reCAPTCHA (v2 checkbox) verification.
 *
 * Used by every public, unauthenticated endpoint a bot could hammer
 * (registration, contact form, newsletter subscribe) so the same behaviour and
 * fail-open dev fallback lives in one place.
 *
 * When `RECAPTCHA_SECRET_KEY` is not configured (local/dev) verification is
 * skipped, matching the "email and reCAPTCHA fall back to no-op when their keys
 * are absent" convention. In production the key is set, so tokens are verified.
 */
@Injectable()
export class CaptchaService {
  private readonly logger = new Logger(CaptchaService.name);
  private static readonly VERIFY_URL =
    'https://www.google.com/recaptcha/api/siteverify';

  constructor(
    private readonly configService: ConfigService,
    private readonly httpService: HttpService,
  ) {}

  /**
   * Throws `BadRequestException` when the token is missing or Google rejects it.
   * Resolves silently when the token is valid, or when no secret key is set.
   */
  async verify(captchaToken: string): Promise<void> {
    const secretKey = this.configService.get<string>('RECAPTCHA_SECRET_KEY');
    if (!secretKey) {
      this.logger.warn(
        'RECAPTCHA_SECRET_KEY not configured, skipping CAPTCHA verification',
      );
      return;
    }

    if (!captchaToken) {
      throw new BadRequestException('CAPTCHA verification is required.');
    }

    try {
      const response = await firstValueFrom(
        this.httpService.post(CaptchaService.VERIFY_URL, null, {
          params: { secret: secretKey, response: captchaToken },
        }),
      );

      if (!response.data?.success) {
        throw new BadRequestException(
          'CAPTCHA verification failed. Please try again.',
        );
      }
    } catch (error) {
      if (error instanceof BadRequestException) {
        throw error;
      }
      this.logger.error(
        `CAPTCHA verification error: ${
          error instanceof Error ? error.message : error
        }`,
      );
      throw new BadRequestException(
        'CAPTCHA verification failed. Please try again.',
      );
    }
  }
}
