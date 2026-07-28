-- Re-tag every product onto the new 4-category taxonomy.
--
-- `products."categorySlug"` / `products."typeSlug"` are plain varchar(100) columns, so this
-- is a DATA migration only — there is no ALTER TABLE and no schema change. Safe to re-run
-- (every statement is scoped to the values it still has to convert).
--
-- New taxonomy (canonical definition: src/products/taxonomy.constants.ts):
--   bowls             -> plain, engraved, full_moon, lingam, therapeutic, large_volume,
--                        bowls_other, accessories
--   jewelry_statues   -> statues, malas, bracelets, sacred_other
--   wellness          -> neti_pot, tongue_scraper, incense, ayurvedic_oils, wellness_other
--   sound_instruments -> gongs, diapasons, instruments_other
--
-- Soft-deleted rows are included on purpose so restoring one never brings back a stale slug.

BEGIN;

-- ── 1) Rename sub-category (type) slugs ─────────────────────────────────────
-- "Bols anciens" is folded into the new "Autres" bucket.
UPDATE products SET "typeSlug" = 'bowls_other'
 WHERE "typeSlug" = 'antique';

-- Gongs stop being a category of their own and become one sub-category of sound instruments.
UPDATE products SET "typeSlug" = 'gongs'
 WHERE "typeSlug" IN ('solar_gongs', 'lunar_gongs', 'gong_accessories');

-- Crystal bowls / cymbals & bells / drums / the old generic "other" all merge into "Autres".
UPDATE products SET "typeSlug" = 'instruments_other'
 WHERE "typeSlug" IN ('crystal_bowls', 'cymbals_bells', 'drums', 'other');

UPDATE products SET "typeSlug" = 'ayurvedic_oils'
 WHERE "typeSlug" = 'ayurveda';

UPDATE products SET "typeSlug" = 'wellness_other'
 WHERE "typeSlug" = 'reflexology';

-- ── 2) Re-derive categorySlug from the (now canonical) typeSlug ─────────────
-- This is what moves statues/malas/bracelets out of `wellness` into `jewelry_statues`
-- and everything gong-related out of `gongs` into `sound_instruments`.
UPDATE products SET "categorySlug" = 'bowls'
 WHERE "typeSlug" IN ('plain', 'engraved', 'full_moon', 'lingam', 'therapeutic',
                      'large_volume', 'bowls_other', 'accessories')
   AND "categorySlug" <> 'bowls';

UPDATE products SET "categorySlug" = 'jewelry_statues'
 WHERE "typeSlug" IN ('statues', 'malas', 'bracelets', 'sacred_other')
   AND "categorySlug" <> 'jewelry_statues';

UPDATE products SET "categorySlug" = 'wellness'
 WHERE "typeSlug" IN ('neti_pot', 'tongue_scraper', 'incense', 'ayurvedic_oils',
                      'wellness_other')
   AND "categorySlug" <> 'wellness';

UPDATE products SET "categorySlug" = 'sound_instruments'
 WHERE "typeSlug" IN ('gongs', 'diapasons', 'instruments_other')
   AND "categorySlug" <> 'sound_instruments';

COMMIT;

-- ── 3) Verification — this SELECT must return zero rows ─────────────────────
-- Anything listed here still carries a slug outside the taxonomy and needs to be retagged
-- by hand in the admin panel (the storefront would show it under a prettified slug label).
SELECT id, sku, "categorySlug", "typeSlug"
  FROM products
 WHERE "categorySlug" NOT IN ('bowls', 'jewelry_statues', 'wellness', 'sound_instruments')
    OR "typeSlug" NOT IN ('plain', 'engraved', 'full_moon', 'lingam', 'therapeutic',
                          'large_volume', 'bowls_other', 'accessories',
                          'statues', 'malas', 'bracelets', 'sacred_other',
                          'neti_pot', 'tongue_scraper', 'incense', 'ayurvedic_oils',
                          'wellness_other',
                          'gongs', 'diapasons', 'instruments_other');
