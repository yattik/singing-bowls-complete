import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AdminService } from './admin.service';
import { AdminController } from './admin.controller';
import { AdminBootstrapService } from './admin-bootstrap.service';
import { Order } from '../orders/entities/order.entity';
import { Product } from '../products/entities/product.entity';
import { ProductTranslation } from '../products/entities/product-translation.entity';
import { ProductMedia } from '../products/entities/product-media.entity';
import { FeaturedProduct } from '../featured-products/entities/featured-product.entity';
import { User } from '../users/entities/user.entity';
import { RestockRequest } from '../restock/entities/restock-request.entity';
import { OrdersModule } from '../orders/orders.module';
import { StorageModule } from '../storage/storage.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Order,
      Product,
      ProductTranslation,
      ProductMedia,
      FeaturedProduct,
      User,
      RestockRequest,
    ]),
    OrdersModule,
    StorageModule,
  ],
  controllers: [AdminController],
  providers: [AdminService, AdminBootstrapService],
})
export class AdminModule {}
