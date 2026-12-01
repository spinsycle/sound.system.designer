// 1.27: ports on the back wall are drawn, picked and moved like front ones; a home speaker's ports have one control (the 3D view),
// and an old nudge still places them until Reset ports clears it.
import { describe, expect, it } from 'vitest';
import * as B from '../src/buildlist';
import { parseOffset, withPortAt } from '../src/braceedit';
import * as D from '../src/layout3d';
import * as L from '../src/loudspeaker';
import * as S from '../src/system';

const speaker = (edit: (s: L.Loudspeaker) => void = () => {}): S.Project => {
  const s = L.defaultSpeaker('two-way');
  s.slots[0]!.design.type = 'ported';
  s.slots[0]!.design.tuneHz = 50;
  s.slots[0]!.design.portDiameterCm = 4;
  s.slots[0]!.design.portAuto = false;
  s.portPos = { place: 'rear', dxCm: 0, dyCm: 0 };
  edit(s);
  return S.sanitizeProject({ ...S.DEFAULT_PROJECT, kind: 'speaker', speaker: L.sanitizeLoudspeaker(s) });
};
const cab = (p: S.Project): B.Cabinet => B.computeBuild(p).bands[0]!.cabinets[0]!;
const rearPorts = (c: B.Cabinet): B.HolePos[] => B.holePositions(c, true).filter((h) => h.kind === 'port');

describe('a port on the back wall', () => {
  const p = speaker();
  const c = cab(p);

  it('is drawn as a tube from the back wall forward, and can be picked', () => {
    expect(B.frontPortCount(c)).toBe(0);
    expect(rearPorts(c)).toHaveLength(1);
    const tube = D.layout3d(B.computeBuild(p), p).tubes.find((t) => t.port?.wall === 'back')!;
    expect(tube).toBeDefined();
    expect(tube.forward).toBe(true);
    expect(tube.center[2]).toBeCloseTo(-c.geometry.dO, 12);
    expect(tube.port).toMatchObject({ k: 0, wall: 'back', dx: 0, dy: 0, eu: [-1, 0, 0], ev: [0, -1, 0] });
    // seen from behind, across is mirrored
    expect(tube.center[0]).toBeCloseTo(c.geometry.wO - rearPorts(c)[0]!.cx, 12);
  });

  it('moves by its offset, held inside the back wall', () => {
    const moved = cab(withPortAt(p, 0, { k: 0, n: 1, dxCm: 2, dyCm: 5 }));
    expect(rearPorts(moved)[0]!.cx - rearPorts(c)[0]!.cx).toBeCloseTo(0.02, 12);
    expect(rearPorts(moved)[0]!.cy - rearPorts(c)[0]!.cy).toBeCloseTo(0.05, 12);
    // the tube follows, mirrored (seen from behind), and reports where it landed
    const mp = withPortAt(p, 0, { k: 0, n: 1, dxCm: 2, dyCm: 5 });
    const tube = D.layout3d(B.computeBuild(mp), mp).tubes.find((t) => t.port?.wall === 'back')!;
    expect(tube.center[0]).toBeCloseTo(c.geometry.wO - rearPorts(moved)[0]!.cx, 12);
    expect(tube.port!.dx).toBeCloseTo(0.02, 12);
    expect(tube.port!.dy).toBeCloseTo(0.05, 12);
    const far = rearPorts(cab(withPortAt(p, 0, { k: 0, n: 1, dxCm: 500, dyCm: 0 })))[0]!;
    const { w, t } = B.baffleSize(c, true);
    expect(far.cx).toBeCloseTo(w - t - far.w / 2, 12);
  });

  it('on a plan trapezoid the back wall is the narrow end', () => {
    const tp = speaker((s) => {
      s.boxShape = 'trapezoid';
      s.taper = 0.6;
    });
    const c2 = cab(tp);
    expect(c2.taper?.axis).toBe('plan');
    expect(B.baffleSize(c2, true).w).toBeCloseTo(c2.taper!.narrowO, 12);
    const far = rearPorts(cab(withPortAt(tp, 0, { k: 0, n: 1, dxCm: 500, dyCm: 0 })))[0]!;
    expect(far.cx).toBeCloseTo(c2.taper!.narrowO - B.baffleSize(c2, true).t - far.w / 2, 12);
    expect(D.layout3d(B.computeBuild(tp), tp).tubes.some((t) => t.port?.wall === 'back')).toBe(true);
  });

  it('the back wall is as tall as the box even when the drivers fire down', () => {
    const down = speaker((s) => {
      s.slots[0]!.design.layout = { ...s.slots[0]!.design.layout, facing: 'down' };
    });
    const c3 = cab(down);
    expect(B.baffleSize(c3, true).h).toBeCloseTo(c3.geometry.hO, 12);
  });

  it('a moved back-wall port too close to a wall is warned, named as on the back wall', () => {
    const top = withPortAt(p, 0, { k: 0, n: 1, dxCm: 0, dyCm: -500 });
    expect(B.computeBuild(top).warnings.some((w) => w.includes('port 1 (back wall)') && w.includes('top wall'))).toBe(true);
    expect(B.computeBuild(p).warnings.some((w) => w.includes('back wall)'))).toBe(false);
  });

  it('seen from behind, its left and right walls swap', () => {
    const right = withPortAt(p, 0, { k: 0, n: 1, dxCm: 500, dyCm: 0 });
    expect(B.computeBuild(right).warnings.some((w) => w.includes('back wall)') && w.includes('left wall'))).toBe(true);
  });

  it('the clearance check sees a forward tube', () => {
    const tube = D.layout3d(B.computeBuild(p), p).tubes.find((t) => t.port?.wall === 'back')!;
    const [x, y, z] = tube.center;
    expect(D.inTube(tube, [x, y, z + tube.length / 2])).toBe(true);
    expect(D.inTube(tube, [x, y, z - 0.01])).toBe(false);
  });
});

