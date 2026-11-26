// 1.30: a wedge's ports run square to its sloping baffle, as their holes do; a slot on the bottom lies level on the bottom panel.
import { describe, expect, it } from 'vitest';
import * as B from '../src/buildlist';
import * as C from '../src/carsub';
import * as D from '../src/layout3d';
import * as S from '../src/system';

const T = 0.018;
const wedge = (port: Partial<C.CarSub['design']>): S.Project => {
  const c = structuredClone(C.DEFAULT_CAR);
  c.shape = 'wedge';
  c.taper = 0.4;
  c.space = { id: 'none', wCm: 0, hCm: 0, dCm: 0 };
  c.build = { ...c.build, rw: 1.4, rh: 1, rd: 1.4 };
  c.design = { ...c.design, type: 'ported', tuneHz: 34, volumeL: 70, ...port, portAuto: false };
  return S.sanitizeProject({ ...S.DEFAULT_PROJECT, kind: 'car', car: C.sanitizeCar(c) });
};
const build = (p: S.Project) => {
  const v = B.computeBuild(p);
  return { v, cab: v.bands[0]!.cabinets[0]!, lay: D.layout3d(v, p) };
};
/** The direction a tube runs into the box: -z turned about x by its tilt. */
const dirOf = (tb: D.Tube3): [number, number] => [Math.sin(tb.tilt ?? 0), -Math.cos(tb.tilt ?? 0)];

describe('ports on a wedge', () => {
  for (const [name, port] of [
    ['round', { portShape: 'round', portDiameterCm: 8 }],
    ['rectangular', { portShape: 'rect', portWidthCm: 20, portHeightCm: 5 }],
  ] as const) {
    it(`a ${name} port runs along the baffle's inward normal`, () => {
      const { cab, lay } = build(wedge(port));
      const w = cab.wedge!;
      const delta = w.dBottomI - w.dTopI;
      const tb = lay.tubes[0]!;
      const [dy, dz] = dirOf(tb);
      expect(dy).toBeCloseTo(-delta / w.slantO, 12);
      expect(dz).toBeCloseTo(-w.hO / w.slantO, 12);
      // its front end sits on the sloping face
      expect(tb.center[2]).toBeCloseTo((-delta * tb.center[1]) / w.hO, 12);
    });
  }

  it('a rectangular duct never pokes out past the sloping face', () => {
    const { cab, lay } = build(wedge({ portShape: 'rect', portWidthCm: 20, portHeightCm: 8 }));
    const w = cab.wedge!;
    const delta = w.dBottomI - w.dTopI;
    const tb = lay.tubes[0]!;
    const tl = tb.tilt!;
    for (const pn of D.ductPanels(tb)) {
      for (const sb of [-1, 1]) {
        // the front corners of the panel, turned by the tilt
        const b = pn.off[1]! + (sb * pn.size[1]!) / 2;
        const zl = pn.off[2]! + pn.size[2]! / 2 - tb.length / 2;
        const y = tb.center[1] + b * Math.cos(tl) - zl * Math.sin(tl);
        const z = tb.center[2] + b * Math.sin(tl) + zl * Math.cos(tl);
        // in front of the face means z greater than the face's z at that height
        expect(z).toBeLessThanOrEqual((-delta * y) / w.hO + 1e-9);
      }
    }
  });

  it('the clearance check follows the tilt', () => {
    const { lay } = build(wedge({ portShape: 'round', portDiameterCm: 8 }));
    const tb = lay.tubes[0]!;
    const [dy, dz] = dirOf(tb);
    const mid: [number, number, number] = [tb.center[0], tb.center[1] + dy * (tb.length / 2), tb.center[2] + dz * (tb.length / 2)];
    expect(D.inTube(tb, mid)).toBe(true);
    // straight back from the front, where an untilted tube would be, lies outside a tilted one far enough down its length
    expect(D.inTube({ ...tb, tilt: 0 }, mid)).toBe(Math.abs(tb.center[1] - mid[1]) <= tb.radius);
  });

  it('the length is capped by the room along the normal, not the top depth', () => {
    const { cab, lay } = build(wedge({ portShape: 'round', portDiameterCm: 8 }));
    const hole = B.holePositions(cab).find((h) => h.kind === 'port')!;
    const room = B.wedgePortRoom(cab.wedge!, hole.cy, T);
    expect(lay.tubes[0]!.length).toBeLessThanOrEqual(room + 1e-12);
    expect(room).not.toBeCloseTo(cab.wedge!.dTopI, 3);
  });
});

