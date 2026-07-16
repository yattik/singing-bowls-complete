import {
  Controller,
  Post,
  Body,
  Get,
  UseGuards,
  Request,
  Req,
} from '@nestjs/common';
import { Request as ExpressRequest } from 'express';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AuthService } from './auth.service';
import {
  RegisterDto,
  LoginDto,
  GoogleAuthDto,
  RefreshTokenDto,
  ForgotPasswordDto,
  ResetPasswordDto,
  VerifyEmailDto,
} from './dto/auth.dto';
import { JwtAuthGuard } from './guards/jwt-auth.guard';

/**
 * Best-effort client IP + user-agent for proof-of-consent records, honouring the
 * proxy chain (Render / CloudFront). Mirrors NewsletterController.extractIp.
 */
function extractConsentContext(req: ExpressRequest): {
  ipAddress: string;
  userAgent: string;
} {
  const forwarded = (req.headers['x-forwarded-for'] || '').toString();
  const ipAddress = forwarded
    ? forwarded.split(',')[0].trim()
    : req.ip || (req.socket && req.socket.remoteAddress) || '';
  const userAgent = (req.headers['user-agent'] || '').toString().slice(0, 500);
  return { ipAddress, userAgent };
}

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  @Throttle({ default: { limit: 5, ttl: 300 } })
  @ApiOperation({ summary: 'Register new user with email' })
  async register(@Body() registerDto: RegisterDto) {
    return this.authService.register(registerDto);
  }

  @Post('login')
  @Throttle({ default: { limit: 5, ttl: 60 } })
  @ApiOperation({ summary: 'Login with email and password' })
  async login(@Body() loginDto: LoginDto) {
    return this.authService.login(loginDto);
  }

  @Post('google')
  @Throttle({ default: { limit: 5, ttl: 60 } })
  @ApiOperation({ summary: 'Login with Google OAuth' })
  async googleAuth(@Body() googleAuthDto: GoogleAuthDto, @Req() req: ExpressRequest) {
    return this.authService.googleLogin(googleAuthDto.idToken, {
      acceptedTerms: googleAuthDto.acceptedTerms,
      acceptsMarketing: googleAuthDto.acceptsMarketing,
      language: googleAuthDto.language,
      ...extractConsentContext(req),
    });
  }

  @Post('refresh')
  @ApiOperation({ summary: 'Refresh access token' })
  async refresh(@Body() refreshTokenDto: RefreshTokenDto) {
    return this.authService.refreshToken(refreshTokenDto.refreshToken);
  }

  @Post('verify-email')
  @Throttle({ default: { limit: 5, ttl: 300 } })
  @ApiOperation({ summary: 'Verify email address with OTP' })
  async verifyEmail(@Body() verifyEmailDto: VerifyEmailDto, @Req() req: ExpressRequest) {
    return this.authService.verifyEmail(verifyEmailDto, extractConsentContext(req));
  }

  @Post('resend-verification-otp')
  @Throttle({ default: { limit: 3, ttl: 300 } })
  @ApiOperation({ summary: 'Resend email verification OTP' })
  async resendVerificationOtp(@Body() resendOtpDto: { email: string }) {
    return this.authService.resendVerificationOtp(resendOtpDto.email);
  }

  @Post('forgot-password')
  @Throttle({ default: { limit: 3, ttl: 300 } })
  @ApiOperation({ summary: 'Request password reset' })
  async forgotPassword(@Body() forgotPasswordDto: ForgotPasswordDto) {
    return this.authService.requestPasswordReset(forgotPasswordDto.email);
  }

  @Post('reset-password')
  @Throttle({ default: { limit: 5, ttl: 300 } })
  @ApiOperation({ summary: 'Reset password with token' })
  async resetPassword(@Body() resetPasswordDto: ResetPasswordDto) {
    return this.authService.resetPassword(resetPasswordDto);
  }

  @Post('logout')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Logout user' })
  async logout(@Request() req) {
    // In production, you'd add the refresh token to a blacklist
    return { message: 'Logout successful' };
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get current user info' })
  async getMe(@Request() req) {
    return { user: req.user };
  }
}
