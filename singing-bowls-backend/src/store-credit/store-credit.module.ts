import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from '../users/entities/user.entity';
import { StoreCreditTransaction } from './entities/store-credit-transaction.entity';
import { StoreCreditService } from './store-credit.service';
import { StoreCreditController } from './store-credit.controller';

@Module({
  imports: [TypeOrmModule.forFeature([User, StoreCreditTransaction])],
  controllers: [StoreCreditController],
  providers: [StoreCreditService],
  exports: [StoreCreditService],
})
export class StoreCreditModule {}
