/**
 * Shipping cost calculation — weight tiers × destination zone (Colissimo / La Poste rates).
 *
 * KEEP IN SYNC with the frontend mirror at
 * `Singing bowls website/src/app/shared/shipping.ts` (identical zones, tiers and rules).
 * The backend is authoritative — the order-create endpoint recomputes the cost here and
 * ignores whatever the client estimated.
 *
 * Rules:
 *  - In-store pickup: always €0 (collected in Cucq, no carrier, no weight limit).
 *  - Free shipping (subtotal ≥ threshold) applies to mainland France (`FR`) ONLY.
 *    International zones never get free shipping — they always pay the zone rate.
 *  - Orders over SHIPPING_MAX_WEIGHT_KG (30 kg) cannot be shipped via the standard
 *    matrix — a custom quote is required (`requiresQuote = true`); the caller surfaces
 *    the "contact us" message.
 *  - Otherwise the cost is the matching weight tier for the destination zone.
 *
 * All amounts are EUR, VAT included.
 */

/** Maximum shippable weight (kg) via the standard rate matrix. Above this a manual quote is needed. */
export const SHIPPING_MAX_WEIGHT_KG = 30;

/** Contact address shown when a cart exceeds the max shippable weight. */
export const SHIPPING_QUOTE_EMAIL = 'info@aumvibrations.com';

export type ShippingZone = 'FR' | 'ZONE1' | 'ZONE2' | 'ZONE3';

/**
 * Zone 1 — EU member states (excluding France, which is its own domestic zone) plus
 * Switzerland. ISO 3166-1 alpha-2 codes.
 */
const ZONE1_COUNTRIES = new Set<string>([
  'AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'DE', 'GR', 'HU', 'IE', 'IT',
  'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE',
  'CH', // Switzerland (non-EU but grouped with Zone 1 per the rate card)
]);

/**
 * Zone 2 — United Kingdom + non-EU Europe (excluding Switzerland, which is Zone 1).
 * Everything not listed in Zone 1 or Zone 2 falls through to Zone 3 (Rest of World).
 */
const ZONE2_COUNTRIES = new Set<string>([
  'GB', // United Kingdom
  'NO', 'IS', 'LI', // Norway, Iceland, Liechtenstein
  'AD', 'MC', 'SM', 'VA', // European microstates
  'RS', 'BA', 'MK', 'AL', 'ME', 'XK', // Western Balkans
  'UA', 'MD', 'BY', // Eastern Europe (non-EU)
]);

/**
 * Resolve the shipping zone for a delivery country code. Defaults to `FR` when no
 * country is provided (e.g. the cart page shows an estimate before an address exists).
 */
export function getShippingZone(countryCode: string | null | undefined): ShippingZone {
  const c = (countryCode || 'FR').toUpperCase();
  if (c === 'FR') return 'FR';
  if (ZONE1_COUNTRIES.has(c)) return 'ZONE1';
  if (ZONE2_COUNTRIES.has(c)) return 'ZONE2';
  return 'ZONE3';
}

interface FranceTier {
  /** Inclusive upper bound of the tier, in kg. */
  maxKg: number;
  cost: number;
}

/** France Métropolitaine (Colissimo), VAT incl. Ordered by ascending weight. */
const FRANCE_TIERS: FranceTier[] = [
  { maxKg: 0.25, cost: 4.99 },
  { maxKg: 0.5, cost: 6.99 },
  { maxKg: 0.75, cost: 7.99 },
  { maxKg: 1, cost: 8.99 },
  { maxKg: 2, cost: 10.15 },
  { maxKg: 5, cost: 15.6 },
  { maxKg: 10, cost: 22.7 },
  { maxKg: 15, cost: 28.7 },
  { maxKg: 30, cost: 35.5 },
];

interface InternationalTier {
  /** Inclusive upper bound of the tier, in kg. */
  maxKg: number;
  zone1: number;
  zone2: number;
  zone3: number;
}

