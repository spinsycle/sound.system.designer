// Inch units: shop-style fractions, typed lengths, and the defaults that swap when the unit does.
import { describe, expect, it } from 'vitest';
import * as B from '../src/build';
import * as U from '../src/units';

describe('formatting', () => {
  it('millimetres are whole numbers', () => {
    expect(U.formatLength(397.4, 'mm')).toBe('397');
    expect(U.formatLength(397.6, 'mm')).toBe('398');
    expect(U.formatLength(0, 'mm')).toBe('0');
  });

  it('inches are to the nearest 1/16, reduced, with the whole part first', () => {
    expect(U.formatLength(19.05, 'in')).toBe('3/4');
    expect(U.formatLength(12.7, 'in')).toBe('1/2');
    expect(U.formatLength(15.875, 'in')).toBe('5/8');
    expect(U.formatLength(25.4, 'in')).toBe('1');
    expect(U.formatLength(1219.2, 'in')).toBe('48');
    expect(U.formatLength(2438.4, 'in')).toBe('96');
    expect(U.formatLength(397, 'in')).toBe('15 5/8');
    expect(U.formatLength(3.175, 'in')).toBe('1/8');
    expect(U.formatLength(1.6, 'in')).toBe('1/16');
    expect(U.formatLength(0.5, 'in')).toBe('0');
    expect(U.formatLength(44.45, 'in')).toBe('1 3/4');
  });

  it('a value that rounds up to the next whole inch carries', () => {
    expect(U.formatLength(25.3, 'in')).toBe('1');
    expect(U.formatLength(50.7, 'in')).toBe('2');
  });

  it('decimals for files and spreadsheets', () => {
    expect(U.formatDecimal(18.04, 'mm')).toBe('18');
    expect(U.formatDecimal(18.06, 'mm')).toBe('18.1');
    expect(U.formatDecimal(19.05, 'in')).toBe('0.75');
    expect(U.formatDecimal(397, 'in')).toBe('15.63');
    expect(U.formatDecimal(2438.4, 'in')).toBe('96');
    expect(U.formatDecimal(400, 'in')).toBe('15.748');
  });

  it('conversions are the standard 25.4 mm to the inch, both ways', () => {
    expect(U.MM_PER_IN).toBe(25.4);
    expect(U.fromMm(25.4, 'in')).toBeCloseTo(1, 12);
    expect(U.fromMm(25.4, 'mm')).toBe(25.4);
    expect(U.toMm(2, 'in')).toBeCloseTo(50.8, 12);
    expect(U.toMm(2, 'mm')).toBe(2);
    expect(U.unitName('in')).toBe('in');
  });
});

describe('typed lengths', () => {
  const mm = (t: string, u: U.Units): number | null => U.parseLength(t, u);

  it('decimals and whole numbers in the chosen unit', () => {
    expect(mm('0.75', 'in')).toBeCloseTo(19.05, 9);
    expect(mm('.5', 'in')).toBeCloseTo(12.7, 9);
    expect(mm('5.', 'in')).toBeCloseTo(127, 9);
    expect(mm('18', 'mm')).toBe(18);
    expect(mm('  18.5  ', 'mm')).toBe(18.5);
    expect(mm('3', 'in')).toBeCloseTo(76.2, 9);
  });

  it('fractions and mixed numbers', () => {
    expect(mm('3/4', 'in')).toBeCloseTo(19.05, 9);
    expect(mm('1 1/2', 'in')).toBeCloseTo(38.1, 9);
    expect(mm('15 5/8', 'in')).toBeCloseTo(396.875, 9);
    expect(mm('1/2', 'mm')).toBe(0.5);
  });

  it('a unit typed after the number wins over the chosen one', () => {
    expect(mm('19 mm', 'in')).toBe(19);
    expect(mm('3/4 in', 'mm')).toBeCloseTo(19.05, 9);
    expect(mm('3/4"', 'mm')).toBeCloseTo(19.05, 9);
    expect(mm('2in', 'mm')).toBeCloseTo(50.8, 9);
    expect(mm('12 MM', 'in')).toBe(12);
  });

  it('anything else is not a length', () => {
    for (const t of ['', '   ', 'abc', '1/0', '1 1/0', '-3', '3/4/5', '1e3', '1,5', 'mm', '1..2', '1 2', '1/ 2'])
      expect(mm(t, 'in'), `"${t}"`).toBeNull();
  });

  it('what is shown can be typed back, within 1/32 in', () => {
    for (const v of [12.7, 15.875, 19.05, 397, 1219.2, 2438.4, 44.45, 3.175]) {
      const back = U.parseLength(U.formatLength(v, 'in'), 'in')!;
      expect(Math.abs(back - v)).toBeLessThanOrEqual(25.4 / 32);
    }
  });
});

