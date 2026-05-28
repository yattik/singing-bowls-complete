import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Query,
  Param,
  Body,
  Headers,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { AdminService } from './admin.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AdminGuard } from '../auth/guards/admin.guard';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';

import { OrdersService } from '../orders/orders.service';
import { UpdateOrderStatusDto } from '../orders/dto/order.dto';

const SUPPORTED_LANGUAGES = new Set(['en', 'fr', 'de']);

function resolveLanguage(acceptLanguage?: string): string {
  const parsed = acceptLanguage?.split(',')[0]?.split('-')[0]?.trim().toLowerCase();
  if (!parsed || parsed === '*' || !SUPPORTED_LANGUAGES.has(parsed)) {
    return 'en';
  }
  return parsed;
}

@ApiTags('admin')
@Controller('admin')
@UseGuards(JwtAuthGuard, AdminGuard)
@ApiBearerAuth()
export class AdminController {
  constructor(
    private readonly adminService: AdminService,
    private readonly ordersService: OrdersService,
  ) {}

  @Get('dashboard')
  @ApiOperation({ summary: 'Get dashboard statistics' })
  async getDashboard() {
    return this.adminService.getDashboardStats();
  }

  @Get('orders')
  @ApiOperation({ summary: 'Get all orders (admin)' })
  async getAllOrders(
    @Query('page') page: number = 1,
    @Query('limit') limit: number = 20,
    @Query('status') status?: string,
    @Query('search') search?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
  ) {
    return this.adminService.getAllOrders(page, limit, status, search, dateFrom, dateTo);
  }

  @Get('orders/:id')
  @ApiOperation({ summary: 'Get single order details (admin)' })
  async getOrder(@Param('id') id: string) {
    return this.adminService.getOrderDetail(id);
  }

  @Patch('orders/:id/status')
  @ApiOperation({ summary: 'Update order status (admin)' })
  async updateOrderStatus(
    @Param('id') id: string,
    @Body() dto: UpdateOrderStatusDto,
  ) {
    return this.ordersService.updateStatus(id, dto);
  }

  // ─── Product Management ─────────────────────────────────

  @Get('products')
  @ApiOperation({ summary: 'Get all products for admin (includes inactive)' })
  async getAdminProducts(
    @Query('page') page: number = 1,
    @Query('limit') limit: number = 20,
    @Query('search') search?: string,
    @Headers('accept-language') language?: string,
  ) {
    const lang = resolveLanguage(language);
    return this.adminService.getAdminProducts(page, limit, search, lang);
  }

  @Get('products/:id')
  @ApiOperation({ summary: 'Get a single product for admin editing' })
  async getAdminProduct(
    @Param('id') id: string,
    @Headers('accept-language') language?: string,
  ) {
    const lang = resolveLanguage(language);
    return this.adminService.getAdminProduct(id, lang);
  }

  @Post('products')
  @ApiOperation({ summary: 'Create a new product' })
  async createProduct(@Body() dto: CreateProductDto) {
    return this.adminService.createProduct(dto);
  }

  @Patch('products/:id')
  @ApiOperation({ summary: 'Update a product' })
  async updateProduct(
    @Param('id') id: string,
    @Body() dto: UpdateProductDto,
  ) {
    return this.adminService.updateProduct(id, dto);
  }

  @Delete('products/:id')
  @ApiOperation({ summary: 'Delete a product (soft delete)' })
  async deleteProduct(@Param('id') id: string) {
    return this.adminService.deleteProduct(id);
  }

  @Patch('products/:id/toggle-featured')
  @ApiOperation({ summary: 'Toggle product featured status' })
  async toggleFeatured(@Param('id') id: string) {
    return this.adminService.toggleFeatured(id);
  }

  @Patch('products/:id/toggle-active')
  @ApiOperation({ summary: 'Toggle product active status' })
  async toggleActive(@Param('id') id: string) {
    return this.adminService.toggleActive(id);
  }
}
