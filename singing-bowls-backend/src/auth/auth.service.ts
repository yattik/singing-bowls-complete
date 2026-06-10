import {
  Injectable,
  UnauthorizedException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { v4 as uuidv4 } from 'uuid';
import { OAuth2Client } from 'google-auth-library';
import { User } from '../users/entities/user.entity';
import { PendingRegistration } from './entities/pending-registration.entity';
import { RegisterDto, LoginDto, ResetPasswordDto } from './dto/auth.dto';
import { EmailService } from '../email/email.service';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';

@Injectable()
export class AuthService {
  private readonly SALT_ROUNDS = 12;

  constructor(
    @InjectRepository(User)
    private usersRepository: Repository<User>,
    @InjectRepository(PendingRegistration)
    private pendingRegistrationsRepository: Repository<PendingRegistration>,
    private jwtService: JwtService,
    private configService: ConfigService,
    private emailService: EmailService,
    private httpService: HttpService,
  ) {}

  private async verifyCaptcha(captchaToken: string): Promise<void> {
    const secretKey = this.configService.get<string>('RECAPTCHA_SECRET_KEY');
    if (!secretKey) {
      // If no secret key configured, skip verification (for dev environments)
      console.warn('RECAPTCHA_SECRET_KEY not configured, skipping CAPTCHA verification');
      return;
    }

    try {
      const response = await firstValueFrom(
        this.httpService.post(
          'https://www.google.com/recaptcha/api/siteverify',
          null,
          {
            params: {
              secret: secretKey,
              response: captchaToken,
            },
          },
        ),
      );

      if (!response.data.success) {
        throw new BadRequestException('CAPTCHA verification failed. Please try again.');
      }
    } catch (error) {
      if (error instanceof BadRequestException) {
        throw error;
      }
      console.error('CAPTCHA verification error:', error.message);
      throw new BadRequestException('CAPTCHA verification failed. Please try again.');
    }
  }

  async register(registerDto: RegisterDto) {
    const { email, password, confirmPassword, firstName, lastName, captchaToken } =
      registerDto;

    // Verify reCAPTCHA token with Google
    await this.verifyCaptcha(captchaToken);

    if (password !== confirmPassword) {
      throw new BadRequestException('Passwords do not match');
    }

    // Check if user already exists
    const existingUser = await this.usersRepository.findOne({
      where: { email },
    });

    if (existingUser) {
      throw new ConflictException('Email already registered');
    }

    // Hash password
    const passwordHash = await bcrypt.hash(password, this.SALT_ROUNDS);

    // Generate verification OTP (6 digits)
    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    const otpExpires = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

    // Delete any existing pending registration for this email
    await this.pendingRegistrationsRepository.delete({ email });

    // Create pending registration
    const pendingRegistration = this.pendingRegistrationsRepository.create({
      email,
      passwordHash,
      firstName,
      lastName,
      otp,
      otpExpires,
    });

    await this.pendingRegistrationsRepository.save(pendingRegistration);

    // Send verification email (non-blocking - don't fail registration if email fails)
    try {
      const tempUser = { email, firstName, lastName } as User;
      await this.emailService.sendVerificationEmail(tempUser, otp);
    } catch (error) {
      console.error('Failed to send verification email during registration:', error.message);
      // Continue with registration even if email fails
    }

    return {
      message: 'Registration initiated. Please verify your email with the OTP sent to your email address.',
      email,
    };
  }

  async login(loginDto: LoginDto) {
    const { email, password } = loginDto;

    const user = await this.usersRepository.findOne({
      where: { email },
    });

    if (!user || user.authProvider !== 'email') {
      throw new UnauthorizedException('Invalid credentials');
    }

    const isPasswordValid = await bcrypt.compare(password, user.passwordHash);

    if (!isPasswordValid) {
      throw new UnauthorizedException('Invalid credentials');
    }

    // Update last login
    user.lastLoginAt = new Date();
    await this.usersRepository.save(user);

    const tokens = await this.generateTokens(user);

    return {
      user: this.sanitizeUser(user),
      ...tokens,
    };
  }

  async googleLogin(idToken: string) {
    // Verify Google ID token
    const client = new OAuth2Client(
      this.configService.get('GOOGLE_OAUTH_CLIENT_ID'),
    );

    let payload;
    try {
      const ticket = await client.verifyIdToken({
        idToken,
        audience: this.configService.get('GOOGLE_OAUTH_CLIENT_ID'),
      });
      payload = ticket.getPayload();
    } catch (error) {
      throw new UnauthorizedException('Invalid Google token');
    }

    const { email, sub: googleId, given_name, family_name, picture } = payload;

    if (!email) {
      throw new BadRequestException('Email not provided by Google');
    }

    let user = await this.usersRepository.findOne({
      where: { googleId },
    });

    if (!user) {
      // Check if email exists
      user = await this.usersRepository.findOne({
        where: { email },
      });

      if (user) {
        // Link Google account to existing user
        user.googleId = googleId;
        user.authProvider = 'google';
        user.profilePhoto = picture;
        user.emailVerified = true;
        user.emailVerifiedAt = new Date();
      } else {
        // Create new user
        user = this.usersRepository.create({
          email,
          googleId,
          firstName: given_name || 'User',
          lastName: family_name || '',
          displayName: `${given_name || 'User'} ${family_name || ''}`.trim(),
          profilePhoto: picture,
          authProvider: 'google',
          emailVerified: true,
          emailVerifiedAt: new Date(),
        });
      }

      await this.usersRepository.save(user);
    }

    // Update last login
    user.lastLoginAt = new Date();
    await this.usersRepository.save(user);

    const tokens = await this.generateTokens(user);

    return {
      user: this.sanitizeUser(user),
      ...tokens,
    };
  }

  async verifyEmail(verifyEmailDto: { email: string; otp: string }) {
    const { email, otp } = verifyEmailDto;

    // Find pending registration
    const pendingRegistration = await this.pendingRegistrationsRepository.findOne({
      where: { email },
    });

    if (!pendingRegistration) {
      throw new BadRequestException('No pending registration found for this email');
    }

    // Verify OTP
    if (pendingRegistration.otp !== otp) {
      throw new BadRequestException('Invalid OTP');
    }

    // Check if OTP expired
    if (pendingRegistration.otpExpires < new Date()) {
      throw new BadRequestException('OTP has expired. Please register again.');
    }

    // Create the actual user account
    const user = this.usersRepository.create({
      email: pendingRegistration.email,
      passwordHash: pendingRegistration.passwordHash,
      firstName: pendingRegistration.firstName,
      lastName: pendingRegistration.lastName,
      displayName: `${pendingRegistration.firstName} ${pendingRegistration.lastName}`,
      authProvider: 'email',
      emailVerified: true,
      emailVerifiedAt: new Date(),
    });

    await this.usersRepository.save(user);

    // Delete pending registration
    await this.pendingRegistrationsRepository.delete({ email });

    // Generate tokens
    const tokens = await this.generateTokens(user);

    return {
      message: 'Email verified successfully',
      user: this.sanitizeUser(user),
      ...tokens,
    };
  }

  async resendVerificationOtp(email: string) {
    // Check if there's a pending registration
    const pendingRegistration = await this.pendingRegistrationsRepository.findOne({
      where: { email },
    });

    if (!pendingRegistration) {
      throw new BadRequestException('No pending registration found for this email');
    }

    // Generate new OTP
    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    const otpExpires = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

    pendingRegistration.otp = otp;
    pendingRegistration.otpExpires = otpExpires;

    await this.pendingRegistrationsRepository.save(pendingRegistration);

    // Send verification email (non-blocking)
    try {
      const tempUser = {
        email: pendingRegistration.email,
        firstName: pendingRegistration.firstName,
        lastName: pendingRegistration.lastName,
      } as User;
      await this.emailService.sendVerificationEmail(tempUser, otp);
    } catch (error) {
      console.error('Failed to resend verification email:', error.message);
      throw new BadRequestException('Failed to send verification email');
    }

    return { message: 'Verification code sent successfully' };
  }

  async requestPasswordReset(email: string) {
    const user = await this.usersRepository.findOne({
      where: { email },
    });

    if (!user || user.authProvider !== 'email') {
      // Don't reveal if email exists
      return { message: 'If an account exists, you will receive reset instructions.' };
    }

    const resetToken = uuidv4(); // Keep token for backward compatibility
    const resetOtp = Math.floor(100000 + Math.random() * 900000).toString();
    const resetExpires = new Date(Date.now() + 600000); // 10 minutes

    user.passwordResetToken = resetToken;
    user.passwordResetOtp = resetOtp;
    user.passwordResetExpires = resetExpires;

    await this.usersRepository.save(user);

    // Send password reset email (non-blocking)
    try {
      await this.emailService.sendPasswordResetEmail(user, resetOtp);
    } catch (error) {
      console.error('Failed to send password reset email:', error.message);
      // Continue and return success message even if email fails
    }

    return { message: 'If an account exists, you will receive reset instructions.' };
  }

  async resetPassword(resetPasswordDto: ResetPasswordDto) {
    const { email, otp, password, confirmPassword } = resetPasswordDto;

    if (password !== confirmPassword) {
      throw new BadRequestException('Passwords do not match');
    }

    const user = await this.usersRepository.findOne({
      where: { email },
    });

    if (!user) {
      throw new BadRequestException('User not found');
    }

    if (!user.passwordResetOtp || user.passwordResetOtp !== otp) {
      throw new BadRequestException('Invalid OTP');
    }

    if (user.passwordResetExpires < new Date()) {
      throw new BadRequestException('OTP has expired');
    }

    const passwordHash = await bcrypt.hash(password, this.SALT_ROUNDS);

    user.passwordHash = passwordHash;
    user.passwordResetToken = null;
    user.passwordResetOtp = null;
    user.passwordResetExpires = null;

    await this.usersRepository.save(user);

    return { message: 'Password reset successful' };
  }

  async refreshToken(refreshToken: string) {
    try {
      const payload = this.jwtService.verify(refreshToken, {
        secret: this.configService.get('JWT_REFRESH_SECRET'),
      });

      if (payload.type !== 'refresh') {
        throw new UnauthorizedException('Invalid token type');
      }

      const user = await this.usersRepository.findOne({
        where: { id: payload.userId },
      });

      if (!user) {
        throw new UnauthorizedException('User not found');
      }

      const tokens = await this.generateTokens(user);

      return tokens;
    } catch (error) {
      throw new UnauthorizedException('Invalid refresh token');
    }
  }

  private async generateTokens(user: User) {
    const accessToken = this.jwtService.sign(
      {
        type: 'access',
        userId: user.id,
        email: user.email,
        isAdmin: user.isAdmin,
      },
      {
        secret: this.configService.get('JWT_SECRET'),
        expiresIn: this.configService.get('JWT_EXPIRATION'),
      },
    );

    const refreshToken = this.jwtService.sign(
      {
        type: 'refresh',
        userId: user.id,
        tokenId: uuidv4(),
      },
      {
        secret: this.configService.get('JWT_REFRESH_SECRET'),
        expiresIn: this.configService.get('JWT_REFRESH_EXPIRATION'),
      },
    );

    return { accessToken, refreshToken };
  }

  private sanitizeUser(user: User) {
    const { passwordHash, emailVerificationToken, passwordResetToken, ...sanitized } = user;
    return sanitized;
  }

  async validateUser(userId: string): Promise<User> {
    return this.usersRepository.findOne({ where: { id: userId } });
  }

  // Cleanup expired pending registrations (call this periodically)
  async cleanupExpiredPendingRegistrations() {
    const result = await this.pendingRegistrationsRepository
      .createQueryBuilder()
      .delete()
      .where('otpExpires < :now', { now: new Date() })
      .execute();
    
    if (result.affected > 0) {
      console.log(`🧹 Cleaned up ${result.affected} expired pending registrations`);
    }
    return result.affected;
  }
}
