import { ConflictException } from '@nestjs/common';
import { AdminService } from './admin.service';
import { CreateProductDto } from './dto/create-product.dto';

/**
 * Regression tests for the soft-delete reconciliation in AdminService.createProduct.
 *
 * Background: deleting a product is a SOFT delete, so the row keeps its UNIQUE
 * `sku`/`slug`. Before the fix, re-creating a product with a previously-deleted SKU
 * hit the DB unique constraint and surfaced as a raw 500 in the admin UI (the exact
 * problem the client reported). createProduct now reconciles against existing rows
 * (including soft-deleted ones) first.
 */

function makeDto(overrides: Partial<CreateProductDto> = {}): CreateProductDto {
  return {
    sku: 'Bol GR901 RE 144 10700 505',
    slug: 'bol-gr901',
    categorySlug: 'bowls',
    typeSlug: 'plain',
    price: 1800,
    stockQuantity: 1,
    translations: [{ language: 'fr', title: 'Bol', description: '', shortDescription: '' }],
    ...overrides,
  } as CreateProductDto;
}

/** Build an AdminService with just enough mocked collaborators for createProduct. */
function makeService() {
  const productsRepository: any = {
    findOne: jest.fn(),
    create: jest.fn((x) => x),
    save: jest.fn(async (x) => ({ id: 'new-id', ...x })),
    restore: jest.fn(async () => ({ affected: 1 })),
  };
  const noop: any = {
    findOne: jest.fn(),
    create: jest.fn((x) => x),
    save: jest.fn(async (x) => x),
    delete: jest.fn(async () => ({ affected: 0 })),
    createQueryBuilder: jest.fn(() => ({
      select: () => ({ getRawOne: async () => ({ max: 0 }) }),
    })),
  };
  const service = new AdminService(
    noop, // ordersRepository
    productsRepository,
    noop, // translationsRepository
    noop, // mediaRepository
    noop, // featuredProductsRepository
    noop, // usersRepository
    noop, // restockRequestsRepository
    { get: () => undefined } as any, // configService
    {} as any, // storageService
  );
  // getAdminProduct / updateProduct do heavy DB work; stub them so we can assert the branch.
  jest.spyOn(service as any, 'getAdminProduct').mockResolvedValue({ id: 'new-id' } as any);
  jest.spyOn(service, 'updateProduct').mockResolvedValue({ id: 'revived' } as any);
  return { service, productsRepository };
}

describe('AdminService.createProduct — soft-delete reconciliation', () => {
  it('inserts normally when no existing row owns the sku/slug', async () => {
    const { service, productsRepository } = makeService();
    productsRepository.findOne.mockResolvedValue(null); // sku + slug both free

    await service.createProduct(makeDto());

    expect(productsRepository.save).toHaveBeenCalledTimes(1);
    expect(productsRepository.restore).not.toHaveBeenCalled();
    expect(service.updateProduct).not.toHaveBeenCalled();
  });

  it('throws Conflict (not a raw DB error) when a LIVE product owns the sku', async () => {
    const { service, productsRepository } = makeService();
    productsRepository.findOne.mockImplementation(async ({ where }: any) =>
      where.sku ? { id: 'live-1', deletedAt: null } : null,
    );

    await expect(service.createProduct(makeDto())).rejects.toBeInstanceOf(ConflictException);
    expect(productsRepository.save).not.toHaveBeenCalled();
    expect(productsRepository.restore).not.toHaveBeenCalled();
  });

  it('revives and overwrites a SOFT-DELETED product with the same sku', async () => {
    const { service, productsRepository } = makeService();
    const deleted = { id: 'deleted-1', deletedAt: new Date() };
    productsRepository.findOne.mockImplementation(async ({ where }: any) => {
      if (where.sku) return deleted; // sku match is soft-deleted
      if (where.slug) return deleted; // same row also owns the slug
      return null;
    });

    const dto = makeDto({ media: undefined, featured: undefined });
    await service.createProduct(dto);

    expect(productsRepository.restore).toHaveBeenCalledWith('deleted-1');
    expect(productsRepository.save).not.toHaveBeenCalled(); // revive path, not insert
    // media/featured/isActive are forced so the revived row keeps no stale state
    expect(service.updateProduct).toHaveBeenCalledWith(
      'deleted-1',
      expect.objectContaining({ media: [], featured: false, isActive: true }),
    );
  });

  it('throws Conflict when the slug is held by a DIFFERENT product', async () => {
    const { service, productsRepository } = makeService();
    productsRepository.findOne.mockImplementation(async ({ where }: any) => {
      if (where.sku) return null; // sku is free
      if (where.slug) return { id: 'other', deletedAt: null }; // slug taken by someone else
      return null;
    });

    await expect(service.createProduct(makeDto())).rejects.toBeInstanceOf(ConflictException);
    expect(productsRepository.save).not.toHaveBeenCalled();
  });
});