describe('defaults swap with the unit', () => {
  it('a fresh project becomes 3/4 in and 48 x 96 in, and back', () => {
    const inch = U.swapShopDefaults(B.DEFAULT_SHOP, 'in');
    expect(inch).toEqual(U.DEFAULT_SHOP_IN);
    expect([U.formatLength(inch.thicknessMm, 'in'), U.formatLength(inch.sheetWmm, 'in'), U.formatLength(inch.sheetLmm, 'in'), U.formatLength(inch.kerfMm, 'in')]).toEqual(['3/4', '48', '96', '1/8']);
    expect(U.swapShopDefaults(inch, 'mm')).toEqual(B.DEFAULT_SHOP);
    expect(U.DEFAULT_SHOP_MM).toEqual(B.DEFAULT_SHOP);
    expect(U.DEFAULT_SHOP_IN).toEqual({ thicknessMm: 19.05, sheetLmm: 2438.4, sheetWmm: 1219.2, kerfMm: 3.175 });
  });

  it('a value the user changed is left alone, the rest swap', () => {
    const custom = { ...B.DEFAULT_SHOP, thicknessMm: 12, kerfMm: 2 };
    const inch = U.swapShopDefaults(custom, 'in');
    expect(inch.thicknessMm).toBe(12);
    expect(inch.kerfMm).toBe(2);
    expect(inch.sheetLmm).toBe(U.DEFAULT_SHOP_IN.sheetLmm);
    expect(inch.sheetWmm).toBe(U.DEFAULT_SHOP_IN.sheetWmm);
    const back = U.swapShopDefaults({ ...U.DEFAULT_SHOP_IN, sheetLmm: 2500 }, 'mm');
    expect(back.sheetLmm).toBe(2500);
    expect(back.thicknessMm).toBe(18);
  });

  it('stays the same when already in that unit', () => {
    expect(U.swapShopDefaults(B.DEFAULT_SHOP, 'mm')).toEqual(B.DEFAULT_SHOP);
    expect(U.swapShopDefaults(U.DEFAULT_SHOP_IN, 'in')).toEqual(U.DEFAULT_SHOP_IN);
  });

  it('the inch wall stock is common thicknesses and fits the clamp ranges', () => {
    expect(U.MATERIALS_IN.map((m) => U.formatLength(m.thicknessMm, 'in'))).toEqual(['1/16', '1/8', '1/4', '1/2', '5/8', '3/4', '1']);
    for (const m of U.MATERIALS_IN) {
      expect(m.thicknessMm).toBeGreaterThanOrEqual(B.SHOP_RANGES.thicknessMm.min);
      expect(m.thicknessMm).toBeLessThanOrEqual(B.SHOP_RANGES.thicknessMm.max);
    }
    expect(U.MATERIALS_IN.map((m) => m.thicknessMm)).toEqual([1.5875, 3.175, 6.35, 12.7, 15.875, 19.05, 25.4]);
    expect(U.UNITS.map((x) => x.id)).toEqual(['mm', 'in']);
  });
});

