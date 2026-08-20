import {
  calculateShipping,
  getShippingZone,
  SHIPPING_MAX_WEIGHT_KG,
} from './shipping.util';

describe('shipping.util', () => {
  describe('getShippingZone', () => {
    it('treats France (and no country) as the domestic FR zone', () => {
      expect(getShippingZone('FR')).toBe('FR');
      expect(getShippingZone('fr')).toBe('FR');
      expect(getShippingZone(undefined)).toBe('FR');
      expect(getShippingZone(null)).toBe('FR');
      expect(getShippingZone('')).toBe('FR');
    });

    it('maps EU members and Switzerland to Zone 1', () => {
      ['DE', 'ES', 'IT', 'BE', 'NL', 'PT', 'IE', 'CH'].forEach(c =>
        expect(getShippingZone(c)).toBe('ZONE1'),
      );
    });

    it('maps the UK and non-EU Europe to Zone 2', () => {
      ['GB', 'NO', 'IS', 'RS'].forEach(c => expect(getShippingZone(c)).toBe('ZONE2'));
    });

    it('maps everything else to Zone 3 (Rest of World)', () => {
      ['US', 'CA', 'JP', 'AU', 'CN', 'IN'].forEach(c =>
        expect(getShippingZone(c)).toBe('ZONE3'),
      );
    });
  });

  describe('in-store pickup', () => {
    it('is always free, regardless of country or weight', () => {
      const r = calculateShipping({
        subtotal: 10,
        totalWeightKg: 40,
        countryCode: 'US',
        isPickup: true,
      });
      expect(r).toEqual({ cost: 0, zone: 'ZONE3', requiresQuote: false, free: true });
    });
  });

  describe('France (FR)', () => {
    it('is free at/above the €200 threshold', () => {
      const r = calculateShipping({ subtotal: 200, totalWeightKg: 3, countryCode: 'FR' });
      expect(r.free).toBe(true);
      expect(r.cost).toBe(0);
    });

    it('charges the weight tier below the threshold', () => {
      const cases: Array<[number, number]> = [
        [0.2, 4.99],
        [0.25, 4.99],
        [0.4, 6.99],
        [0.5, 6.99],
        [0.75, 7.99],
        [1, 8.99],
        [1.5, 10.15],
        [2, 10.15],
        [3, 15.6],
        [5, 15.6],
        [7, 22.7],
        [10, 22.7],
        [12, 28.7],
        [15, 28.7],
        [25, 35.5],
        [30, 35.5],
      ];
      for (const [weight, expected] of cases) {
        const r = calculateShipping({ subtotal: 50, totalWeightKg: weight, countryCode: 'FR' });
        expect(r.cost).toBe(expected);
        expect(r.free).toBe(false);
      }
    });
  });

  describe('international zones (no free shipping, even above €200)', () => {
    it('charges Zone 1 (EU + Switzerland) tiers', () => {
      expect(calculateShipping({ subtotal: 300, totalWeightKg: 1, countryCode: 'DE' }).cost).toBe(14.5);
      expect(calculateShipping({ subtotal: 50, totalWeightKg: 2.5, countryCode: 'CH' }).cost).toBe(21.5);
      expect(calculateShipping({ subtotal: 50, totalWeightKg: 30, countryCode: 'ES' }).cost).toBe(85);
    });

    it('charges Zone 2 (UK + non-EU Europe) tiers', () => {
      expect(calculateShipping({ subtotal: 50, totalWeightKg: 1, countryCode: 'GB' }).cost).toBe(21);
      expect(calculateShipping({ subtotal: 500, totalWeightKg: 10, countryCode: 'NO' }).cost).toBe(57);
      expect(calculateShipping({ subtotal: 50, totalWeightKg: 20, countryCode: 'GB' }).cost).toBe(90);
    });

    it('charges Zone 3 (Rest of World) tiers', () => {
      expect(calculateShipping({ subtotal: 50, totalWeightKg: 1, countryCode: 'US' }).cost).toBe(30);
      expect(calculateShipping({ subtotal: 50, totalWeightKg: 5, countryCode: 'CA' }).cost).toBe(80);
      expect(calculateShipping({ subtotal: 999, totalWeightKg: 30, countryCode: 'JP' }).cost).toBe(330);
    });

    it('never grants free shipping internationally, even above the threshold', () => {
      const r = calculateShipping({ subtotal: 5000, totalWeightKg: 0.5, countryCode: 'US' });
      expect(r.free).toBe(false);
      expect(r.cost).toBe(30);
    });
  });

  describe('max weight cap', () => {
    it(`requires a quote above ${SHIPPING_MAX_WEIGHT_KG} kg for delivery`, () => {
      const r = calculateShipping({ subtotal: 50, totalWeightKg: 30.01, countryCode: 'FR' });
      expect(r.requiresQuote).toBe(true);
      expect(r.cost).toBe(0);
    });

    it('does not require a quote at exactly the limit', () => {
      const r = calculateShipping({ subtotal: 50, totalWeightKg: 30, countryCode: 'FR' });
      expect(r.requiresQuote).toBe(false);
    });

    it('never requires a quote for pickup, even over the limit', () => {
      const r = calculateShipping({ subtotal: 50, totalWeightKg: 100, isPickup: true });
      expect(r.requiresQuote).toBe(false);
      expect(r.cost).toBe(0);
    });
  });
});
