import {
  Controller,
  Post,
  Get,
  Body,
  Req,
  HttpCode,
  HttpStatus,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from '@nestjs/swagger';
import { Request } from 'express';
import { NewsletterService } from './newsletter.service';
import { SubscribeNewsletterDto, UnsubscribeNewsletterDto } from './dto/newsletter.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AdminGuard } from '../auth/guards/admin.guard';
import { CaptchaService } from '../common/captcha/captcha.service';

@ApiTags('newsletter')
@Controller('newsletter')
export class NewsletterController {
  constructor(
    private readonly newsletterService: NewsletterService,
    private readonly captchaService: CaptchaService,
  ) {}

  @Post('subscribe')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Subscribe to the newsletter (records proof of consent)' })
  @ApiResponse({ status: 200, description: 'Subscribed' })
  @ApiResponse({ status: 400, description: 'Invalid input or missing consent' })
  async subscribe(@Body() dto: SubscribeNewsletterDto, @Req() req: Request) {
    await this.captchaService.verify(dto.captchaToken);
    return this.newsletterService.subscribe(dto, {
      ipAddress: this.extractIp(req),
      userAgent: (req.headers['user-agent'] || '').toString().slice(0, 500),
    });
  }

  @Post('unsubscribe')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Unsubscribe from the newsletter' })
  async unsubscribe(@Body() dto: UnsubscribeNewsletterDto) {
    return this.newsletterService.unsubscribe(dto.email);
  }

  @Get('subscribers')
  @UseGuards(JwtAuthGuard, AdminGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Admin: list newsletter subscribers with consent records' })
  async list() {
    return this.newsletterService.findAll();
  }

  /** Best-effort client IP, honouring the proxy chain (Render/CloudFront). */
  private extractIp(req: Request): string {
    const forwarded = (req.headers['x-forwarded-for'] || '').toString();
    if (forwarded) return forwarded.split(',')[0].trim();
    return req.ip || (req.socket && req.socket.remoteAddress) || '';
  }
}