describe('unit system (1.34)', () => {
  it('known conversions', () => {
    expect(U.volFromL(28.316846592, 'imperial')).toBeCloseTo(1, 9);
    expect(U.volToL(U.volFromL(57, 'imperial'), 'imperial')).toBeCloseTo(57, 9);
    expect(U.volFromL(57, 'metric')).toBe(57);
    expect(U.displayUnit('cm²', 'imperial')).toEqual({ unit: 'in²', factor: 6.4516 });
    expect(U.displayUnit('L', 'imperial').factor).toBeCloseTo(28.3168, 4);
    expect(U.displayUnit('cm', 'imperial')).toEqual({ unit: 'in', factor: 2.54 });
    expect(U.displayUnit('L', 'metric')).toEqual({ unit: 'L', factor: 1 });
    expect(U.displayUnit('Hz', 'imperial')).toEqual({ unit: 'Hz', factor: 1 });
    expect(U.lengthUnitOf('imperial')).toBe('in');
  });
  it('volumes in text become cubic feet in imperial and stay as written in metric', () => {
    expect(U.fmtVolume(56.6, 'imperial')).toBe('2.00 ft³');
    expect(U.fmtVolume(56.6, 'metric')).toBe('56.6 L');
    expect(U.localizeText('15 in, 141.6 L ported', 'imperial')).toBe('15 in, 5.00 ft³ ported');
    expect(U.localizeText('Chambers: 28.3, 56.6, 283 L', 'imperial')).toBe('Chambers: 1.00, 2.00, 9.99 ft³');
    expect(U.localizeText('Vas 57 L, Re 3 ohm', 'imperial')).toBe('Vas 2.01 ft³, Re 3 ohm');
    expect(U.localizeText('2 L/R hands, 15 Hz', 'imperial')).toBe('2 L/R hands, 15 Hz');
    expect(U.localizeText('Vas 57 L, Re 3 ohm', 'metric')).toBe('Vas 57 L, Re 3 ohm');
  });
});

describe('lengths and areas in text (1.34.1)', () => {
  const t = (x: string) => U.localizeText(x, 'imperial');
  it('mm and cm become inches, m feet, cm² and m² square inches and feet', () => {
    expect(t('A 10 cm port cannot tune 57 L to 30 Hz')).toBe('A 3.94 in port cannot tune 2.01 ft³ to 30 Hz');
    expect(t('Xmax 12.7 mm.')).toBe('Xmax 0.5 in.');
    expect(t('the line is 2.4 m wide')).toBe('the line is 7.87 ft wide');
    expect(t('Mouth area 1290 cm²')).toBe('Mouth area 200 in²');
    expect(t('about 2 m2 of sheet')).toBe('about 21.5 ft² of sheet');
  });
  it('lists, ranges and sizes keep their words and share the unit', () => {
    expect(t('within 4 to 25 cm')).toBe('within 1.57 to 9.84 in');
    expect(t('a 40 x 60 cm baffle')).toBe('a 15.7 x 23.6 in baffle');
    expect(t('Chambers: 28.3, 56.6, 283 L')).toBe('Chambers: 1.00, 2.00, 9.99 ft³');
  });
  it('leaves the 1 m level distance, air speeds, other units and metric alone', () => {
    expect(t('Level at 2.83 V, 1 m')).toBe('Level at 2.83 V, 1 m');
    expect(t('124 dB SPL at 1 m')).toBe('124 dB SPL at 1 m');
    expect(t('17 m/s at 100 W')).toBe('17 m/s at 100 W');
    expect(t('0.13 mm/N, 15 in')).toBe('0.13 mm/N, 15 in');
    expect(t('3 ms delay, 2 mH')).toBe('3 ms delay, 2 mH');
    expect(U.localizeText('A 10 cm port', 'metric')).toBe('A 10 cm port');
  });
});
