import { IsString, IsNumber, IsOptional, IsDateString, IsBoolean, Min, Max, MaxLength } from 'class-validator';

export class CreateDiscountCodeDto {
  @IsString()
  @MaxLength(50)
  code: string;

  @IsNumber()
  @Min(1)
  @Max(50)
  percentage: number;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  partnerName?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  minimumOrderAmount?: number;

  @IsOptional()
  @IsNumber()
  @Min(1)
  maxTotalUses?: number;

  @IsOptional()
  @IsNumber()
  @Min(1)
  maxUsesPerCustomer?: number;

  @IsOptional()
  @IsDateString()
  expiresAt?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateDiscountCodeDto {
  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(50)
  percentage?: number;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  partnerName?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  minimumOrderAmount?: number;

  @IsOptional()
  @IsNumber()
  @Min(1)
  maxTotalUses?: number;

  @IsOptional()
  @IsNumber()
  @Min(1)
  maxUsesPerCustomer?: number;

  @IsOptional()
  @IsDateString()
  expiresAt?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class ValidateDiscountCodeDto {
  @IsString()
  @MaxLength(50)
  code: string;

  @IsNumber()
  @Min(0)
  subtotal: number;
}
