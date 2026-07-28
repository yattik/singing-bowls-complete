import {
  IsString,
  IsNumber,
  IsOptional,
  IsBoolean,
  IsEnum,
  IsArray,
  ValidateNested,
  Min,
  MaxLength,
  IsIn,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  CATEGORY_SLUGS,
  TYPE_SLUGS,
} from '../../products/taxonomy.constants';

export class ProductTranslationDto {
  @ApiProperty()
  @IsString()
  @MaxLength(2)
  language: string;

  @ApiProperty()
  @IsString()
  @MaxLength(500)
  title: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  shortDescription?: string;
}

export class ProductMediaDto {
  @ApiProperty({ enum: ['image', 'audio', 'video'] })
  @IsEnum(['image', 'audio', 'video'])
  mediaType: string;

  @ApiProperty()
  @IsString()
  @MaxLength(1000)
  url: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  altText?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  displayOrder?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isPrimary?: boolean;
}

export class CreateProductDto {
  @ApiProperty()
  @IsString()
  @MaxLength(100)
  sku: string;

  @ApiProperty()
  @IsString()
  @MaxLength(255)
  slug: string;

  @ApiProperty({ enum: CATEGORY_SLUGS })
  @IsString()
  @MaxLength(100)
  @IsIn(CATEGORY_SLUGS as readonly string[])
  categorySlug: string;

  @ApiProperty({ enum: TYPE_SLUGS })
  @IsString()
  @MaxLength(100)
  @IsIn(TYPE_SLUGS)
  typeSlug: string;

  @ApiPropertyOptional({
    enum: ['root', 'sacral', 'solar', 'heart', 'throat', 'third', 'crown'],
  })
  @IsOptional()
  @IsEnum(['root', 'sacral', 'solar', 'heart', 'throat', 'third', 'crown'])
  chakra?: string;

  @ApiProperty()
  @IsNumber()
  @Min(0)
  @Type(() => Number)
  price: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Type(() => Number)
  originalPrice?: number;

  @ApiProperty()
  @IsNumber()
  @Min(0)
  @Type(() => Number)
  stockQuantity: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Type(() => Number)
  weightKg?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  diameterCm?: number;

  @ApiPropertyOptional()
  @IsOptional()
  metadata?: Record<string, any>;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  featured?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiProperty({ type: [ProductTranslationDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ProductTranslationDto)
  translations: ProductTranslationDto[];

  @ApiPropertyOptional({ type: [ProductMediaDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ProductMediaDto)
  media?: ProductMediaDto[];
}
