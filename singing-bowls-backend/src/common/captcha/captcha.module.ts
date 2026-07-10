import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { HttpModule } from '@nestjs/axios';
import { CaptchaService } from './captcha.service';

/**
 * Provides the shared {@link CaptchaService}. Import into any feature module
 * whose public endpoints need bot protection (auth, contact, newsletter).
 */
@Module({
  imports: [ConfigModule, HttpModule],
  providers: [CaptchaService],
  exports: [CaptchaService],
})
export class CaptchaModule {}
