import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { RestockService } from './restock.service';
import { RestockController } from './restock.controller';
import { RestockRequest } from './entities/restock-request.entity';
import { Product } from '../products/entities/product.entity';
import { EmailModule } from '../email/email.module';

@Module({
  imports: [TypeOrmModule.forFeature([RestockRequest, Product]), EmailModule],
  controllers: [RestockController],
  providers: [RestockService],
  exports: [RestockService],
})
export class RestockModule {}
