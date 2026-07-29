import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { Repository, Like, Between, MoreThanOrEqual, LessThanOrEqual } from 'typeorm';
import { Product } from './entities/product.entity';
import { ProductTranslation } from './entities/product-translation.entity';
import { GetProductsDto, SearchProductsDto } from './dto/get-products.dto';
import { resolveMediaUrl as resolveMediaUrlShared } from '../common/media-url.util';
import {
  CATEGORY_LISTING_EXCLUDED_TYPES,
  CategorySlug,
} from './taxonomy.constants';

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
   * Resolve a media URL via the shared resolver (single source of truth).
   */
  private resolveMediaUrl(url: string): string {
    return resolveMediaUrlShared(url, this.mediaBaseUrl);
  }

  /**
   * Load the full product graph (all translations + media) for a set of IDs,
   * preserving the order of the provided `ids` array.
   *
   * IMPORTANT: translations are loaded for ALL languages here (no language
   * filter). Selecting the right language — with a fallback — is done in
   * `transformProduct`. This guarantees a product is never dropped from a
   * listing just because it lacks a translation for the requested language.
   */
  private async loadProductsWithRelations(ids: string[]): Promise<Product[]> {
    if (!ids.length) {
      return [];
    }

    const products = await this.productsRepository
      .createQueryBuilder('product')
      .leftJoinAndSelect('product.translations', 'translation')
      .leftJoinAndSelect('product.media', 'media')
      .where('product.id IN (:...ids)', { ids })
      .getMany();

    // Preserve the ordering resolved by the paginated/id query above.
    const orderById = new Map(ids.map((id, index) => [id, index]));
    return products.sort(
      (a, b) => (orderById.get(a.id) ?? 0) - (orderById.get(b.id) ?? 0),
    );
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

    // Step 1 — resolve which products (and how many) match, with filtering,
    // sorting and pagination.
    //
    // The translation table is LEFT JOINed (not selected) for the requested
    // language ONLY so we can search/sort by localized title. Because the
    // language predicate lives in the JOIN's ON clause (not a WHERE), products
    // without that translation are still returned — they simply have a NULL
    // localized title for sorting purposes. This is what fixes the bug where
    // English users saw fewer products than French users.
    const idQuery = this.productsRepository
      .createQueryBuilder('product')
      .leftJoin(
        'product.translations',
        'translation',
        'translation.language = :language',
        { language },
      )
      .where('product.isActive = :isActive', { isActive: true })
      .andWhere('product.deletedAt IS NULL');

    // Filters
    if (category) {
      idQuery.andWhere('product.categorySlug = :category', { category });

      // "All in category" listings hide a few sub-categories (e.g. bowl accessories
      // under `bowls`) so the mixed listing only shows the category's main products.
      // Asking for the sub-category explicitly (`type=accessories`) still returns them.
      const excludedTypes =
        CATEGORY_LISTING_EXCLUDED_TYPES[category as CategorySlug];
      if (!type && excludedTypes?.length) {
        idQuery.andWhere('product.typeSlug NOT IN (:...excludedTypes)', {
          excludedTypes,
        });
      }
    }

    if (type) {
      idQuery.andWhere('product.typeSlug = :type', { type });
    }

    if (chakra) {
      idQuery.andWhere('product.chakra = :chakra', { chakra });
    }

    if (minPrice !== undefined && maxPrice !== undefined) {
      idQuery.andWhere('product.price BETWEEN :minPrice AND :maxPrice', {
        minPrice,
        maxPrice,
      });
    } else if (minPrice !== undefined) {
      idQuery.andWhere('product.price >= :minPrice', { minPrice });
    } else if (maxPrice !== undefined) {
      idQuery.andWhere('product.price <= :maxPrice', { maxPrice });
    }

    if (minWeight !== undefined && maxWeight !== undefined) {
      idQuery.andWhere('product.weightKg BETWEEN :minWeight AND :maxWeight', {
        minWeight,
        maxWeight,
      });
    } else if (minWeight !== undefined) {
      idQuery.andWhere('product.weightKg >= :minWeight', { minWeight });
    } else if (maxWeight !== undefined) {
      idQuery.andWhere('product.weightKg <= :maxWeight', { maxWeight });
    }

    if (inStock === true) {
      idQuery.andWhere('product.stockQuantity > 0');
    }

    if (featured === true) {
      idQuery.andWhere('product.featured = :featured', { featured: true });
    }

    if (hasDiscount === true) {
      idQuery.andWhere('product.originalPrice IS NOT NULL');
      idQuery.andWhere('product.originalPrice > product.price');
    }

    if (search) {
      // Search across ALL languages (not just the requested one) so a product
      // is found by its title/description in any language it is translated into
      // (e.g. a French-only product still surfaces for an English visitor).
      // A correlated EXISTS keeps this a single row per product, so pagination
      // and the total count stay correct.
      idQuery.andWhere(
        (qb) => {
          const sub = qb
            .subQuery()
            .select('1')
            .from(ProductTranslation, 'pt')
            .where('pt.productId = product.id')
            .andWhere('(pt.title ILIKE :search OR pt.description ILIKE :search)')
            .getQuery();
          return `EXISTS ${sub}`;
        },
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
    idQuery.orderBy(sortField, order.toUpperCase() as 'ASC' | 'DESC');

    // Pagination
    const skip = (page - 1) * limit;
    idQuery.skip(skip).take(limit);

    const [pageProducts, total] = await idQuery.getManyAndCount();

    // Step 2 — hydrate the page with all translations + media (order preserved).
    const products = await this.loadProductsWithRelations(
      pageProducts.map((p) => p.id),
    );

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
    // Resolve the featured product IDs first (ordered), then hydrate with all
    // translations + media. Using `.take()` (not `.limit()`) ensures the limit
    // is applied per-product, and loading translations separately means a
    // product missing the requested language's translation is still returned.
    const featured = await this.productsRepository
      .createQueryBuilder('product')
      .where('product.isActive = :isActive', { isActive: true })
      .andWhere('product.featured = :featured', { featured: true })
      .andWhere('product.deletedAt IS NULL')
      .orderBy('product.createdAt', 'DESC')
      .take(limit)
      .getMany();

    const products = await this.loadProductsWithRelations(
      featured.map((p) => p.id),
    );

    return products.map((product) => this.transformProduct(product, language));
  }

  async search(searchDto: SearchProductsDto, language: string = 'en') {
    const { q, page = 1, limit = 20 } = searchDto;

    // Step 1 — resolve matching product IDs + total. Match against the SKU or
    // the title/description in ANY language (via a correlated EXISTS), so a
    // product translated only into French still surfaces for an English
    // visitor. EXISTS yields one row per product, keeping the count correct.
    const idQuery = this.productsRepository
      .createQueryBuilder('product')
      .where('product.isActive = :isActive', { isActive: true })
      .andWhere('product.deletedAt IS NULL')
      .andWhere(
        (qb) => {
          const sub = qb
            .subQuery()
            .select('1')
            .from(ProductTranslation, 'pt')
            .where('pt.productId = product.id')
            .andWhere('(pt.title ILIKE :search OR pt.description ILIKE :search)')
            .getQuery();
          return `(product.sku ILIKE :search OR EXISTS ${sub})`;
        },
        { search: `%${q}%` },
      );

    const skip = (page - 1) * limit;
    idQuery.skip(skip).take(limit);

    const [pageProducts, total] = await idQuery.getManyAndCount();

    // Step 2 — hydrate with all translations + media (order preserved).
    const products = await this.loadProductsWithRelations(
      pageProducts.map((p) => p.id),
    );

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
    if (!productIds || productIds.length === 0) {
      return [];
    }

    // Load all translations (no language filter) so cart/bulk lookups never
    // drop a product that lacks the requested language's translation.
    const products = await this.productsRepository
      .createQueryBuilder('product')
      .leftJoinAndSelect('product.translations', 'translation')
      .leftJoinAndSelect('product.media', 'media')
      .where('product.id IN (:...productIds)', { productIds })
      .andWhere('product.isActive = :isActive', { isActive: true })
      .andWhere('product.deletedAt IS NULL')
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
    // Pick the requested language, then fall back to English, then to any
    // available translation. Never assume the requested language exists —
    // products may only be translated into a subset of languages.
    const translations = product.translations ?? [];
    const translation =
      translations.find((t) => t.language === language) ||
      translations.find((t) => t.language === 'en') ||
      translations[0];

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
