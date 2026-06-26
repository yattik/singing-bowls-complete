import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { Repository, Like, Between, MoreThanOrEqual, LessThanOrEqual } from 'typeorm';
import { Product } from './entities/product.entity';
import { ProductTranslation } from './entities/product-translation.entity';
import { GetProductsDto, SearchProductsDto } from './dto/get-products.dto';

@Injectable()
export class ProductsService {
  private readonly mediaBaseUrl: string | undefined;

  constructor(
    @InjectRepository(Product)
    private productsRepository: Repository<Product>,
    @InjectRepository(ProductTranslation)
    private translationsRepository: Repository<ProductTranslation>,
    private configService: ConfigService,
  ) {
    this.mediaBaseUrl = this.configService.get<string>('MEDIA_BASE_URL');
  }

  /**
   * Resolve a media URL. If MEDIA_BASE_URL is set and the URL is a relative
   * seeded path (starts with "assets/Bowls data/"), replace that prefix with
   * the configured base URL. Already-absolute URLs (http/https) are returned as-is.
   */
  private resolveMediaUrl(url: string): string {
    if (!url) return url;

    // Already absolute (e.g. admin-uploaded files on S3)
    if (url.startsWith('http://') || url.startsWith('https://')) {
      return url;
    }

    // If no base URL configured (local dev), return as-is — Angular serves the asset
    if (!this.mediaBaseUrl) {
      return url;
    }

    // Replace the local asset prefix with the remote base URL
    const localPrefix = 'assets/Bowls data/';
    if (url.startsWith(localPrefix)) {
      const relativePath = url.substring(localPrefix.length);
      return `${this.mediaBaseUrl}/${relativePath}`;
    }

    // Any other relative path — just prepend base URL
    return `${this.mediaBaseUrl}/${url}`;
  }