describe('a slot on the back wall', () => {
  const slot = speaker((s) => {
    s.slots[0]!.design.portShape = 'rect';
    s.slots[0]!.design.portOnWall = true;
    s.slots[0]!.design.portWidthCm = 8;
    s.slots[0]!.design.portHeightCm = 2;
  });
  it('is not built against a wall there, so it moves both ways and is warned about every wall', () => {
    const c = cab(slot);
    expect(rearPorts(c)).toHaveLength(1);
    const moved = rearPorts(cab(withPortAt(slot, 0, { k: 0, n: 1, dxCm: 1, dyCm: 2 })))[0]!;
    expect(moved.cx - rearPorts(c)[0]!.cx).toBeCloseTo(0.01, 12);
    expect(moved.cy - rearPorts(c)[0]!.cy).toBeCloseTo(0.02, 12);
    expect(D.layout3d(B.computeBuild(slot), slot).tubes.find((t) => t.port?.wall === 'back')!.port!.slide).toBeUndefined();
    const low = withPortAt(slot, 0, { k: 0, n: 1, dxCm: 0, dyCm: 500 });
    expect(B.computeBuild(low).warnings.some((w) => w.includes('(back wall)') && w.includes('bottom wall'))).toBe(true);
  });
});

describe('a home speaker has one port control', () => {
  it('an old nudge (before 1.27) still places the ports', () => {
    const plain = speaker((s) => (s.portPos = { place: 'top-right', dxCm: 0, dyCm: 0 }));
    const nudged = speaker((s) => (s.portPos = { place: 'top-right', dxCm: 3, dyCm: 0 }));
    const at = (q: S.Project): B.HolePos => B.holePositions(cab(q)).find((h) => h.kind === 'port')!;
    expect(at(nudged).cx - at(plain).cx).toBeCloseTo(0.03, 12);
  });

  it('Reset ports clears the old nudge as well as the offsets', () => {
    const nudged = withPortAt(speaker((s) => (s.portPos = { place: 'top-right', dxCm: 3, dyCm: -2 })), 0, { k: 0, n: 1, dxCm: 1, dyCm: 1 });
    const reset = withPortAt(nudged, 0, undefined);
    expect(reset.speaker.portPos).toEqual({ place: 'top-right', dxCm: 0, dyCm: 0 });
    expect(reset.speaker.portAt).toBeUndefined();
    // moving a port leaves the old nudge alone (the move comes on top of where it is now)
    expect(withPortAt(nudged, 0, { k: 0, n: 1, dxCm: 2, dyCm: 0 }).speaker.portPos.dxCm).toBe(3);
  });
});

describe('typing an offset', () => {
  it('reads negative offsets, in millimetres and in inches with fractions', () => {
    expect(parseOffset('-60', 'mm')).toBe(-60);
    expect(parseOffset('−60', 'mm')).toBe(-60);
    expect(parseOffset('60', 'mm')).toBe(60);
    expect(parseOffset(' -1 1/2', 'in')).toBeCloseTo(-1.5, 12);
    expect(parseOffset('-', 'mm')).toBeNull();
  });
});
