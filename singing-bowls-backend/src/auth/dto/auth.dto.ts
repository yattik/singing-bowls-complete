import {
  IsEmail,
  IsString,
  MinLength,
  MaxLength,
  Matches,
  IsNotEmpty,
} from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class RegisterDto {
  @ApiProperty({ example: 'user@example.com' })
  @IsEmail()
  email: string;

  @ApiProperty({ example: 'SecurePass123!' })
  @IsString()
  @MinLength(8)
  @Matches(
    // Require at least one lowercase letter, one uppercase letter and one digit,
    // but allow ANY other characters (e.g. the hyphens in Apple Keychain
    // passwords like "sikjek-Kutdew-haxdy1"). The old trailing character class
    // [a-zA-Z\d@$!%*?&] rejected otherwise-valid passwords containing "-".
    /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/,
    {
      message:
        'Password must contain at least 1 uppercase letter, 1 lowercase letter, and 1 number',
    },
  )
  password: string;

  @ApiProperty({ example: 'SecurePass123!' })
  @IsString()
  confirmPassword: string;

  @ApiProperty({ example: 'John' })
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  firstName: string;

  @ApiProperty({ example: 'Doe' })
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  lastName: string;

  @ApiProperty({ description: 'reCAPTCHA token from the client' })
  @IsString()
  @IsNotEmpty({ message: 'CAPTCHA verification is required' })
  captchaToken: string;
}

export class LoginDto {
  @ApiProperty({ example: 'user@example.com' })
  @IsEmail()
  email: string;

  @ApiProperty({ example: 'SecurePass123!' })
  @IsString()
  password: string;
}

export class GoogleAuthDto {
  @ApiProperty()
  @IsString()
  idToken: string;
}

export class RefreshTokenDto {
  @ApiProperty()
  @IsString()
  refreshToken: string;
}

export class ForgotPasswordDto {
  @ApiProperty({ example: 'user@example.com' })
  @IsEmail()
  email: string;
}

export class ResetPasswordDto {
  @ApiProperty({ example: 'user@example.com' })
  @IsEmail()
  email: string;

  @ApiProperty({ example: '123456' })
  @IsString()
  @MinLength(6)
  @MaxLength(6)
  @Matches(/^[0-9]{6}$/, {
    message: 'OTP must be a 6-digit number',
  })
  otp: string;

  @ApiProperty()
  @IsString()
  @MinLength(8)
  @Matches(
    // Require at least one lowercase letter, one uppercase letter and one digit,
    // but allow ANY other characters (e.g. the hyphens in Apple Keychain
    // passwords like "sikjek-Kutdew-haxdy1"). The old trailing character class
    // [a-zA-Z\d@$!%*?&] rejected otherwise-valid passwords containing "-".
    /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/,
    {
      message:
        'Password must contain at least 1 uppercase letter, 1 lowercase letter, and 1 number',
    },
  )
  password: string;

  @ApiProperty()
  @IsString()
  confirmPassword: string;
}

export class VerifyEmailDto {
  @ApiProperty({ example: 'user@example.com' })
  @IsEmail()
  email: string;

  @ApiProperty({ example: '123456' })
  @IsString()
  @MinLength(6)
  @MaxLength(6)
  @Matches(/^[0-9]{6}$/, {
    message: 'OTP must be a 6-digit number',
  })
  otp: string;
}

export class ResendOtpDto {
  @ApiProperty({ example: 'user@example.com' })
  @IsEmail()
  email: string;
}
