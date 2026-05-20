import { Controller, Get, Headers } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { FeaturedProductsService } from './featured-products.service';

const SUPPORTED_LANGUAGES = new Set(['en', 'fr', 'de']);

function resolveLanguage(acceptLanguage?: string): string {
  const parsed = acceptLanguage?.split(',')[0]?.split('-')[0]?.trim().toLowerCase();
  if (!parsed || parsed === '*' || !SUPPORTED_LANGUAGES.has(parsed)) {
    return 'en';
  }
  return parsed;
}

@ApiTags('featured-products')
@Controller('featured-products')
export class FeaturedProductsController {
  constructor(
    private readonly featuredProductsService: FeaturedProductsService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Get all featured products' })
  async findAll(@Headers('accept-language') language?: string) {
    const lang = resolveLanguage(language);
    return this.featuredProductsService.findAll(lang);
  }
}
