import {
  IsString,
  IsEmail,
  IsOptional,
  IsArray,
  ValidateNested,
  IsInt,
  IsNumber,
  Min,
  IsUUID,
  MaxLength,
  IsIn,
  ValidateIf,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

class OrderItemDto {
  @ApiProperty()
  @IsUUID()
  productId: string;

  @ApiProperty()
  @IsInt()
  @Min(1)
  quantity: number;
}

export class CreateOrderDto {
  @ApiProperty({ type: [OrderItemDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => OrderItemDto)
  items: OrderItemDto[];

  // How the order is fulfilled. 'pickup' means collect in store (Cucq, by
  // appointment) with no postage charge; the backend forces shippingCost to 0
  // and snapshots the store address. Defaults to 'delivery' when omitted.
  @ApiPropertyOptional({ enum: ['delivery', 'pickup'], default: 'delivery' })
  @IsOptional()
  @IsIn(['delivery', 'pickup'])
  deliveryMethod?: 'delivery' | 'pickup';

  @ApiProperty()
  @IsString()
  @MaxLength(200)
  shippingFullName: string;

  @ApiProperty()
  @IsEmail()
  shippingEmail: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(20)
  shippingPhone?: string;

  // Address lines are required for delivery but not for pickup — for pickup the
  // backend fills them with the store address, so the client may omit them.
  @ApiProperty()
  @ValidateIf((o) => o.deliveryMethod !== 'pickup')
  @IsString()
  @MaxLength(500)
  shippingAddressLine1: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  shippingAddressLine2?: string;

  @ApiProperty()
  @ValidateIf((o) => o.deliveryMethod !== 'pickup')
  @IsString()
  @MaxLength(100)
  shippingCity: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  shippingState?: string;

  @ApiProperty()
  @ValidateIf((o) => o.deliveryMethod !== 'pickup')
  @IsString()
  @MaxLength(20)
  shippingPostalCode: string;

  @ApiProperty()
  @ValidateIf((o) => o.deliveryMethod !== 'pickup')
  @IsString()
  @MaxLength(2)
  shippingCountry: string;

  // Billing Address (optional – when omitted the shipping address is reused)
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  billingFullName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsEmail()
  billingEmail?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(20)
  billingPhone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  billingAddressLine1?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  billingAddressLine2?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  billingCity?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  billingState?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(20)
  billingPostalCode?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2)
  billingCountry?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  customerNotes?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(50)
  discountCode?: string;

  // Amount of the customer's store-credit balance they wish to apply to this
  // order. The backend clamps this to the available balance and the order
  // total, so over-requesting is safe.
  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  storeCreditAmount?: number;
}

export class UpdateOrderStatusDto {
  @ApiProperty({ enum: ['pending', 'paid', 'processing', 'shipped', 'delivered', 'cancelled', 'refunded'] })
  @IsString()
  status: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  trackingNumber?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  carrier?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  adminNotes?: string;
}
