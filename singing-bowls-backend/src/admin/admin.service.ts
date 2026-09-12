import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Between } from 'typeorm';
import { Order } from '../orders/entities/order.entity';
import { Product } from '../products/entities/product.entity';
import { ProductTranslation } from '../products/entities/product-translation.entity';
import { ProductMedia } from '../products/entities/product-media.entity';
import { FeaturedProduct } from '../featured-products/entities/featured-product.entity';
import { User } from '../users/entities/user.entity';
import { RestockRequest } from '../restock/entities/restock-request.entity';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { resolveMediaUrl as resolveMediaUrlShared } from '../common/media-url.util';
import { StorageService } from '../storage/storage.service';
import {
  CATEGORY_GROUPS,
  isValidTaxonomyPair,
} from '../products/taxonomy.constants';

/** One product's worth of "notify me when back in stock" demand (see `getRestockRequests`). */
export interface AdminRestockRequestGroup {
  productId: string;
  sku: string | null;
  title: string;
  stockQuantity: number | null;
  isActive: boolean | null;
  waiters: number;
  totalRequests: number;
  latestRequestAt: Date;
  requests: Array<{
    email: string;
    userId: string | null;
    requestCount: number;
    lastNotificationSent: boolean;
    createdAt: Date;
    updatedAt: Date;
  }>;
}

@Injectable()
export class AdminService {
  private readonly mediaBaseUrl: string | undefined;

  constructor(
    @InjectRepository(Order)
    private ordersRepository: Repository<Order>,
    @InjectRepository(Product)
    private productsRepository: Repository<Product>,
    @InjectRepository(ProductTranslation)
    private translationsRepository: Repository<ProductTranslation>,
    @InjectRepository(ProductMedia)
    private mediaRepository: Repository<ProductMedia>,
    @InjectRepository(FeaturedProduct)
    private featuredProductsRepository: Repository<FeaturedProduct>,
    @InjectRepository(User)
    private usersRepository: Repository<User>,
    @InjectRepository(RestockRequest)
    private restockRequestsRepository: Repository<RestockRequest>,
    private configService: ConfigService,
    private readonly storageService: StorageService,
  ) {
    this.mediaBaseUrl = this.configService.get<string>('MEDIA_BASE_URL');
  }

  /**
   * Delete storage files for media URLs that were removed from a product, but ONLY
   * when they are app-managed uploads AND no other product still references them.
   * Seeded/curated assets and external URLs are never touched. Best-effort: storage
   * delete failures are swallowed so they can't break the product save.
   */
  private async cleanupRemovedMedia(removedUrls: string[]): Promise<void> {
    for (const url of removedUrls) {
      if (!url || !this.storageService.isManaged(url)) continue;
      const stillReferenced = await this.mediaRepository.count({ where: { url } });
      if (stillReferenced > 0) continue;
      await this.storageService.delete(url).catch(() => undefined);
    }
  }

  /**
   * Resolve a media URL for display via the shared resolver, so the admin shows
   * the same S3 images as the storefront (single source of truth).
   */
  private resolveMediaUrl(url: string): string {
    return resolveMediaUrlShared(url, this.mediaBaseUrl);
  }

  async getDashboardStats() {
    const today = new Date();
    const thirtyDaysAgo = new Date(today.getTime() - 30 * 24 * 60 * 60 * 1000);

    const [
      totalOrders,
      totalRevenue,
      recentOrders,
      totalProducts,
      lowStockProducts,
      totalUsers,
      recentUsers,
    ] = await Promise.all([
      this.ordersRepository.count(),
      this.ordersRepository
        .createQueryBuilder('order')
        .select('SUM(order.total)', 'sum')
        .where('order.status IN (:...statuses)', {
          statuses: ['paid', 'processing', 'shipped', 'delivered'],
        })
        .getRawOne(),
      this.ordersRepository.count({
        where: {
          createdAt: Between(thirtyDaysAgo, today),
        },
      }),
      this.productsRepository.count({ where: { isActive: true } }),
      this.productsRepository.count({
        where: { stockQuantity: 5, isActive: true },
      }),
      this.usersRepository.count(),
      this.usersRepository.count({
        where: {
          createdAt: Between(thirtyDaysAgo, today),
        },
      }),
    ]);

    return {
      orders: {
        total: totalOrders,
        recent: recentOrders,
      },
      revenue: {
        total: parseFloat(totalRevenue.sum || '0'),
      },
      products: {
        total: totalProducts,
        lowStock: lowStockProducts,
      },
      users: {
        total: totalUsers,
        recent: recentUsers,
      },
    };
  }

