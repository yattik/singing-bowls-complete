import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { FeaturedProduct } from './entities/featured-product.entity';
import { resolveMediaUrl } from '../common/media-url.util';

@Injectable()
export class FeaturedProductsService {
  private readonly mediaBaseUrl: string | undefined;

  constructor(
    @InjectRepository(FeaturedProduct)
    private readonly featuredRepo: Repository<FeaturedProduct>,
    private readonly configService: ConfigService,
  ) {
    this.mediaBaseUrl = this.configService.get<string>('MEDIA_BASE_URL');
  }

  /**
   * Get all active featured products, ordered by displayOrder,
   * with full product data (translations + media) for a given language.
   */
  async findAll(language: string = 'en') {
    // NOTE: do NOT filter the translations join by language here. Adding a
    // WHERE on a leftJoinAndSelect'd relation turns it into an INNER JOIN, which
    // would drop featured products whose product has no translation for the
    // requested language. Load all translations and let transformProduct pick
    // the language (with fallback) instead.
    const featuredItems = await this.featuredRepo
      .createQueryBuilder('fp')
      .leftJoinAndSelect('fp.product', 'product')
      .leftJoinAndSelect('product.translations', 'translation')
      .leftJoinAndSelect('product.media', 'media')
      .where('fp.isActive = :isActive', { isActive: true })
      .andWhere('product.isActive = :productActive', { productActive: true })
      .andWhere('product.deletedAt IS NULL')
      .orderBy('fp.displayOrder', 'ASC')
      .getMany();

    return featuredItems.map((fp) => this.transformProduct(fp.product, language));
  }

  /**
   * Transform a Product entity into a clean API response,
   * identical to the shape returned by ProductsService.transformProduct
   */
  private transformProduct(product: any, language: string) {
    // Fallback order: requested language -> English -> first available, so a
    // product without the requested translation still shows a title rather than
    // being blank (and is never dropped from the list).
    const translations = product.translations ?? [];
    const translation =
      translations.find((t: any) => t.language === language) ||
      translations.find((t: any) => t.language === 'en') ||
      translations[0];

    const images =
      product.media
        ?.filter((m: any) => m.mediaType === 'image')
        .sort((a: any, b: any) => a.displayOrder - b.displayOrder)
        .map((m: any) => resolveMediaUrl(m.url, this.mediaBaseUrl)) || [];

    const audio =
      product.media
        ?.filter((m: any) => m.mediaType === 'audio')
        .sort((a: any, b: any) => a.displayOrder - b.displayOrder)
        .map((m: any) => resolveMediaUrl(m.url, this.mediaBaseUrl)) || [];

    const videos =
      product.media
        ?.filter((m: any) => m.mediaType === 'video')
        .sort((a: any, b: any) => a.displayOrder - b.displayOrder)
        .map((m: any) => resolveMediaUrl(m.url, this.mediaBaseUrl)) || [];

    return {
      id: product.id,
      sku: product.sku,
      slug: product.slug,
      category: product.categorySlug,
      type: product.typeSlug,
      chakra: product.chakra,
      title: translation?.title || '',
      description: translation?.description || '',
      shortDescription: translation?.shortDescription || '',
      price: parseFloat(product.price.toString()),
      originalPrice: product.originalPrice
        ? parseFloat(product.originalPrice.toString())
        : null,
      discount: product.originalPrice
        ? Math.round(
            ((parseFloat(product.originalPrice.toString()) -
              parseFloat(product.price.toString())) /
              parseFloat(product.originalPrice.toString())) *
              100,
          )
        : 0,
      stockQuantity: product.stockQuantity,
      inStock: product.stockQuantity > 0,
      weight: product.weightKg
        ? parseFloat(product.weightKg.toString())
        : null,
      diameter: product.diameterCm,
      metadata: product.metadata,
      featured: true,
      images,
      audio,
      videos,
      primaryImage: images[0] || null,
      createdAt: product.createdAt,
      updatedAt: product.updatedAt,
    };
  }
}
