import { Controller, Post, Body, HttpCode, HttpStatus } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiProperty } from '@nestjs/swagger';
import { EmailService } from '../email/email.service';
import { IsEmail, IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { CaptchaService } from '../common/captcha/captcha.service';

export class ContactDto {
  @IsNotEmpty()
  @IsString()
  @MaxLength(100)
  name: string;

  @IsEmail()
  @IsNotEmpty()
  email: string;

  @IsNotEmpty()
  @IsString()
  @MaxLength(2000)
  message: string;

  @ApiProperty({ description: 'reCAPTCHA token from the client' })
  @IsString()
  @IsNotEmpty({ message: 'CAPTCHA verification is required' })
  captchaToken: string;
}

@ApiTags('contact')
@Controller('contact')
export class ContactController {
  constructor(
    private readonly emailService: EmailService,
    private readonly captchaService: CaptchaService,
  ) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Send a contact message' })
  @ApiResponse({ status: 200, description: 'Message sent successfully' })
  @ApiResponse({ status: 400, description: 'Invalid input' })
  async sendContactMessage(@Body() contactDto: ContactDto) {
    await this.captchaService.verify(contactDto.captchaToken);
    await this.emailService.sendContactEmail(
      contactDto.name,
      contactDto.email,
      contactDto.message,
    );
    return { success: true, message: 'Message sent successfully' };
  }
}
