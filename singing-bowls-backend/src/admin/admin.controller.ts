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
  UseInterceptors,
  UploadedFile,
  BadRequestException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiConsumes } from '@nestjs/swagger';
import { AdminService } from './admin.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AdminGuard } from '../auth/guards/admin.guard';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { StorageService } from '../storage/storage.service';

import { OrdersService } from '../orders/orders.service';
import { UpdateOrderStatusDto } from '../orders/dto/order.dto';

const SUPPORTED_LANGUAGES = new Set(['en', 'fr', 'de']);

// Max upload size (MB), configurable. Generous default to allow product videos.
const MAX_UPLOAD_BYTES =
  (parseInt(process.env.STORAGE_MAX_UPLOAD_MB || '100', 10) || 100) * 1024 * 1024;

/** Shape of a multer file (the fields we use), typed locally to avoid namespace deps. */
interface UploadedMediaFile {
  buffer: Buffer;
  originalname: string;
  mimetype: string;
}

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
    private readonly storageService: StorageService,
  ) {}

  @Get('dashboard')
  @ApiOperation({ summary: 'Get dashboard statistics' })
  async getDashboard() {
    return this.adminService.getDashboardStats();
  }

  @Get('users')
  @ApiOperation({ summary: 'Get all registered users (admin)' })
  async getUsers(
    @Query('page') page: number = 1,
    @Query('limit') limit: number = 20,
    @Query('search') search?: string,
  ) {
    return this.adminService.getUsers(page, limit, search);
  }

  @Get('users/marketing-emails')
  @ApiOperation({
    summary: 'Get all newsletter opt-in emails (admin) for copying into a mail client',
  })
  async getMarketingEmails() {
    return this.adminService.getMarketingEmails();
  }

  @Get('restock-requests')
  @ApiOperation({
    summary: 'List "notify me when back in stock" requests grouped by product (admin)',
  })
  async getRestockRequests() {
    return this.adminService.getRestockRequests();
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

  @Post('media')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES } }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Upload a media file (image/audio/video) to storage' })
  async uploadMedia(@UploadedFile() file: UploadedMediaFile) {
    if (!file) {
      throw new BadRequestException('No file provided (expected form field "file").');
    }
    if (!/^(image|audio|video)\//.test(file.mimetype)) {
      throw new BadRequestException(
        'Unsupported file type. Allowed: image/*, audio/*, video/*.',
      );
    }

    const stored = await this.storageService.upload({
      buffer: file.buffer,
      originalName: file.originalname,
      mimeType: file.mimetype,
    });

    const mediaType = file.mimetype.startsWith('image/')
      ? 'image'
      : file.mimetype.startsWith('audio/')
        ? 'audio'
        : 'video';

    return { url: stored.url, key: stored.key, mediaType };
  }

  @Delete('media')
  @ApiOperation({ summary: 'Delete a previously uploaded media file from storage' })
  async deleteMedia(@Body('url') url: string) {
    if (!url) {
      throw new BadRequestException('Body field "url" is required.');
    }
    // delete() is a no-op for non-managed URLs (seeded assets / external links).
    await this.storageService.delete(url);
    return { success: true };
  }

  @Get('products')
  @ApiOperation({ summary: 'Get all products for admin (includes inactive)' })
  async getAdminProducts(
    @Query('page') page: number = 1,
    @Query('limit') limit: number = 20,
    @Query('search') search?: string,
    @Headers('accept-language') language?: string,
    @Query('category') category?: string,
    @Query('type') type?: string,
  ) {
    const lang = resolveLanguage(language);
    return this.adminService.getAdminProducts(
      page,
      limit,
      search,
      lang,
      category,
      type,
    );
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
