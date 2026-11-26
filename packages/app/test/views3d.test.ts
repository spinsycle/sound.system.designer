// 1.23: the 3D view's walls carry a name (so they can be hidden) and the view list shows each different cabinet once.
import { describe, expect, it } from 'vitest';
import * as L from '../src/buildlist';
import * as D from '../src/layout3d';
import * as M from '../src/model';
import * as S from '../src/system';

const one = (design: Partial<M.Design>, build: Partial<S.Band['build']> = {}): S.Project =>
  S.sanitizeProject({ ...S.DEFAULT_PROJECT, bands: [{ design: { ...M.DEFAULT_DESIGN, driverClass: 2, portAuto: false, ...design }, build }] });
const walls = (lay: D.Layout3): string[] => [...lay.boxes, ...lay.prisms].flatMap((x) => (x.part ? [x.part] : [])).sort();

describe('wall names', () => {
  it('a rectangular box has each of its six walls once; braces have none', () => {
    const p = one({ type: 'sealed', volumeL: 100 }, { rw: 1, rh: 1.5, rd: 3, brace: 'window' });
    const lay = D.layout3d(L.computeBuild(p), p);
    expect(walls(lay)).toEqual(['back', 'bottom', 'front', 'left', 'right', 'top']);
    expect(lay.boxes.filter((b) => b.kind === 'brace').every((b) => b.part === undefined)).toBe(true);
    expect(lay.boxes.filter((b) => b.kind === 'panel').every((b) => b.part !== undefined)).toBe(true);
  });

  it('a double baffle adds the outer baffle', () => {
    const p = one({ type: 'sealed', volumeL: 100 }, { doubleBaffle: true });
    expect(walls(D.layout3d(L.computeBuild(p), p))).toEqual(['back', 'baffle2', 'bottom', 'front', 'left', 'right', 'top']);
  });

  it('the left wall is at the low x side and the right at the high', () => {
    const p = one({ type: 'sealed', volumeL: 100 });
    const lay = D.layout3d(L.computeBuild(p), p);
    const x = (w: D.Wall): number => lay.boxes.find((b) => b.part === w)!.center[0];
    expect(x('left')).toBeLessThan(x('right'));
  });

  for (const shape of ['trapezoid', 'tower'] as const)
    it(`a ${shape} has each of its six walls once`, () => {
      const p = one({ type: 'sealed', volumeL: 100 }, { shape, taper: 0.6 });
      expect(walls(D.layout3d(L.computeBuild(p), p))).toEqual(['back', 'bottom', 'front', 'left', 'right', 'top']);
    });

  it('every hole marker names the wall it is cut in', () => {
    const p = one({ type: 'ported', volumeL: 100 });
    const lay = D.layout3d(L.computeBuild(p), p);
    expect(lay.discs.length).toBeGreaterThan(1);
    expect(lay.discs.every((d) => d.part === 'front')).toBe(true);
  });
});

describe('views', () => {
  const p = one({ type: 'sealed', volumeL: 100 });
  const v = L.computeBuild(p);
  const cab = v.bands[0]!.cabinets[0]!;
  const big = L.computeBuild(one({ type: 'sealed', volumeL: 300 })).bands[0]!.cabinets[0]!;

  it('the whole system comes first, then each band', () => {
    const views = D.views3d(v);
    expect(views[0]!.id).toBe('system');
    expect(views.slice(1).map((x) => x.label)).toEqual(v.bands.map((b) => (b.count > 1 ? `${b.name} (x${b.count})` : b.name)));
  });

  it('two identical cabinets in a band are one view, counted; a different one is its own view', () => {
    const same: L.BuildView = { ...v, bands: [{ ...v.bands[0]!, count: 1, cabinets: [cab, { ...cab, title: 'Copy' }] }] };
    const views = D.views3d(same);
    expect(views).toHaveLength(2);
    expect(views[1]!.label).toBe(`${v.bands[0]!.name} (x2)`);
    const mixed: L.BuildView = { ...v, bands: [{ ...v.bands[0]!, count: 2, cabinets: [cab, big] }] };
    const two = D.views3d(mixed);
    expect(two).toHaveLength(3);
    expect(two[2]!.label).toContain('(x2)');
    expect(two[2]!.cab).toBe(1);
  });

  it('a one-cabinet view draws only that cabinet, from x = 0', () => {
    const mixed: L.BuildView = { ...v, bands: [{ ...v.bands[0]!, count: 1, cabinets: [cab, big] }] };
    const all = D.layout3d(mixed, p);
    const only = D.layout3d(mixed, p, D.views3d(mixed)[2]);
    const panels = (lay: D.Layout3): number => lay.boxes.filter((b) => b.kind === 'panel').length;
    expect(panels(only)).toBe(6);
    expect(panels(all)).toBe(12);
    expect(only.extent[0]).toBeCloseTo(big.geometry.wO, 12);
    expect(only.extent[1]).toBeCloseTo(big.geometry.hO, 12);
  });
});