  /**
   * Paginated, searchable list of registered users for the admin panel.
   * Explicitly selects only non-sensitive columns (never passwordHash / OTP /
   * reset tokens) so no secret can leak regardless of serialization.
   */
  async getUsers(page: number = 1, limit: number = 20, search?: string) {
    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.min(100, Math.max(1, Number(limit) || 20));

    const query = this.usersRepository
      .createQueryBuilder('user')
      .select([
        'user.id',
        'user.email',
        'user.firstName',
        'user.lastName',
        'user.displayName',
        'user.authProvider',
        'user.emailVerified',
        'user.isAdmin',
        'user.acceptedTerms',
        'user.termsAcceptedAt',
        'user.acceptsMarketing',
        'user.marketingConsentAt',
        'user.storeCreditBalance',
        'user.lastLoginAt',
        'user.createdAt',
      ])
      .orderBy('user.createdAt', 'DESC');

    if (search && search.trim()) {
      query.andWhere(
        '(user.email ILIKE :search OR user.firstName ILIKE :search OR user.lastName ILIKE :search OR user.displayName ILIKE :search)',
        { search: `%${search.trim()}%` },
      );
    }

    query.skip((pageNum - 1) * limitNum).take(limitNum);

    const [users, total] = await query.getManyAndCount();

    return {
      data: users.map((u) => ({
        ...u,
        // decimal columns come back as strings from pg — expose a number.
        storeCreditBalance: Number(u.storeCreditBalance) || 0,
      })),
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        totalPages: Math.ceil(total / limitNum),
      },
    };
  }

  /**
   * All email addresses of users who opted in to marketing (newsletter = yes),
   * for the admin to copy and email personally. Soft-deleted users are excluded
   * by TypeORM automatically. Returns lowercase-deduplicated addresses newest
   * first, plus the count.
   */
  async getMarketingEmails() {
    const rows = await this.usersRepository.find({
      where: { acceptsMarketing: true },
      select: ['email'],
      order: { createdAt: 'DESC' },
    });

    const seen = new Set<string>();
    const emails: string[] = [];
    for (const row of rows) {
      const email = (row.email || '').trim();
      const key = email.toLowerCase();
      if (email && !seen.has(key)) {
        seen.add(key);
        emails.push(email);
      }
    }

    return { count: emails.length, emails };
  }

  /**
   * "Notify me when back in stock" demand for the admin panel. We deliberately do
   * NOT email customers automatically when stock returns — this surfaces the logged
   * requests so the admin can act on them (e.g. copy the emails and reach out).
   * Rows are grouped by product (one card per product) with the waiter count, total
   * clicks, latest request time, and the individual waiter emails. Ordered by most
   * recent demand first. Products soft-deleted since the request are tolerated (their
   * relation loads null) and shown as "(deleted product)".
   */
  async getRestockRequests() {
    const rows = await this.restockRequestsRepository.find({
      relations: ['product', 'product.translations'],
      order: { updatedAt: 'DESC' },
    });

    const groups = new Map<string, AdminRestockRequestGroup>();
    for (const row of rows) {
      const product = row.product;
      let group = groups.get(row.productId);
      if (!group) {
        const title =
          product?.translations?.find((t) => t.language === 'en')?.title ||
          product?.translations?.[0]?.title ||
          product?.sku ||
          '(deleted product)';
        group = {
          productId: row.productId,
          sku: product?.sku ?? null,
          title,
          stockQuantity: product?.stockQuantity ?? null,
          isActive: product?.isActive ?? null,
          waiters: 0,
          totalRequests: 0,
          latestRequestAt: row.updatedAt,
          requests: [],
        };
        groups.set(row.productId, group);
      }
      group.waiters += 1;
      group.totalRequests += row.requestCount;
      if (row.updatedAt > group.latestRequestAt) {
        group.latestRequestAt = row.updatedAt;
      }
      group.requests.push({
        email: row.email,
        userId: row.userId ?? null,
        requestCount: row.requestCount,
        lastNotificationSent: row.lastNotificationSent,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      });
    }

    const products = Array.from(groups.values()).sort(
      (a, b) => b.latestRequestAt.getTime() - a.latestRequestAt.getTime(),
    );

    return { totalProducts: products.length, totalWaiters: rows.length, products };
  }

  async getAllOrders(
    page: number = 1,
    limit: number = 20,
    status?: string,
    search?: string,
    dateFrom?: string,
    dateTo?: string,
  ) {
    const query = this.ordersRepository
      .createQueryBuilder('order')
      .leftJoinAndSelect('order.items', 'items')
      .leftJoinAndSelect('order.user', 'user')
      .orderBy('order.createdAt', 'DESC');

    if (status) {
      query.andWhere('order.status = :status', { status });
    }

    if (search) {
      query.andWhere(
        '(order.orderNumber ILIKE :search OR order.shippingFullName ILIKE :search OR order.shippingEmail ILIKE :search)',
        { search: `%${search}%` },
      );
    }

    if (dateFrom) {
      query.andWhere('order.createdAt >= :dateFrom', { dateFrom });
    }
    if (dateTo) {
      const toDate = new Date(dateTo);
      toDate.setDate(toDate.getDate() + 1);
      query.andWhere('order.createdAt < :dateTo', { dateTo: toDate.toISOString() });
    }

    const skip = (page - 1) * limit;
    query.skip(skip).take(limit);

    const [orders, total] = await query.getManyAndCount();

    return {
      data: orders,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async getOrderDetail(id: string) {
    const order = await this.ordersRepository.findOne({
      where: { id },
      relations: ['items', 'items.product', 'items.product.media', 'user', 'payment'],
    });

    if (!order) {
      throw new NotFoundException('Order not found');
    }

    // Resolve product media URLs for display (relative seed paths -> S3), the same
    // way the storefront does. Mutates the loaded entity in memory only (not
    // persisted) so the admin order detail shows real images, not broken links.
    order.items?.forEach((item) => {
      item.product?.media?.forEach((m) => {
        m.url = this.resolveMediaUrl(m.url);
      });
    });

    return order;
  }

  // ─── Product CRUD ────────────────────────────────────────

  async getAdminProducts(
    page: number = 1,
    limit: number = 20,
    search?: string,
    language: string = 'en',
    category?: string,
    type?: string,
  ) {
    const queryBuilder = this.productsRepository
      .createQueryBuilder('product')
      .leftJoinAndSelect('product.translations', 'translation')
      .leftJoinAndSelect('product.media', 'media')
      .where('product.deletedAt IS NULL');

    if (search) {
      queryBuilder.andWhere(
        '(translation.title ILIKE :search OR product.sku ILIKE :search)',
        { search: `%${search}%` },
      );
    }

    // Taxonomy filters are intentionally not restricted to the canonical slugs: the admin
    // needs to be able to list products still carrying a pre-restructure slug in order to
    // retag them.
    if (category) {
      queryBuilder.andWhere('product.categorySlug = :category', { category });
    }

    if (type) {
      queryBuilder.andWhere('product.typeSlug = :type', { type });
    }

    queryBuilder.orderBy('product.createdAt', 'DESC');

    const skip = (page - 1) * limit;
    queryBuilder.skip(skip).take(limit);

    const [products, total] = await queryBuilder.getManyAndCount();

    // Get all featured product IDs from the featured_products table
    const featuredEntries = await this.featuredProductsRepository.find({
      select: ['productId'],
      where: { isActive: true },
    });
    const featuredProductIds = new Set(featuredEntries.map((f) => f.productId));

    return {
      data: products.map((p) =>
        this.transformAdminProduct(p, language, featuredProductIds),
      ),
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async getAdminProduct(id: string, language: string = 'en') {
    const product = await this.productsRepository.findOne({
      where: { id },
      relations: ['translations', 'media'],
    });

    if (!product) {
      throw new NotFoundException('Product not found');
    }

    // Check if this product is in the featured_products table
    const featuredEntry = await this.featuredProductsRepository.findOne({
      where: { productId: id, isActive: true },
    });
    const featuredProductIds = new Set(
      featuredEntry ? [featuredEntry.productId] : [],
    );

    return this.transformAdminProduct(product, language, featuredProductIds);
  }

  /**
   * Reject a category/sub-category combination that doesn't exist in the taxonomy.
   * The DTO's `@IsIn` checks each slug on its own, so it would still accept a valid
   * category paired with a sub-category from a different one (e.g. `bowls` + `malas`).
   */
  private assertTaxonomyPair(categorySlug: string, typeSlug: string): void {
    if (isValidTaxonomyPair(categorySlug, typeSlug)) {
      return;
    }

    const allowed = CATEGORY_GROUPS[categorySlug as keyof typeof CATEGORY_GROUPS];
    throw new BadRequestException(
      `"${typeSlug}" is not a sub-category of "${categorySlug}". Allowed: ${
        allowed ? allowed.join(', ') : '(unknown category)'
      }`,
    );
  }

  async createProduct(dto: CreateProductDto) {
    this.assertTaxonomyPair(dto.categorySlug, dto.typeSlug);

    // `sku` and `slug` are UNIQUE, and deleting a product is a SOFT delete — the row
    // (and its sku/slug) stays in the table. So a plain insert reusing the sku/slug of a
    // previously-deleted product hits the unique constraint and surfaces as a raw DB error
    // in the admin UI. Reconcile against existing rows FIRST, including soft-deleted ones.
    const [skuMatch, slugMatch] = await Promise.all([
      this.productsRepository.findOne({ where: { sku: dto.sku }, withDeleted: true }),
      this.productsRepository.findOne({ where: { slug: dto.slug }, withDeleted: true }),
    ]);

    // A live product already owns this SKU — a genuine duplicate. Fail clearly (409).
    if (skuMatch && !skuMatch.deletedAt) {
      throw new ConflictException(`A product with SKU "${dto.sku}" already exists.`);
    }
    // The requested slug is held by a different product (live or soft-deleted). Reusing it
    // would break the unique constraint, so ask for a different slug instead of crashing.
    if (slugMatch && (!skuMatch || slugMatch.id !== skuMatch.id)) {
      throw new ConflictException(`A product with slug "${dto.slug}" already exists.`);
    }

    // A SOFT-DELETED product owns this SKU (e.g. an admin deleted it, then re-creates it).
    // Restore that row and overwrite it with the new data instead of colliding. Delegating
    // to updateProduct replaces its translations/media and re-syncs the featured flag, so
    // the result is identical to a fresh create. `media`/`featured`/`isActive` are forced
    // to concrete values so the revived product never inherits the old row's stale media
    // or featured state.
    if (skuMatch && skuMatch.deletedAt) {
      await this.productsRepository.restore(skuMatch.id);
      return this.updateProduct(skuMatch.id, {
        ...dto,
        media: dto.media ?? [],
        featured: dto.featured ?? false,
        isActive: dto.isActive ?? true,
      });
    }

    const product = this.productsRepository.create({
      sku: dto.sku,
      slug: dto.slug,
      categorySlug: dto.categorySlug,
      typeSlug: dto.typeSlug,
      chakra: dto.chakra || null,
      price: dto.price,
      originalPrice: dto.originalPrice || null,
      stockQuantity: dto.stockQuantity,
      weightKg: dto.weightKg || null,
      diameterCm: dto.diameterCm || null,
      metadata: dto.metadata || null,
      featured: dto.featured ?? false,
      isActive: dto.isActive ?? true,
    });

    const savedProduct = await this.productsRepository.save(product);

    // Sync featured_products table if featured is set
    if (dto.featured) {
      const maxOrder = await this.featuredProductsRepository
        .createQueryBuilder('fp')
        .select('MAX(fp.displayOrder)', 'max')
        .getRawOne();
      const nextOrder = (maxOrder?.max || 0) + 1;
      const featuredProduct = this.featuredProductsRepository.create({
        productId: savedProduct.id,
        displayOrder: nextOrder,
        isActive: true,
      });
      await this.featuredProductsRepository.save(featuredProduct);
    }

    // Save translations
    if (dto.translations?.length) {
      const translations = dto.translations.map((t) =>
        this.translationsRepository.create({
          productId: savedProduct.id,
          language: t.language,
          title: t.title,
          description: t.description || '',
          shortDescription: t.shortDescription || '',
        }),
      );
      await this.translationsRepository.save(translations);
    }

    // Save media
    if (dto.media?.length) {
      const media = dto.media.map((m, index) =>
        this.mediaRepository.create({
          productId: savedProduct.id,
          mediaType: m.mediaType,
          url: m.url,
          altText: m.altText || '',
          displayOrder: m.displayOrder ?? index + 1,
          isPrimary: m.isPrimary ?? index === 0,
        }),
      );
      await this.mediaRepository.save(media);
    }

    return this.getAdminProduct(savedProduct.id);
  }

  async updateProduct(id: string, dto: UpdateProductDto) {
    const product = await this.productsRepository.findOne({
      where: { id },
      relations: ['translations', 'media'],
    });

    if (!product) {
      throw new NotFoundException('Product not found');
    }

    // Validate the taxonomy on the *merged* result: a patch may change only one of the two
    // slugs, and the pair still has to be valid afterwards.
    if (dto.categorySlug !== undefined || dto.typeSlug !== undefined) {
      this.assertTaxonomyPair(
        dto.categorySlug ?? product.categorySlug,
        dto.typeSlug ?? product.typeSlug,
      );
    }

    // Update basic fields
    if (dto.sku !== undefined) product.sku = dto.sku;
    if (dto.slug !== undefined) product.slug = dto.slug;
    if (dto.categorySlug !== undefined) product.categorySlug = dto.categorySlug;
    if (dto.typeSlug !== undefined) product.typeSlug = dto.typeSlug;
    if (dto.chakra !== undefined) product.chakra = dto.chakra;
    if (dto.price !== undefined) product.price = dto.price;
    if (dto.originalPrice !== undefined) product.originalPrice = dto.originalPrice;
    if (dto.stockQuantity !== undefined) product.stockQuantity = dto.stockQuantity;
    if (dto.weightKg !== undefined) product.weightKg = dto.weightKg;
    if (dto.diameterCm !== undefined) product.diameterCm = dto.diameterCm;
    if (dto.metadata !== undefined) product.metadata = dto.metadata;
    if (dto.featured !== undefined) product.featured = dto.featured;
    if (dto.isActive !== undefined) product.isActive = dto.isActive;

    await this.productsRepository.save(product);

    // Sync featured_products table when featured flag changes
    if (dto.featured !== undefined) {
      const existingFeatured = await this.featuredProductsRepository.findOne({
        where: { productId: id },
      });

      if (dto.featured && !existingFeatured) {
        const maxOrder = await this.featuredProductsRepository
          .createQueryBuilder('fp')
          .select('MAX(fp.displayOrder)', 'max')
          .getRawOne();
        const nextOrder = (maxOrder?.max || 0) + 1;
        const featuredProduct = this.featuredProductsRepository.create({
          productId: id,
          displayOrder: nextOrder,
          isActive: true,
        });
        await this.featuredProductsRepository.save(featuredProduct);
      } else if (!dto.featured && existingFeatured) {
        await this.featuredProductsRepository.remove(existingFeatured);
      }
    }

    // Replace translations if provided
    if (dto.translations?.length) {
      await this.translationsRepository.delete({ productId: id });
      const translations = dto.translations.map((t) =>
        this.translationsRepository.create({
          productId: id,
          language: t.language,
          title: t.title,
          description: t.description || '',
          shortDescription: t.shortDescription || '',
        }),
      );
      await this.translationsRepository.save(translations);
    }

    // Replace media if provided
    if (dto.media !== undefined) {
      const oldMediaUrls = (product.media || []).map((m) => m.url);

      await this.mediaRepository.delete({ productId: id });
      if (dto.media.length) {
        const media = dto.media.map((m, index) =>
          this.mediaRepository.create({
            productId: id,
            mediaType: m.mediaType,
            url: m.url,
            altText: m.altText || '',
            displayOrder: m.displayOrder ?? index + 1,
            isPrimary: m.isPrimary ?? index === 0,
          }),
        );
        await this.mediaRepository.save(media);
      }

      // Remove now-orphaned uploaded files from storage (safe: managed uploads only,
      // and only when no remaining row references them).
      const newUrls = new Set((dto.media || []).map((m) => m.url));
      const removed = oldMediaUrls.filter((u) => !newUrls.has(u));
      await this.cleanupRemovedMedia(removed);
    }

    return this.getAdminProduct(id);
  }

  async deleteProduct(id: string) {
    const product = await this.productsRepository.findOne({ where: { id } });
    if (!product) {
      throw new NotFoundException('Product not found');
    }

    // Remove from featured_products table if exists
    const featuredEntry = await this.featuredProductsRepository.findOne({
      where: { productId: id },
    });
    if (featuredEntry) {
      await this.featuredProductsRepository.remove(featuredEntry);
    }

    // Soft delete
    await this.productsRepository.softDelete(id);
    // NOTE: media files are intentionally kept in storage — a soft-deleted product
    // can be restored. Storage cleanup would belong to a future hard-delete/purge path.
    return { message: 'Product deleted successfully' };
  }

  async toggleFeatured(id: string) {
    const product = await this.productsRepository.findOne({ where: { id } });
    if (!product) {
      throw new NotFoundException('Product not found');
    }

    // Check if product is currently in the featured_products table
    const existingEntry = await this.featuredProductsRepository.findOne({
      where: { productId: id },
    });

    let featured: boolean;

    if (existingEntry) {
      // Remove from featured_products table
      await this.featuredProductsRepository.remove(existingEntry);
      featured = false;
    } else {
      // Get the next display order
      const maxOrder = await this.featuredProductsRepository
        .createQueryBuilder('fp')
        .select('MAX(fp.displayOrder)', 'max')
        .getRawOne();
      const nextOrder = (maxOrder?.max || 0) + 1;

      // Add to featured_products table
      const featuredProduct = this.featuredProductsRepository.create({
        productId: id,
        displayOrder: nextOrder,
        isActive: true,
      });
      await this.featuredProductsRepository.save(featuredProduct);
      featured = true;
    }

    // Also sync the products.featured boolean column
    product.featured = featured;
    await this.productsRepository.save(product);

    return { featured };
  }

  async toggleActive(id: string) {
    const product = await this.productsRepository.findOne({ where: { id } });
    if (!product) {
      throw new NotFoundException('Product not found');
    }

    product.isActive = !product.isActive;
    await this.productsRepository.save(product);
    return { isActive: product.isActive };
  }

  private transformAdminProduct(
    product: Product,
    language: string,
    featuredProductIds: Set<string> = new Set(),
  ) {
    const translation =
      product.translations?.find((t) => t.language === language) ||
      product.translations?.[0];

    const images =
      product.media
        ?.filter((m) => m.mediaType === 'image')
        .sort((a, b) => a.displayOrder - b.displayOrder)
        .map((m) => this.resolveMediaUrl(m.url)) || [];

    const audio =
      product.media
        ?.filter((m) => m.mediaType === 'audio')
        .sort((a, b) => a.displayOrder - b.displayOrder)
        .map((m) => this.resolveMediaUrl(m.url)) || [];

    const videos =
      product.media
        ?.filter((m) => m.mediaType === 'video')
        .sort((a, b) => a.displayOrder - b.displayOrder)
        .map((m) => this.resolveMediaUrl(m.url)) || [];

    return {
      id: product.id,
      sku: product.sku,
      slug: product.slug,
      categorySlug: product.categorySlug,
      typeSlug: product.typeSlug,
      chakra: product.chakra,
      price: parseFloat(product.price?.toString() || '0'),
      originalPrice: product.originalPrice
        ? parseFloat(product.originalPrice.toString())
        : null,
      stockQuantity: product.stockQuantity,
      weightKg: product.weightKg
        ? parseFloat(product.weightKg.toString())
        : null,
      diameterCm: product.diameterCm,
      metadata: product.metadata,
      featured: featuredProductIds.has(product.id),
      isActive: product.isActive,
      title: translation?.title || '',
      description: translation?.description || '',
      shortDescription: translation?.shortDescription || '',
      translations: product.translations || [],
      media:
        product.media?.map((m) => ({
          ...m,
          url: this.resolveMediaUrl(m.url),
        })) || [],
      images,
      audio,
      videos,
      primaryImage: images[0] || null,
      createdAt: product.createdAt,
      updatedAt: product.updatedAt,
    };
  }
}
