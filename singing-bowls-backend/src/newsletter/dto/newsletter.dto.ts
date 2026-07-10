import { IsBoolean, IsEmail, IsNotEmpty, IsOptional, IsString, MaxLength, Equals } from 'class-validator';

export class SubscribeNewsletterDto {
  @IsEmail()
  @IsNotEmpty()
  email: string;

  // The opt-in checkbox. Must be explicitly true to record valid consent.
  @IsBoolean()
  @Equals(true, { message: 'Consent is required to subscribe.' })
  consent: boolean;

  // Language the consent statement was presented in; server maps to canonical text.
  @IsOptional()
  @IsString()
  @MaxLength(10)
  language?: string;

  // reCAPTCHA token from the client; verified server-side before subscribing.
  @IsString()
  @IsNotEmpty({ message: 'CAPTCHA verification is required' })
  captchaToken: string;
}

export class UnsubscribeNewsletterDto {
  @IsEmail()
  @IsNotEmpty()
  email: string;
}
