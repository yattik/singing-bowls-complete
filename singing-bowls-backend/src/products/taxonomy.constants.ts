/**
 * Canonical product taxonomy (server side).
 *
 * Mirrors the storefront definition in
 * `Singing bowls website/src/app/products/product-catalog.ts` — keep both in sync when
 * adding or renaming a category/sub-category. The storefront owns the display labels and
 * the editorial copy (i18n); this file exists so admin writes can be validated and so the
 * seed scripts have one place to read the slugs from.
 *
 * `products.categorySlug` / `products.typeSlug` remain plain `varchar(100)` columns, so
 * changing a slug here is a DATA migration on existing rows, not a schema change
 * (see `migrations/2026-07-retaxonomy-categories.sql`).
 */

export const CATEGORY_SLUGS = [
  'bowls',
  'jewelry_statues',
  'wellness',
  'sound_instruments',
] as const;

export type CategorySlug = (typeof CATEGORY_SLUGS)[number];

/** Sub-category (type) slugs allowed for each category, in display order. */
export const CATEGORY_GROUPS: Record<CategorySlug, readonly string[]> = {
  bowls: [
    'plain',
    'engraved',
    'full_moon',
    'lingam',
    'therapeutic',
    'large_volume',
    'bowls_other',
    'accessories',
  ],
  jewelry_statues: ['statues', 'malas', 'bracelets', 'sacred_other'],
  wellness: [
    'neti_pot',
    'tongue_scraper',
    'incense',
    'ayurvedic_oils',
    'wellness_other',
  ],
  sound_instruments: ['gongs', 'diapasons', 'instruments_other'],
};

/** Every valid `typeSlug`, flattened. */
export const TYPE_SLUGS: readonly string[] = Object.values(CATEGORY_GROUPS).flat();

/** Category a sub-category belongs to. */
export const TYPE_TO_CATEGORY: Record<string, CategorySlug> = Object.entries(
  CATEGORY_GROUPS,
).reduce(
  (acc, [category, types]) => {
    types.forEach((type) => {
      acc[type] = category as CategorySlug;
    });
    return acc;
  },
  {} as Record<string, CategorySlug>,
);

/**
 * Sub-categories hidden from a category's "all in category" storefront listing.
 *
 * Bowl accessories (mallets, cushions, ...) are still browsable through their own
 * sub-category tile (`?type=accessories`) and stay tagged under `bowls` for the admin —
 * they are just kept out of the mixed "All" listing so it only shows actual bowls.
 *
 * Applied in `ProductsService.findAll` when a `category` filter is used WITHOUT an
 * explicit `type`, so requesting the sub-category directly is unaffected.
 */
export const CATEGORY_LISTING_EXCLUDED_TYPES: Partial<
  Record<CategorySlug, readonly string[]>
> = {
  bowls: ['accessories'],
};

/** True when `typeSlug` is a valid sub-category of `categorySlug`. */
export function isValidTaxonomyPair(
  categorySlug: string,
  typeSlug: string,
): boolean {
  return TYPE_TO_CATEGORY[typeSlug] === categorySlug;
}
