import {
  Controller,
  Get,
  Query,
  Param,
  Headers,
  Post,
  Body,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiQuery } from '@nestjs/swagger';
import { ProductsService } from './products.service';
import { GetProductsDto, SearchProductsDto } from './dto/get-products.dto';

@ApiTags('products')
@Controller('products')
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  @Get()
  @ApiOperation({ summary: 'Get all products with filtering and pagination' })
  async findAll(
    @Query() getProductsDto: GetProductsDto,
    @Headers('accept-language') language?: string,
  ) {
    const parsed = language?.split(',')[0]?.split('-')[0]?.trim();
    const lang = parsed && parsed !== '*' ? parsed : 'en';
    return this.productsService.findAll(getProductsDto, lang);
  }

  @Get('filter-ranges')
  @ApiOperation({ summary: 'Get min/max values for price and weight filters' })
  async getFilterRanges() {
    return this.productsService.getFilterRanges();
  }

  @Get('featured')
  @ApiOperation({ summary: 'Get featured products' })
  @ApiQuery({ name: 'limit', required: false })
  async findFeatured(
    @Query('limit') limit: number = 10,
    @Headers('accept-language') language?: string,
  ) {
    const parsed = language?.split(',')[0]?.split('-')[0]?.trim();
    const lang = parsed && parsed !== '*' ? parsed : 'en';
    return this.productsService.findFeatured(limit, lang);
  }

  @Get('search')
  @ApiOperation({ summary: 'Search products' })
  async search(
    @Query() searchDto: SearchProductsDto,
    @Headers('accept-language') language?: string,
  ) {
    const parsed = language?.split(',')[0]?.split('-')[0]?.trim();
    const lang = parsed && parsed !== '*' ? parsed : 'en';
    return this.productsService.search(searchDto, lang);
  }

  @Post('bulk')
  @ApiOperation({ summary: 'Get multiple products by IDs' })
  async findByIds(
    @Body() body: { productIds: string[] },
    @Headers('accept-language') language?: string,
  ) {
    const parsed = language?.split(',')[0]?.split('-')[0]?.trim();
    const lang = parsed && parsed !== '*' ? parsed : 'en';
    return this.productsService.findByIds(body.productIds, lang);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get product by ID or slug' })
  async findOne(
    @Param('id') id: string,
    @Headers('accept-language') language?: string,
  ) {
    const parsed = language?.split(',')[0]?.split('-')[0]?.trim();
    const lang = parsed && parsed !== '*' ? parsed : 'en';
    return this.productsService.findOne(id, lang);
  }
}
