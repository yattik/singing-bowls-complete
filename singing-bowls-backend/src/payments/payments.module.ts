import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PaymentsService } from './payments.service';
import { PaymentsController } from './payments.controller';
import { Payment } from './entities/payment.entity';
import { Order } from '../orders/entities/order.entity';
import { OrderItem } from '../orders/entities/order-item.entity';
import { Product } from '../products/entities/product.entity';
import { EmailModule } from '../email/email.module';
import { OrdersModule } from '../orders/orders.module';
import { DiscountCodesModule } from '../discount-codes/discount-codes.module';
import { StoreCreditModule } from '../store-credit/store-credit.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Payment, Order, OrderItem, Product]),
    EmailModule,
    OrdersModule,
    DiscountCodesModule,
    StoreCreditModule,
  ],
  controllers: [PaymentsController],
  providers: [PaymentsService],
  exports: [PaymentsService],
})
export class PaymentsModule {}
