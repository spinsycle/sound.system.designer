// 1.45: thin flat stock (1/4, 1/8, 1/16 in; 6, 3 mm) for desktop builds.
import { describe, expect, it } from 'vitest';
import * as B from '../src/build';
import * as L from '../src/buildlist';
import * as Pr from '../src/pricing';
import * as S from '../src/system';
import * as U from '../src/units';

const shop = (thicknessMm: number): B.Shop => ({ ...B.DEFAULT_SHOP, thicknessMm });

describe('thin stock presets', () => {
  it('every preset survives the sanitizer unclamped', () => {
    for (const m of [...B.MATERIALS, ...U.MATERIALS_IN]) expect(B.sanitizeShop(shop(m.thicknessMm)).thicknessMm).toBe(m.thicknessMm);
    expect(U.MATERIALS_IN.map((m) => m.thicknessMm)).toEqual(expect.arrayContaining([6.35, 3.175, 1.5875]));
    expect(B.MATERIALS.map((m) => m.thicknessMm)).toEqual(expect.arrayContaining([6, 3]));
    expect(B.MATERIALS.some((m) => m.thicknessMm < 3)).toBe(false);
  });

  it('below 1.5 mm still clamps; an outer baffle takes 1/16 in', () => {
    expect(B.sanitizeShop(shop(1)).thicknessMm).toBe(1.5);
    expect(B.sanitizeOuterMm(1.5875)).toBe(1.5875);
    expect(B.sanitizeOuterMm(1)).toBe(1.5);
  });

  it('shows as fractions in inches', () => {
    expect(U.formatLength(1.5875, 'in')).toBe('1/16');
    expect(U.formatLength(3.175, 'in')).toBe('1/8');
    expect(U.formatLength(6.35, 'in')).toBe('1/4');
  });

  it('the price list tells close thicknesses apart', () => {
    const sheets = [3, 3.175, 1.5875].map((thicknessMm) => ({ label: `${thicknessMm}`, thicknessMm, lengthMm: 1220, widthMm: 610, cents: 100 }));
    const c = { ...Pr.sanitizeCatalog({}), sheets };
    expect(Pr.sheetFor(c, 3.175)?.thicknessMm).toBe(3.175);
    expect(Pr.sheetFor(c, 3)?.thicknessMm).toBe(3);
    expect(Pr.sheetFor(c, 1.5875)?.thicknessMm).toBe(1.5875);
  });
});

describe('glue-only note', () => {
  const warns = (t: number): string[] => L.computeBuild(S.sanitizeProject({ ...S.DEFAULT_PROJECT, shop: shop(t) })).warnings;
  const note = (w: string[]): boolean => w.some((s) => s.includes('glue the joints only'));
  it('fires for 3 mm and 1/8 in, not for 1/4 in', () => {
    expect(note(warns(3))).toBe(true);
    expect(note(warns(3.175))).toBe(true);
    expect(note(warns(1.5875))).toBe(true);
    expect(note(warns(6.35))).toBe(false);
    expect(L.THIN_STOCK_MM).toBe(4);
  });
  it('drops wall screws from the BOM on flat stock', () => {
    const screws = (t: number): boolean => L.computeBuild(S.sanitizeProject({ ...S.DEFAULT_PROJECT, shop: shop(t) })).bom.some((b) => b.item === 'Wood screws');
    expect(screws(3.175)).toBe(false);
    expect(screws(6.35)).toBe(true);
  });
});
