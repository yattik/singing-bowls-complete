import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DiscountCode } from './entities/discount-code.entity';
import { DiscountCodeUsage } from './entities/discount-code-usage.entity';
import { DiscountCodesService } from './discount-codes.service';
import { DiscountCodesController } from './discount-codes.controller';

@Module({
  imports: [TypeOrmModule.forFeature([DiscountCode, DiscountCodeUsage])],
  controllers: [DiscountCodesController],
  providers: [DiscountCodesService],
  exports: [DiscountCodesService],
})
export class DiscountCodesModule {}
