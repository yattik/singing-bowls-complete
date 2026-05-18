import { Controller, Get, Headers } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { FeaturedProductsService } from './featured-products.service';

@ApiTags('featured-products')
@Controller('featured-products')
export class FeaturedProductsController {
  constructor(
    private readonly featuredProductsService: FeaturedProductsService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Get all featured products' })
  async findAll(@Headers('accept-language') language?: string) {
    const parsed = language?.split(',')[0]?.split('-')[0]?.trim();
    const lang = parsed && parsed !== '*' ? parsed : 'en';
    return this.featuredProductsService.findAll(lang);
  }
}