describe('a slot on the bottom of a wedge', () => {
  const p = wedge({ portShape: 'rect', portWidthCm: 30, portHeightCm: 5, portOnWall: true });
  const { v, cab, lay } = build(p);
  const w = cab.wedge!;
  const k = w.slantO / w.hO;
  const hole = B.holePositions(cab).find((h) => h.kind === 'port')!;
  const tb = lay.tubes[0]!;

  it('lies level on the bottom panel, its real opening', () => {
    expect(tb.tilt ?? 0).toBe(0);
    expect(tb.rect).toEqual({ w: 0.3, h: expect.closeTo(0.05, 12), t: T, against: 'bottom' });
    expect(tb.center[1] - tb.rect!.h / 2).toBeCloseTo(T, 12);
  });

  it('is cut taller in the slope by slant / height, its bottom edge a wall up the slope', () => {
    expect(hole.h).toBeCloseTo(0.05 * k, 12);
    expect(hole.cy + hole.h / 2).toBeCloseTo(w.slantO - T * k, 12);
  });

  it('its front starts where its top meets the slope: nothing pokes out', () => {
    const delta = w.dBottomI - w.dTopI;
    const top = tb.center[1] + tb.rect!.h / 2;
    expect(tb.center[2]).toBeCloseTo((-delta * top) / w.hO, 12);
  });

  it('the cut list bevels the ends to the slope', () => {
    const deg = (Math.atan2(w.dBottomI - w.dTopI, w.hO) * 180) / Math.PI;
    const ends = v.cutList.find((r) => r.part.startsWith('Slot port (on the bottom wall): ends'))!;
    expect(ends.note).toContain(`bevel the front edges ${(Math.round(deg * 10) / 10).toString()} degrees`);
  });
});

describe('the room for a port behind a sloping baffle, worked by hand', () => {
  // 0.4 m tall, 0.5 m deep at the bottom and 0.2 m at the top: the slope is 0.5 m long, 3-4-5
  const w = { wI: 0.3, hI: 0.36, dBottomI: 0.5, dTopI: 0.2, wO: 0.34, hO: 0.4, slantO: 0.5, netM3: 0 };
  it('near the top it runs into the back: 0.26 m straight back is 0.325 m along the normal', () => {
    expect(B.wedgePortRoom(w, 0.1, 0.02)).toBeCloseTo(0.325, 12);
  });
  it('near the bottom it runs into the bottom panel first', () => {
    expect(B.wedgePortRoom(w, 0.45, 0.02)).toBeCloseTo((0.02 * 0.5) / 0.3, 12);
  });
  it('a level slot runs straight back', () => {
    expect(B.wedgePortRoom(w, 0.45, 0.02, true)).toBeCloseTo(0.47, 12);
  });
  it('an upright baffle has the whole depth at any height', () => {
    expect(B.wedgePortRoom({ ...w, dTopI: 0.5, slantO: 0.4 }, 0.35, 0.02)).toBeCloseTo(0.5, 12);
  });
});

describe('a port longer than the room is drawn to the room', () => {
  for (const port of [{ portShape: 'round', portDiameterCm: 12 }, { portShape: 'rect', portWidthCm: 30, portHeightCm: 5, portOnWall: true }] as const) {
    it(`${port.portShape}${'portOnWall' in port ? ' slot' : ''}`, () => {
      const { v, cab, lay } = build(wedge({ ...port, tuneHz: 20, volumeL: 40 }));
      const hole = B.holePositions(cab).find((h) => h.kind === 'port')!;
      const level = 'portOnWall' in port;
      const tb = lay.tubes[0]!;
      const back = level ? (tb.rect!.h / 2) * ((cab.wedge!.dBottomI - cab.wedge!.dTopI) / cab.wedge!.hO) : 0;
      const room = B.wedgePortRoom(cab.wedge!, hole.cy, T, level) - back;
      expect(v.bands[0]!.ports[0]!.lengthM).toBeGreaterThan(room);
      expect(tb.length).toBeCloseTo(room, 12);
    });
  }
});
