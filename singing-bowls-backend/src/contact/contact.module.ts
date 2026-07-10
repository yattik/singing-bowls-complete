import { Module } from '@nestjs/common';
import { ContactController } from './contact.controller';
import { EmailModule } from '../email/email.module';
import { CaptchaModule } from '../common/captcha/captcha.module';

@Module({
  imports: [EmailModule, CaptchaModule],
  controllers: [ContactController],
})
export class ContactModule {}