/** International (Colissimo / La Poste), VAT incl. Ordered by ascending weight. */
const INTERNATIONAL_TIERS: InternationalTier[] = [
  { maxKg: 1, zone1: 14.5, zone2: 21, zone3: 30 },
  { maxKg: 2, zone1: 18, zone2: 25, zone3: 42 },
  { maxKg: 3, zone1: 21.5, zone2: 30, zone3: 55 },
  { maxKg: 4, zone1: 23.5, zone2: 33, zone3: 68 },
  { maxKg: 5, zone1: 25.5, zone2: 37, zone3: 80 },
  { maxKg: 6, zone1: 28, zone2: 41, zone3: 92 },
  { maxKg: 7, zone1: 30.5, zone2: 45, zone3: 105 },
  { maxKg: 8, zone1: 33, zone2: 49, zone3: 118 },
  { maxKg: 9, zone1: 35.5, zone2: 53, zone3: 130 },
  { maxKg: 10, zone1: 38, zone2: 57, zone3: 142 },
  { maxKg: 15, zone1: 48, zone2: 72, zone3: 185 },
  { maxKg: 20, zone1: 60, zone2: 90, zone3: 230 },
  { maxKg: 25, zone1: 72, zone2: 110, zone3: 280 },
  { maxKg: 30, zone1: 85, zone2: 130, zone3: 330 },
];

export interface ShippingCalcInput {
  /** Product subtotal (before discount), EUR — used for the France free-shipping threshold. */
  subtotal: number;
  /** Total order weight, kg. */
  totalWeightKg: number;
  /** Destination country ISO code; omitted/undefined is treated as France. */
  countryCode?: string | null;
  /** In-store pickup selected — always €0, no weight limit. */
  isPickup?: boolean;
  /** France free-shipping threshold, EUR (default 200). */
  freeShippingThreshold?: number;
}

export interface ShippingCalcResult {
  /** Postage cost, EUR (0 when free or pickup, or when a quote is required). */
  cost: number;
  zone: ShippingZone;
  /** True when the cart exceeds SHIPPING_MAX_WEIGHT_KG and can't use the standard matrix. */
  requiresQuote: boolean;
  /** True when no postage is charged (pickup, or France above the threshold). */
  free: boolean;
}

/**
 * Compute the postage for an order. Pure function — no side effects, safe to unit-test
 * and to mirror on the frontend.
 */
export function calculateShipping(input: ShippingCalcInput): ShippingCalcResult {
  const {
    subtotal,
    totalWeightKg,
    countryCode,
    isPickup = false,
    freeShippingThreshold = 200,
  } = input;

  const zone = getShippingZone(countryCode);

  // In-store pickup — never any postage, and no weight limit (collected in person).
  if (isPickup) {
    return { cost: 0, zone, requiresQuote: false, free: true };
  }

  const weight = Math.max(totalWeightKg, 0);

  // Over the carrier limit — a manual quote is required for any destination.
  if (weight > SHIPPING_MAX_WEIGHT_KG) {
    return { cost: 0, zone, requiresQuote: true, free: false };
  }

  // Free shipping applies to mainland France only, at/above the threshold.
  if (zone === 'FR' && subtotal >= freeShippingThreshold) {
    return { cost: 0, zone, requiresQuote: false, free: true };
  }

  if (zone === 'FR') {
    const tier =
      FRANCE_TIERS.find(t => weight <= t.maxKg) ?? FRANCE_TIERS[FRANCE_TIERS.length - 1];
    return { cost: tier.cost, zone, requiresQuote: false, free: false };
  }

  const tier =
    INTERNATIONAL_TIERS.find(t => weight <= t.maxKg) ??
    INTERNATIONAL_TIERS[INTERNATIONAL_TIERS.length - 1];
  const cost = zone === 'ZONE1' ? tier.zone1 : zone === 'ZONE2' ? tier.zone2 : tier.zone3;
  return { cost, zone, requiresQuote: false, free: false };
}