  async findAll(getProductsDto: GetProductsDto, language: string = 'en') {
    const {
      page = 1,
      limit = 20,
      category,
      type,
      chakra,
      minPrice,
      maxPrice,
      minWeight,
      maxWeight,
      inStock,
      featured,
      hasDiscount,
      search,
      sort = 'createdAt',
      order = 'asc',
    } = getProductsDto;

    const queryBuilder = this.productsRepository
      .createQueryBuilder('product')
      .leftJoinAndSelect('product.translations', 'translation')
      .leftJoinAndSelect('product.media', 'media')
      .where('product.isActive = :isActive', { isActive: true })
      .andWhere('product.deletedAt IS NULL')
      .andWhere('translation.language = :language', { language });

    // Filters
    if (category) {
      queryBuilder.andWhere('product.categorySlug = :category', { category });
    }

    if (type) {
      queryBuilder.andWhere('product.typeSlug = :type', { type });
    }

    if (chakra) {
      queryBuilder.andWhere('product.chakra = :chakra', { chakra });
    }

    if (minPrice !== undefined && maxPrice !== undefined) {
      queryBuilder.andWhere('product.price BETWEEN :minPrice AND :maxPrice', {
        minPrice,
        maxPrice,
      });
    } else if (minPrice !== undefined) {
      queryBuilder.andWhere('product.price >= :minPrice', { minPrice });
    } else if (maxPrice !== undefined) {
      queryBuilder.andWhere('product.price <= :maxPrice', { maxPrice });
    }

    if (minWeight !== undefined && maxWeight !== undefined) {
      queryBuilder.andWhere('product.weightKg BETWEEN :minWeight AND :maxWeight', {
        minWeight,
        maxWeight,
      });
    } else if (minWeight !== undefined) {
      queryBuilder.andWhere('product.weightKg >= :minWeight', { minWeight });
    } else if (maxWeight !== undefined) {
      queryBuilder.andWhere('product.weightKg <= :maxWeight', { maxWeight });
    }

    if (inStock === true) {
      queryBuilder.andWhere('product.stockQuantity > 0');
    }

    if (featured === true) {
      queryBuilder.andWhere('product.featured = :featured', { featured: true });
    }

    if (hasDiscount === true) {
      queryBuilder.andWhere('product.originalPrice IS NOT NULL');
      queryBuilder.andWhere('product.originalPrice > product.price');
    }

    if (search) {
      queryBuilder.andWhere(
        '(translation.title ILIKE :search OR translation.description ILIKE :search)',
        { search: `%${search}%` },
      );
    }

    // Sorting
    const sortMap = {
      price: 'product.price',
      title: 'translation.title',
      createdAt: 'product.createdAt',
      weight: 'product.weightKg',
    };

    const sortField = sortMap[sort] || 'product.createdAt';
    queryBuilder.orderBy(sortField, order.toUpperCase() as 'ASC' | 'DESC');

    // Pagination
    const skip = (page - 1) * limit;
    queryBuilder.skip(skip).take(limit);

    const [products, total] = await queryBuilder.getManyAndCount();

    const transformedProducts = products.map((product) =>
      this.transformProduct(product, language),
    );

    return {
      data: transformedProducts,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findOne(idOrSlug: string, language: string = 'en') {
    // Check if the value is a valid UUID format
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idOrSlug);

    const queryBuilder = this.productsRepository
      .createQueryBuilder('product')
      .leftJoinAndSelect('product.translations', 'translation')
      .leftJoinAndSelect('product.media', 'media')
      .where('product.isActive = :isActive', { isActive: true })
      .andWhere('product.deletedAt IS NULL');

    // Use separate conditions based on whether it's a UUID or not
    // Cast UUID to text to avoid type mismatch with VARCHAR columns
    if (isUuid) {
      queryBuilder.andWhere(
        '(CAST(product.id AS TEXT) = :idOrSlug OR product.slug = :idOrSlug OR product.sku = :idOrSlug)',
        { idOrSlug },
      );
    } else {
      queryBuilder.andWhere(
        '(product.slug = :idOrSlug OR product.sku = :idOrSlug)',
        { idOrSlug },
      );
    }

    const product = await queryBuilder.getOne();

    if (!product) {
      throw new NotFoundException('Product not found');
    }

    return this.transformProduct(product, language);
  }

  async findFeatured(limit: number = 10, language: string = 'en') {
    const products = await this.productsRepository
      .createQueryBuilder('product')
      .leftJoinAndSelect('product.translations', 'translation')
      .leftJoinAndSelect('product.media', 'media')
      .where('product.isActive = :isActive', { isActive: true })
      .andWhere('product.featured = :featured', { featured: true })
      .andWhere('product.deletedAt IS NULL')
      .andWhere('translation.language = :language', { language })
      .orderBy('product.createdAt', 'DESC')
      .limit(limit)
      .getMany();

    return products.map((product) => this.transformProduct(product, language));
  }

  async search(searchDto: SearchProductsDto, language: string = 'en') {
    const { q, page = 1, limit = 20 } = searchDto;

    const queryBuilder = this.productsRepository
      .createQueryBuilder('product')
      .leftJoinAndSelect('product.translations', 'translation')
      .leftJoinAndSelect('product.media', 'media')
      .where('product.isActive = :isActive', { isActive: true })
      .andWhere('product.deletedAt IS NULL')
      .andWhere('translation.language = :language', { language })
      .andWhere(
        '(translation.title ILIKE :search OR translation.description ILIKE :search OR product.sku ILIKE :search)',
        { search: `%${q}%` },
      );

    const skip = (page - 1) * limit;
    queryBuilder.skip(skip).take(limit);

    const [products, total] = await queryBuilder.getManyAndCount();

    return {
      data: products.map((product) => this.transformProduct(product, language)),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findByIds(productIds: string[], language: string = 'en') {
    const products = await this.productsRepository
      .createQueryBuilder('product')
      .leftJoinAndSelect('product.translations', 'translation')
      .leftJoinAndSelect('product.media', 'media')
      .where('product.id IN (:...productIds)', { productIds })
      .andWhere('product.isActive = :isActive', { isActive: true })
      .andWhere('product.deletedAt IS NULL')
      .andWhere('translation.language = :language', { language })
      .getMany();

    return products.map((product) => this.transformProduct(product, language));
  }

  async getFilterRanges() {
    const result = await this.productsRepository
      .createQueryBuilder('product')
      .select('MIN(product.price)', 'minPrice')
      .addSelect('MAX(product.price)', 'maxPrice')
      .addSelect('MIN(product.weightKg)', 'minWeight')
      .addSelect('MAX(product.weightKg)', 'maxWeight')
      .where('product.isActive = :isActive', { isActive: true })
      .andWhere('product.deletedAt IS NULL')
      .getRawOne();

    return {
      price: {
        min: result?.minPrice ? parseFloat(result.minPrice) : 0,
        max: result?.maxPrice ? parseFloat(result.maxPrice) : 10000,
      },
      weight: {
        min: result?.minWeight ? parseFloat(result.minWeight) : 0,
        max: result?.maxWeight ? parseFloat(result.maxWeight) : 100,
      },
    };
  }

  private transformProduct(product: Product, language: string) {
    const translation = product.translations?.find((t) => t.language === language) || product.translations?.[0];
    
    const images = product.media
      ?.filter((m) => m.mediaType === 'image')
      .sort((a, b) => a.displayOrder - b.displayOrder)
      .map((m) => this.resolveMediaUrl(m.url)) || [];

    const audio = product.media
      ?.filter((m) => m.mediaType === 'audio')
      .sort((a, b) => a.displayOrder - b.displayOrder)
      .map((m) => this.resolveMediaUrl(m.url)) || [];

    const videos = product.media
      ?.filter((m) => m.mediaType === 'video')
      .sort((a, b) => a.displayOrder - b.displayOrder)
      .map((m) => this.resolveMediaUrl(m.url)) || [];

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
      originalPrice: product.originalPrice ? parseFloat(product.originalPrice.toString()) : null,
      discount: product.originalPrice
        ? Math.round(((parseFloat(product.originalPrice.toString()) - parseFloat(product.price.toString())) / parseFloat(product.originalPrice.toString())) * 100)
        : 0,
      stockQuantity: product.stockQuantity,
      inStock: product.stockQuantity > 0,
      weight: product.weightKg ? parseFloat(product.weightKg.toString()) : null,
      diameter: product.diameterCm,
      metadata: product.metadata,
      featured: product.featured,
      images,
      audio,
      videos,
      primaryImage: images[0] || null,
      createdAt: product.createdAt,
      updatedAt: product.updatedAt,
    };
  }
}
