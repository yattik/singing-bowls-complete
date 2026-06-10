import {
  IsString,
  IsNumber,
  IsOptional,
  IsUUID,
  Min,
  MaxLength,
} from 'class-validator';

/**
 * Admin issues store credit to a customer — e.g. after a returned bowl.
 */
export class IssueStoreCreditDto {
  @IsUUID()
  userId: string;

  // Positive amount to credit. Two-decimal currency value.
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  amount: number;

  // Optional order this return/refund relates to, for traceability.
  @IsOptional()
  @IsUUID()
  orderId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}
