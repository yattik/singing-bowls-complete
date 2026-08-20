import { IsEmail, IsOptional, IsUUID } from 'class-validator';

export class RequestRestockDto {
  @IsUUID()
  productId: string;

  // Optional: a signed-in requester's email is resolved server-side from the
  // JWT (see RestockController), so the body only needs to carry it for
  // guests. Still validated as a real email when present.
  @IsOptional()
  @IsEmail()
  email?: string;
}
