import {
  Injectable,
  Logger,
  UnauthorizedException,
  ConflictException,
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { v4 as uuidv4 } from 'uuid';
import { OAuth2Client, TokenPayload } from 'google-auth-library';
import { User } from '../users/entities/user.entity';
import { PendingRegistration } from './entities/pending-registration.entity';
import { RegisterDto, LoginDto, ResetPasswordDto } from './dto/auth.dto';
import { EmailService } from '../email/email.service';
import { CaptchaService } from '../common/captcha/captcha.service';
import { NewsletterService } from '../newsletter/newsletter.service';
import {
  TERMS_CONSENT_VERSION,
  normalizeConsentLanguage,
} from './consent.constants';

/** Client context captured for proof-of-consent records (marketing opt-in). */
export interface ConsentRequestContext {
  ipAddress?: string;
  userAgent?: string;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly SALT_ROUNDS = 12;
  // Max wrong OTP guesses before the code is invalidated. With a 6-digit code
  // (1,000,000 combinations) this keeps an online brute force infeasible even
  // if an attacker rotates IPs to dodge the per-IP rate limiter.
  private readonly MAX_OTP_ATTEMPTS = 5;

  constructor(
    @InjectRepository(User)
    private usersRepository: Repository<User>,
    @InjectRepository(PendingRegistration)
    private pendingRegistrationsRepository: Repository<PendingRegistration>,
    private jwtService: JwtService,
    private configService: ConfigService,
    private emailService: EmailService,
    private captchaService: CaptchaService,
    private newsletterService: NewsletterService,
  ) {}

  async register(registerDto: RegisterDto) {
    const {
      email,
      password,
      confirmPassword,
      firstName,
      lastName,
      captchaToken,
      acceptedTerms,
      acceptsMarketing,
      language,
    } = registerDto;

    // Verify reCAPTCHA token with Google
    await this.captchaService.verify(captchaToken);

    // Terms acceptance is mandatory (also enforced by the DTO). Guard here too so
    // the User can never be created without a recorded acceptance.
    if (!acceptedTerms) {
      throw new BadRequestException(
        'You must accept the Terms & Conditions and Privacy Policy to register.',
      );
    }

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

    // Create pending registration (consent is carried over to the real User once
    // the email is verified — see verifyEmail).
    const pendingRegistration = this.pendingRegistrationsRepository.create({
      email,
      passwordHash,
      firstName,
      lastName,
      otp,
      otpExpires,
      acceptedTerms: true,
      termsVersion: TERMS_CONSENT_VERSION,
      acceptsMarketing: acceptsMarketing === true,
      language: normalizeConsentLanguage(language),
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

  async googleLogin(
    idToken: string,
    options: {
      acceptedTerms?: boolean;
      acceptsMarketing?: boolean;
      language?: string;
    } & ConsentRequestContext = {},
  ) {
    // Verify Google ID token.
    // Sanitize the configured client id: env dashboards (e.g. Render) commonly
    // introduce surrounding quotes or a trailing space/newline, which would make
    // the audience check fail with a misleading "Invalid Google token" even
    // though the id "looks" correct.
    const rawClientId = this.configService.get<string>('GOOGLE_OAUTH_CLIENT_ID');
    const clientId = rawClientId?.trim().replace(/^["']|["']$/g, '');

    if (!clientId) {
      // Misconfiguration (e.g. env var not set on the server) — surface it as a
      // server error rather than a misleading "Invalid Google token".
      this.logger.error(
        'GOOGLE_OAUTH_CLIENT_ID is not configured; cannot verify Google ID token.',
      );
      throw new UnauthorizedException('Google sign-in is not configured');
    }

    if (rawClientId !== clientId) {
      this.logger.warn(
        'GOOGLE_OAUTH_CLIENT_ID contained surrounding quotes/whitespace; ' +
          'sanitized before use. Fix the env var to avoid audience mismatches.',
      );
    }

    const payload = await this.verifyGoogleIdToken(idToken, clientId);

    const { email, sub: googleId, given_name, family_name, picture } = payload;

    if (!email) {
      throw new BadRequestException('Email not provided by Google');
    }

    let user = await this.usersRepository.findOne({
      where: { googleId },
    });

    // Whether this call results in a brand-new account (Google sign-UP) vs a
    // returning user / linking to an existing email (sign-IN). Consent is only
    // captured for a genuinely new account.
    let isNewAccount = false;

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
        // Create new user. Completing Google OAuth is an explicit affirmative act
        // that creates the account, so we record Terms acceptance now (the signup
        // UI also surfaces the terms checkbox and passes acceptedTerms=true).
        const now = new Date();
        const wantsMarketing = options.acceptsMarketing === true;
        isNewAccount = true;
        user = this.usersRepository.create({
          email,
          googleId,
          firstName: given_name || 'User',
          lastName: family_name || '',
          displayName: `${given_name || 'User'} ${family_name || ''}`.trim(),
          profilePhoto: picture,
          authProvider: 'google',
          emailVerified: true,
          emailVerifiedAt: now,
          acceptedTerms: true,
          termsAcceptedAt: now,
          termsVersion: TERMS_CONSENT_VERSION,
          acceptsMarketing: wantsMarketing,
          marketingConsentAt: wantsMarketing ? now : null,
        });
      }

      await this.usersRepository.save(user);
    }

    // Record the newsletter opt-in for newly-created Google accounts only.
    // Best-effort — must not break sign-in.
    if (isNewAccount && options.acceptsMarketing === true) {
      try {
        await this.newsletterService.recordAccountConsent(
          user.email,
          options.language,
          { ipAddress: options.ipAddress, userAgent: options.userAgent },
        );
      } catch (error) {
        console.error(
          'Failed to record newsletter consent on Google sign-up:',
          error?.message,
        );
      }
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

  /**
   * Verify locally first. Only certificate/runtime failures may use Google's
   * independently verified tokeninfo fallback; definitive token failures stay 401.
   */
  private async verifyGoogleIdToken(
    idToken: string,
    clientId: string,
  ): Promise<TokenPayload> {
    const client = new OAuth2Client({
      clientId,
      transporterOptions: { timeout: 5000, retry: false },
    });

    try {
      const ticket = await this.withGoogleVerificationTimeout(
        client.verifyIdToken({ idToken, audience: clientId }),
        6000,
      );
      const payload = ticket.getPayload();

      if (!payload) {
        throw new Error('google_empty_payload');
      }

      return this.validateGoogleTokenPayload(payload, clientId);
    } catch (primaryError) {
      const reason = this.googleVerificationFailureCode(primaryError);
      const claims = this.decodeJwtClaims(idToken);
      const now = Math.floor(Date.now() / 1000);
      const issuerIsGoogle =
        claims?.iss === 'accounts.google.com' ||
        claims?.iss === 'https://accounts.google.com';

      if (!this.isGoogleVerificationFallbackEligible(primaryError)) {
        this.logger.warn(
          `Google ID token rejected: reason=${reason} ` +
            `audMatchesConfig=${claims?.aud === clientId} ` +
            `issuerIsGoogle=${issuerIsGoogle} ` +
            `expInPast=${
              typeof claims?.exp === 'number' ? claims.exp < now : 'n/a'
            }`,
        );
        throw new UnauthorizedException('Invalid Google token');
      }

      this.logger.warn(
        `Primary Google verification unavailable: reason=${reason}; ` +
          'attempting strict tokeninfo fallback',
      );

      try {
        const payload = await this.verifyGoogleIdTokenWithTokenInfo(
          idToken,
          clientId,
        );
        this.logger.warn(
          `Google tokeninfo fallback succeeded after primary failure: reason=${reason}`,
        );
        return payload;
      } catch (fallbackError) {
        const fallbackReason = this.googleVerificationFailureCode(fallbackError);

        if (fallbackError instanceof ServiceUnavailableException) {
          this.logger.error(
            `Both Google verification paths unavailable: primary=${reason} ` +
              `fallback=${fallbackReason}`,
          );
          throw fallbackError;
        }

        this.logger.warn(
          `Google tokeninfo fallback rejected token: reason=${fallbackReason}`,
        );
        throw new UnauthorizedException('Invalid Google token');
      }
    }
  }

  private async verifyGoogleIdTokenWithTokenInfo(
    idToken: string,
    clientId: string,
  ): Promise<TokenPayload> {
    let response: Response;

    try {
      response = await fetch('https://oauth2.googleapis.com/tokeninfo', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({ id_token: idToken }),
        signal: AbortSignal.timeout(5000),
      });
    } catch {
      throw new ServiceUnavailableException(
        'Google sign-in is temporarily unavailable. Please try again.',
      );
    }

    let data: Record<string, unknown>;
    try {
      data = (await response.json()) as Record<string, unknown>;
    } catch {
      throw new ServiceUnavailableException(
        'Google sign-in is temporarily unavailable. Please try again.',
      );
    }

    if (!response.ok) {
      if (response.status === 400) {
        throw new Error('google_tokeninfo_rejected');
      }
      throw new ServiceUnavailableException(
        'Google sign-in is temporarily unavailable. Please try again.',
      );
    }

    const stringClaim = (name: string): string | undefined => {
      const value = data[name];
      return typeof value === 'string' && value.length > 0 ? value : undefined;
    };
    const numberClaim = (name: string): number | undefined =>
      data[name] === undefined ? undefined : Number(data[name]);

    const payload = {
      iss: stringClaim('iss'),
      aud: stringClaim('aud'),
      azp: stringClaim('azp'),
      sub: stringClaim('sub'),
      email: stringClaim('email'),
      email_verified:
        data.email_verified === true || data.email_verified === 'true',
      name: stringClaim('name'),
      picture: stringClaim('picture'),
      given_name: stringClaim('given_name'),
      family_name: stringClaim('family_name'),
      locale: stringClaim('locale'),
      hd: stringClaim('hd'),
      iat: numberClaim('iat'),
      exp: numberClaim('exp'),
      nbf: numberClaim('nbf'),
    } as TokenPayload & { nbf?: number };

    return this.validateGoogleTokenPayload(payload, clientId);
  }

  private validateGoogleTokenPayload(
    payload: TokenPayload & { nbf?: number | string },
    clientId: string,
  ): TokenPayload {
    const now = Math.floor(Date.now() / 1000);
    const clockSkewSeconds = 300;
    const maxExpirySeconds = 86_400;
    const audience = payload.aud;
    const audienceMatches = Array.isArray(audience)
      ? audience.includes(clientId)
      : audience === clientId;
    const issuedAt = Number(payload.iat);
    const expiresAt = Number(payload.exp);
    const notBefore = payload.nbf === undefined ? undefined : Number(payload.nbf);

    if (
      payload.iss !== 'accounts.google.com' &&
      payload.iss !== 'https://accounts.google.com'
    ) {
      throw new Error('google_claim_invalid_issuer');
    }
    if (!audienceMatches) {
      throw new Error('google_claim_invalid_audience');
    }
    if (payload.azp && payload.azp !== clientId) {
      throw new Error('google_claim_invalid_authorized_party');
    }
    if (!payload.sub) {
      throw new Error('google_claim_missing_subject');
    }
    if (!payload.email || payload.email_verified !== true) {
      throw new Error('google_claim_unverified_email');
    }
    if (!Number.isFinite(issuedAt) || !Number.isFinite(expiresAt)) {
      throw new Error('google_claim_invalid_timestamps');
    }
    if (expiresAt < issuedAt) {
      throw new Error('google_claim_invalid_lifetime');
    }
    if (now < issuedAt - clockSkewSeconds) {
      throw new Error('google_claim_used_too_early');
    }
    if (now > expiresAt + clockSkewSeconds) {
      throw new Error('google_claim_expired');
    }
    if (expiresAt >= now + maxExpirySeconds) {
      throw new Error('google_claim_expiry_too_far');
    }
    if (
      notBefore !== undefined &&
      (!Number.isFinite(notBefore) || now < notBefore - clockSkewSeconds)
    ) {
      throw new Error('google_claim_not_active');
    }

    return {
      ...payload,
      iat: issuedAt,
      exp: expiresAt,
      email_verified: true,
    };
  }

  private async withGoogleVerificationTimeout<T>(
    operation: Promise<T>,
    timeoutMs: number,
  ): Promise<T> {
    let timer: ReturnType<typeof setTimeout>;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new Error('google_primary_timeout')),
        timeoutMs,
      );
    });

    try {
      return await Promise.race([operation, timeout]);
    } finally {
      clearTimeout(timer!);
    }
  }

  private isGoogleVerificationFallbackEligible(error: unknown): boolean {
    return new Set([
      'google_cert_fetch_failed',
      'google_signing_key_missing',
      'google_primary_timeout',
      'google_empty_payload',
    ]).has(this.googleVerificationFailureCode(error));
  }

  /** Map provider errors to bounded codes so credentials can never reach logs. */
  private googleVerificationFailureCode(error: unknown): string {
    if (error instanceof ServiceUnavailableException) {
      return 'google_provider_unavailable';
    }

    const message = error instanceof Error ? error.message : '';
    if (message.startsWith('google_')) return message;
    if (message.includes('Failed to retrieve verification certificates')) {
      return 'google_cert_fetch_failed';
    }
    if (message.includes('No pem found for envelope')) {
      return 'google_signing_key_missing';
    }
    if (
      message.includes('Wrong number of segments') ||
      message.includes("Can't parse token")
    ) {
      return 'google_malformed_token';
    }
    if (message.includes('Invalid token signature')) {
      return 'google_invalid_signature';
    }
    if (message.includes('Wrong recipient')) {
      return 'google_claim_invalid_audience';
    }
    if (message.includes('Invalid issuer')) {
      return 'google_claim_invalid_issuer';
    }
    if (
      message.includes('Token used too early') ||
      message.includes('Token used too late')
    ) {
      return 'google_claim_invalid_time_window';
    }
    if (
      message.includes('issue time') ||
      message.includes('expiration time') ||
      message.includes('iat field') ||
      message.includes('exp field')
    ) {
      return 'google_claim_invalid_timestamps';
    }
    return 'google_verification_error';
  }

  /**
   * Decode a JWT's payload WITHOUT verifying its signature. Used only to enrich
   * diagnostic logs when Google token verification fails — never for auth.
   */
  private decodeJwtClaims(
    jwt: string,
  ): { aud?: string; iss?: string; exp?: number; email?: string } | null {
    try {
      const parts = jwt?.split('.');
      if (!parts || parts.length !== 3) return null;
      return JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    } catch {
      return null;
    }
  }

  async verifyEmail(
    verifyEmailDto: { email: string; otp: string },
    ctx: ConsentRequestContext = {},
  ) {
    const { email, otp } = verifyEmailDto;

    // Find pending registration
    const pendingRegistration = await this.pendingRegistrationsRepository.findOne({
      where: { email },
    });

    if (!pendingRegistration) {
      throw new BadRequestException('No pending registration found for this email');
    }

    // Check if OTP expired
    if (pendingRegistration.otpExpires < new Date()) {
      throw new BadRequestException('OTP has expired. Please register again.');
    }

    // Verify OTP, counting failures. Too many wrong guesses discards the pending
    // registration so the code can't be brute-forced.
    if (pendingRegistration.otp !== otp) {
      pendingRegistration.otpAttempts = (pendingRegistration.otpAttempts ?? 0) + 1;
      if (pendingRegistration.otpAttempts >= this.MAX_OTP_ATTEMPTS) {
        await this.pendingRegistrationsRepository.delete({ email });
        throw new BadRequestException(
          'Too many incorrect attempts. Please register again.',
        );
      }
      await this.pendingRegistrationsRepository.save(pendingRegistration);
      throw new BadRequestException('Invalid OTP');
    }

    // Create the actual user account, carrying over the consent captured at
    // registration. The email is now verified, so an opt-in becomes a confirmed
    // (double) opt-in.
    const now = new Date();
    const wantsMarketing = pendingRegistration.acceptsMarketing === true;
    const user = this.usersRepository.create({
      email: pendingRegistration.email,
      passwordHash: pendingRegistration.passwordHash,
      firstName: pendingRegistration.firstName,
      lastName: pendingRegistration.lastName,
      displayName: `${pendingRegistration.firstName} ${pendingRegistration.lastName}`,
      authProvider: 'email',
      emailVerified: true,
      emailVerifiedAt: now,
      acceptedTerms: true,
      termsAcceptedAt: now,
      termsVersion: pendingRegistration.termsVersion || TERMS_CONSENT_VERSION,
      acceptsMarketing: wantsMarketing,
      marketingConsentAt: wantsMarketing ? now : null,
    });

    await this.usersRepository.save(user);

    // Record the newsletter/marketing opt-in in the proof-of-consent ledger.
    // Best-effort: never let a newsletter write fail account creation.
    if (wantsMarketing) {
      try {
        await this.newsletterService.recordAccountConsent(
          user.email,
          pendingRegistration.language,
          ctx,
        );
      } catch (error) {
        console.error(
          'Failed to record newsletter consent on email verification:',
          error?.message,
        );
      }
    }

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
    pendingRegistration.otpAttempts = 0; // fresh code, reset the failure counter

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
      // Don't reveal to the client whether the email exists. But log the reason
      // server-side so ops can tell why a "Send Reset Code" click produced no
      // email: either there is no account for this address, or it's a Google/
      // social-login account that has no password to reset.
      console.log(
        `[Auth] Password reset skipped — no eligible email/password account (${user ? `authProvider=${user.authProvider}` : 'user not found'})`,
      );
      return { message: 'If an account exists, you will receive reset instructions.' };
    }

    const resetToken = uuidv4(); // Keep token for backward compatibility
    const resetOtp = Math.floor(100000 + Math.random() * 900000).toString();
    const resetExpires = new Date(Date.now() + 600000); // 10 minutes

    user.passwordResetToken = resetToken;
    user.passwordResetOtp = resetOtp;
    user.passwordResetExpires = resetExpires;
    user.passwordResetAttempts = 0; // fresh code, reset the failure counter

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

    if (!user.passwordResetOtp || !user.passwordResetExpires) {
      throw new BadRequestException('Invalid OTP');
    }

    if (user.passwordResetExpires < new Date()) {
      throw new BadRequestException('OTP has expired');
    }

    // Verify OTP, counting failures. Too many wrong guesses invalidate the reset
    // token so the 6-digit code can't be brute-forced into an account takeover.
    if (user.passwordResetOtp !== otp) {
      user.passwordResetAttempts = (user.passwordResetAttempts ?? 0) + 1;
      if (user.passwordResetAttempts >= this.MAX_OTP_ATTEMPTS) {
        user.passwordResetToken = null;
        user.passwordResetOtp = null;
        user.passwordResetExpires = null;
        await this.usersRepository.save(user);
        throw new BadRequestException(
          'Too many incorrect attempts. Please request a new password reset.',
        );
      }
      await this.usersRepository.save(user);
      throw new BadRequestException('Invalid OTP');
    }

    const passwordHash = await bcrypt.hash(password, this.SALT_ROUNDS);

    user.passwordHash = passwordHash;
    user.passwordResetToken = null;
    user.passwordResetOtp = null;
    user.passwordResetExpires = null;
    user.passwordResetAttempts = 0;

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
