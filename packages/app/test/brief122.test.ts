// 1.22: the Brief learns everything added since 1.4: database drivers, the optional port, layout, loss, fill, radiator, line,
// horn-fold and build settings, the crossover alignment and order, and a Brief for the Crossover page.
import * as P from '@soundsystemdesigner/physics';
import { describe, expect, it } from 'vitest';
import * as B from '../src/brief';
import { DEFAULT_BUILD } from '../src/build';
import * as H from '../src/briefhome';
import * as X from '../src/briefxo';
import * as XO from '../src/crossover';
import * as M from '../src/model';
import * as O from '../src/ollama';
import type { DriverSnapshot } from '../src/drivers/entry';

type Obj = Record<string, any>;
const snap = (name: string, fs = 30): DriverSnapshot => ({ id: name, name, fs, re: 5.4, qes: 0.4, qms: 4.5, vasM3: 0.09, sd: 0.052, xmax: 0.008, pe: 400 });
const LIB: B.LibDriver[] = [
  { name: 'Acme W12', kind: 'woofer', snap: snap('Acme W12') },
  { name: 'Acme S15', kind: 'subwoofer', snap: snap('Acme S15', 25) },
  { name: 'Acme T1', kind: 'tweeter', snap: snap('Acme T1', 900) },
  { name: 'Acme C65', kind: 'coaxial', snap: snap('Acme C65', 70) },
  { name: '12 in', kind: 'woofer', snap: snap('12 in') }, // a class name: the class always wins
];
const ported = (more: Obj = {}): Obj => ({ driver: '15 in', type: 'ported', volumeL: 150, tuneHz: 38, portDiameterCm: 12, frontVolumeL: 10, ...more });
const design = (raw: Obj, opts: B.DesignOpts = {}) => B.validateDesign(raw, '$', false, opts);

describe('database drivers', () => {
  it('a library name becomes a Custom design carrying the snapshot; a class name stays the class', () => {
    const v = design(ported({ driver: 'Acme W12' }), { library: LIB });
    expect(v.ok).toBe(true);
    expect([v.value!.driverClass, v.value!.libDriver?.name]).toEqual([M.CUSTOM_CLASS, 'Acme W12']);
    expect(design(ported({ driver: '12 in' }), { library: LIB }).value!.driverClass).toBe(P.ALL_DRIVER_CLASSES.findIndex((d) => d.name === '12 in'));
    expect(design(ported({ driver: 'Acme W12' })).errors[0]).toContain('driver: expected one of');
  });
  it('the list is filtered by kind, class names dropped, capped at MAX_LIBRARY', () => {
    expect(B.libraryFor(LIB, ['tweeter']).map((l) => l.name)).toEqual(['Acme T1']);
    expect(B.libraryFor(LIB).map((l) => l.name)).not.toContain('12 in');
    const many = Array.from({ length: 60 }, (_, k) => ({ name: `D${k}`, kind: 'woofer', snap: snap(`D${k}`) }));
    expect(B.libraryFor(many)).toHaveLength(B.MAX_LIBRARY);
  });
  it('the schema enum and the prompt carry the library only when there is one', () => {
    const s = B.designSchema(true, { library: LIB }) as Obj;
    expect(s.properties.driver.enum).toEqual([...P.DRIVER_CLASSES.map((d) => d.name), 'Acme W12', 'Acme S15', 'Acme T1', 'Acme C65']);
    expect(B.systemPrompt('box', LIB)).toContain('"Acme S15": Fs 25 Hz');
    expect(B.systemPrompt('box')).not.toContain("user's own drivers");
    expect(B.systemPrompt('box', LIB)).toContain("The user's own drivers from their database");
    expect((B.systemSchema(LIB) as Obj).properties.bands.items.properties.design.properties.driver.enum).toContain('Acme W12');
  });
  it('a speaker takes library woofers and tweeters in their own groups only', () => {
    const sp = H.speakerSchema(LIB) as Obj;
    expect(sp.properties.slots.items.properties.driver.enum).toEqual(expect.arrayContaining(['Acme W12', 'Acme C65', 'Acme T1']));
    expect(sp.properties.slots.items.properties.driver.enum).not.toContain('Acme S15');
    const a = speakerAnswer();
    a.slots[0].driver = 'Acme W12';
    a.slots[1].driver = 'Acme T1';
    const v = H.validateSpeaker(a, LIB);
    expect(v.errors).toEqual([]);
    expect([v.value!.speaker.slots[0]!.design.libDriver?.name, v.value!.speaker.slots[1]!.design.libDriver?.name]).toEqual(['Acme W12', 'Acme T1']);
    a.slots[1].driver = 'Acme W12';
    expect(H.validateSpeaker(a, LIB).ok).toBe(false);
  });
  it('a car takes a library sub and library fronts', () => {
    const a = carAnswer();
    a.sub.driver = 'Acme S15';
    a.front = { enabled: true, type: 'component', mount: 'door', woofer: 'Acme W12', tweeter: 'Acme T1', airL: 20, depthCm: 9, openingCm: 15.2, ringCm: 1, xoverSubHz: 100, xoverTweeterHz: 2400 };
    const v = H.validateCar(a, LIB);
    expect(v.errors).toEqual([]);
    const c = v.value!.car;
    expect([c.design.libDriver?.name, c.front.wooferDriver?.name, c.front.tweeterDriver?.name]).toEqual(['Acme S15', 'Acme W12', 'Acme T1']);
    a.front = { ...a.front, type: 'coaxial', woofer: 'Acme C65' };
    expect(H.validateCar(a, LIB).value!.car.front.wooferDriver?.name).toBe('Acme C65');
    a.front.woofer = 'Acme W12'; // not a coaxial
    expect(H.validateCar(a, LIB).ok).toBe(false);
    expect((H.carSchema(LIB) as Obj).properties.front.properties.tweeter.enum).toContain('Acme T1');
    expect(H.carPrompt(LIB)).toContain('"Acme S15"');
  });
});

describe('optional design settings', () => {
  it('left out, the design is exactly what it was before 1.22', () => {
    const plain = design(ported()).value!;
    expect(plain).toEqual(M.sanitize({ ...M.DEFAULT_DESIGN, driverClass: 2, type: 'ported', volumeL: 150, tuneHz: 38, portDiameterCm: 12 }));
  });
  it('port shape: rect, slot (on a wall) or round on a ported box; ignored on a sealed one; auto sizing on or off', () => {
    expect([design(ported({ portShape: 'slot' })).value!.portShape, design(ported({ portShape: 'slot' })).value!.portOnWall]).toEqual(['rect', true]);
    expect([design(ported({ portShape: 'rect' })).value!.portShape, design(ported({ portShape: 'rect' })).value!.portOnWall]).toEqual(['rect', false]);
    expect(design(ported({ portShape: 'round' })).value!.portShape).toBe('round');
    expect(design({ ...ported({ portShape: 'slot' }), type: 'sealed' }).value!.portShape).toBe(M.DEFAULT_DESIGN.portShape);
    expect(design(ported({ portAuto: false })).value!.portAuto).toBe(false);
    expect(design(ported({ portShape: 'oval' })).errors[0]).toContain('portShape: expected one of');
    expect(design(ported({ portAuto: 'yes' })).errors[0]).toContain('portAuto: expected true or false');
  });
  it('QL, fill and the driver layout, each checked', () => {
    const v = design(ported({ qL: 10, fillPct: 50, driverLayout: { cols: 2, mount: 'out', pushPull: true, facing: 'down' } })).value!;
    expect([v.qL, v.fillPct]).toEqual([10, 50]);
    expect(v.layout).toEqual({ ...M.DEFAULT_LAYOUT, cols: 2, mount: 'out', pushPull: true, facing: 'down' });
    expect(design(ported({ driverLayout: { facing: 'down' } })).value!.layout).toEqual({ ...M.DEFAULT_LAYOUT, facing: 'down' });
    expect(design(ported({ qL: 60 })).errors[0]).toContain('qL: 60 is above');
    expect(design(ported({ fillPct: -1 })).errors[0]).toContain('fillPct');
    expect(design(ported({ driverLayout: { cols: 1.5 } })).errors[0]).toContain('cols: 1.5 is not a whole number');
    expect(design(ported({ driverLayout: { mount: 'side' } })).errors[0]).toContain('driverLayout.mount');
    expect(design(ported({ driverLayout: { pushPull: 1 } })).errors[0]).toContain('driverLayout.pushPull');
    expect(design(ported({ driverLayout: { facing: 'up' } })).errors[0]).toContain('driverLayout.facing');
    expect(design(ported({ driverLayout: 'x' })).errors[0]).toContain('driverLayout: expected an object');
  });
  it('a passive radiator takes its own area, compliance and mass; other boxes ignore them', () => {
    const pr = { driver: '12 in', type: 'passive', volumeL: 60, tuneHz: 40, portDiameterCm: 10, frontVolumeL: 10, pr: { sdpCm2: 800, vapL: 100, massG: 300 } };
    expect(design(pr).value!.pr).toEqual({ ...M.DEFAULT_DESIGN.pr, sdpCm2: 800, vapL: 100, massG: 300 });
    expect(design({ ...pr, type: 'sealed' }).value!.pr).toEqual(M.DEFAULT_DESIGN.pr);
    expect(design({ ...pr, pr: { massG: -5 } }).errors[0]).toContain('pr.massG');
    expect(design({ ...pr, pr: 3 }).errors[0]).toContain('pr: expected an object');
  });
  it("a line's kind, stuffing and length go over the app's sizing", () => {
    const base = { driver: '8 in', type: 'tqwt', volumeL: 100, tuneHz: 40, portDiameterCm: 10, frontVolumeL: 10 };
    const sized = design(base).value!.tl;
    const v = design({ ...base, tl: { kind: 'offset', stuffing: 'polyester', lengthCm: 250 } }).value!.tl;
    expect(v).toEqual({ ...sized, kind: 'offset', stuffing: 'polyester', lengthCm: 250 });
    expect(design({ ...base, tl: { kind: 'bent' } }).errors[0]).toContain('tl.kind');
    expect(design({ ...base, tl: { stuffing: 'wool' } }).errors[0]).toContain('tl.stuffing');
    expect(design({ ...base, tl: { lengthCm: 5 } }).errors[0]).toContain('tl.lengthCm');
    expect(design({ ...base, tl: [] }).errors[0]).toContain('tl: expected an object');
    expect(design({ ...ported(), type: 'sealed', tl: { stuffing: 'polyester', lengthCm: 250 } }).value!.tl).toEqual(M.DEFAULT_DESIGN.tl); // only a line takes them
  });
  it('a horn may be folded by hand: legs, depth and style', () => {
    const horn = { driver: '18 in', type: 'horn', volumeL: 1, tuneHz: 40, portDiameterCm: 10, frontVolumeL: 10, horn: { loading: 'rear', flare: 'exponential', cutoffHz: 50, t: 0.6, lengthM: 2, throatCm2: 600, mouthCm2: 6000, throatChamberL: 50, widthCm: 60, fold: true, legs: 4, depthCm: 120, foldStyle: 'tapered' } };
    const h = design(horn).value!.horn;
    expect([h.fold, h.legs, h.depthCm, h.foldStyle]).toEqual([true, 4, 120, 'tapered']);
    expect(design({ ...horn, horn: { ...horn.horn, legs: 9 } }).errors[0]).toContain('horn.legs');
    expect(design({ ...horn, horn: { ...horn.horn, fold: 'y' } }).errors[0]).toContain('horn.fold');
    expect(design({ ...horn, horn: { ...horn.horn, foldStyle: 'zig' } }).errors[0]).toContain('horn.foldStyle');
    expect(design({ ...horn, horn: { ...horn.horn, depthCm: 1 } }).errors[0]).toContain('horn.depthCm');
    const { fold: _f, legs: _l, depthCm: _d, foldStyle: _s, ...plain } = horn.horn;
    expect(design({ ...horn, horn: plain }).value!.horn.fold).toBe(M.DEFAULT_DESIGN.horn.fold);
  });
  it('the schema offers every optional setting and requires none of them', () => {
    const s = B.designSchema(true) as Obj;
    for (const k of ['portShape', 'portAuto', 'qL', 'fillPct', 'driverLayout', 'pr', 'tl']) expect(s.properties[k], k).toBeDefined();
    for (const k of ['portShape', 'portAuto', 'qL', 'fillPct', 'driverLayout', 'pr', 'tl']) expect(s.required).not.toContain(k);
    expect(s.properties.horn.properties.foldStyle.enum).toEqual(['stepped', 'tapered']);
    expect(s.properties.horn.required).not.toContain('fold');
    expect(B.systemPrompt('box')).toContain('"driverLayout"');
  });
});

describe('build options and the crossover shape', () => {
  const system = (more: Obj = {}, band: Obj = {}): Obj => ({ label: 'PA', note: 'Two bands.', nBands: 2, xoverHz: [100], lowestHz: 40, distanceM: 10, bands: [{ design: ported(), count: 1, series: 1, ampPowerW: 600, ampLoadOhm: 4, ampMinLoadOhm: 2, ...band }, { design: { driver: '12 in', type: 'sealed', volumeL: 50 }, count: 2, series: 1, ampPowerW: 400, ampLoadOhm: 4, ampMinLoadOhm: 2 }], ...more });
  it("a band's build: bracing, shape, taper, double baffle; left out it is the default", () => {
    const v = B.validateSystem(system({}, { build: { brace: 'window', shape: 'trapezoid', taper: 0.6, doubleBaffle: true } }));
    expect(v.errors).toEqual([]);
    expect(v.value!.project.bands[0]!.build).toMatchObject({ brace: 'window', shape: 'trapezoid', taper: 0.6, doubleBaffle: true });
    expect(B.validateSystem(system()).value!.project.bands[0]!.build).toEqual(DEFAULT_BUILD);
    expect(B.validateSystem(system({}, { build: { brace: 'x' } })).errors[0]).toContain('bands[0].build.brace');
    expect(B.validateSystem(system({}, { build: { shape: 'cone' } })).errors[0]).toContain('build.shape');
    expect(B.validateSystem(system({}, { build: { taper: 2 } })).errors[0]).toContain('build.taper');
    expect(B.validateSystem(system({}, { build: { doubleBaffle: 'y' } })).errors[0]).toContain('build.doubleBaffle');
    expect(B.validateSystem(system({}, { build: 1 })).errors[0]).toContain('build: expected an object');
    expect((B.systemSchema() as Obj).properties.bands.items.properties.build.properties.doubleBaffle).toEqual({ type: 'boolean' });
  });
  it('alignment and order set the crossover shape; Linkwitz-Riley takes even orders; left out it is LR4', () => {
    expect(B.validateSystem(system({ alignment: 'butterworth', order: 3 })).value!.project.xoShape).toMatchObject({ alignment: 'butterworth', order: 3 });
    expect(B.validateSystem(system({ order: 2 })).value!.project.xoShape).toMatchObject({ alignment: 'linkwitz-riley', order: 2 });
    expect(B.validateSystem(system({ alignment: 'bessel' })).value!.project.xoShape).toMatchObject({ alignment: 'bessel', order: 4 });
    expect(B.validateSystem(system()).value!.project.xoShape).toEqual(XO.DEFAULT_SHAPE);
    expect(B.validateSystem(system({ order: 3 })).errors[0]).toContain('even order');
    expect(B.validateSystem(system({ alignment: 'elliptic' })).errors[0]).toContain('alignment');
    expect(B.validateSystem(system({ order: 9 })).errors[0]).toContain('order: 9 is above');
    expect(B.validateSystem(system({ order: 2.5 })).errors[0]).toContain('not a whole number');
  });
  it("a speaker's build and crossover shape", () => {
    const a = speakerAnswer();
    a.build = { brace: 'single', shape: 'tower', taper: 0.7, doubleBaffle: true };
    a.alignment = 'bessel';
    a.order = 2;
    const sp = H.validateSpeaker(a).value!.speaker;
    expect([sp.brace, sp.boxShape, sp.taper, sp.doubleBaffle, sp.shape.alignment, sp.shape.order]).toEqual(['single', 'tower', 0.7, true, 'bessel', 2]);
    const plain = H.validateSpeaker(speakerAnswer()).value!.speaker;
    expect([plain.boxShape, plain.doubleBaffle, plain.shape]).toEqual(['box', false, XO.DEFAULT_SHAPE]);
  });
  it("a car's bracing and double baffle", () => {
    const a = carAnswer();
    a.build = { brace: 'single', doubleBaffle: true };
    const c = H.validateCar(a).value!.car;
    expect([c.build.brace, c.build.doubleBaffle]).toEqual(['single', true]);
    expect(H.validateCar({ ...carAnswer(), build: { doubleBaffle: 2 } }).ok).toBe(false);
  });
});

describe('the Crossover page brief', () => {
  const base = XO.sanitizeXo({ ...XO.DEFAULT_XO, ways: 2 });
  const answer = (more: Obj = {}): Obj => ({ label: 'Passive LR', note: 'One amp.', mode: 'passive', alignment: 'linkwitz-riley', order: 4, topology: 'sk-equal', series: 'E24', xoverHz: [2500], ...more });
  it('a valid answer sets the filter and points and keeps the drivers and ways', () => {
    const v = X.validateXo(answer(), base);
    expect(v.errors).toEqual([]);
    const xo = v.value!.xo;
    expect([xo.mode, xo.alignment, xo.order, xo.series, xo.xover[0], xo.ways]).toEqual(['passive', 'linkwitz-riley', 4, 'E24', 2500, 2]);
    expect(xo.drivers).toEqual(base.drivers);
    expect(X.validateXo(answer({ mode: 'active', topology: 'mfb' }), base).value!.xo.topology).toBe('mfb');
    expect(X.validateXo(answer({ series: 'E96' }), base).value!.xo.series).toBe('E96');
    expect(X.validateXo(answer({ series: 'none' }), base).value!.xo.series).toBe('none');
  });
  it('refuses what cannot be built, a wrong count of points, and points too close', () => {
    expect(X.validateXo(answer({ order: 6 }), base).errors.join()).toContain('passive network goes up to order');
    expect(X.validateXo(answer({ alignment: 'chebyshev', order: 2 }), base).errors.join()).toContain('even-order Chebyshev');
    expect(X.validateXo(answer({ order: 3 }), base).errors.join()).toContain('even orders only');
    expect(X.validateXo(answer({ xoverHz: [] }), base).errors.join()).toContain('needs 1');
    const three = XO.sanitizeXo({ ...XO.DEFAULT_XO, ways: 3 });
    expect(X.validateXo(answer({ xoverHz: [400, 440] }), three).errors.join()).toContain('1.2 times apart');
    expect(X.validateXo(answer({ xoverHz: [2500] }), three).errors.join()).toContain('a 3-way crossover needs 2');
    expect(X.validateXo(answer({ mode: 'active', xoverHz: [300, 2500] }), three).value!.xo.xover.slice(0, 2)).toEqual([300, 2500]);
    expect(X.validateXo(answer({ mode: 'hybrid', topology: 'x', series: 'E12', alignment: 'x' }), base).errors).toHaveLength(4);
    expect(X.validateXo('x', base).ok).toBe(false);
  });
  it('the schema asks for exactly the points the ways need; the prompt names the drivers; the metrics are finite', () => {
    const s = X.xoSchema(XO.sanitizeXo({ ...XO.DEFAULT_XO, ways: 3 })) as Obj;
    expect([s.properties.xoverHz.minItems, s.properties.xoverHz.maxItems]).toEqual([2, 2]);
    expect(X.xoPrompt(base)).toContain('2-way');
    expect(X.xoPrompt(base)).toContain(base.drivers[0]!.name || base.drivers[0]!.role);
    const m = X.xoMetricsOf(X.validateXo(answer(), base).value!.xo);
    expect(Number.isFinite(m.rmsFlatDb)).toBe(true);
  });
  it('the runner sends the crossover schema and prompt and validates against the page state', async () => {
    const bodies: Obj[] = [];
    const fetchFn: O.FetchFn = async (_u, init) => {
      bodies.push(JSON.parse(String(init!.body)));
      return new Response(JSON.stringify({ message: { role: 'assistant', content: JSON.stringify(answer()) } }), { status: 200 });
    };
    const r = await O.designVariant('crossover', 'one amp', B.FLAVOURS[0], { baseUrl: 'http://localhost:11434', model: 'm' }, fetchFn, undefined, { xo: base });
    expect(r.ok).toBe(true);
    expect((bodies[0]!.format as Obj).properties.topology).toBeDefined();
    expect(bodies[0]!.messages[0].content).toContain('crossovers');
  });
  it('the runner gives the library to every mode', async () => {
    const bodies: Obj[] = [];
    const fetchFn: O.FetchFn = async (_u, init) => {
      bodies.push(JSON.parse(String(init!.body)));
      return new Response(JSON.stringify({ message: { role: 'assistant', content: JSON.stringify({ label: 'S', note: 'n', ...ported({ driver: 'Acme W12' }) }) } }), { status: 200 });
    };
    const r = await O.designVariant('box', 'my woofer', B.FLAVOURS[0], { baseUrl: 'http://localhost:11434', model: 'm' }, fetchFn, undefined, { library: LIB });
    expect(r.ok).toBe(true);
    expect((bodies[0]!.format as Obj).properties.driver.enum).toContain('Acme W12');
    for (const mode of ['system', 'speaker', 'car'] as const) {
      bodies.length = 0;
      await O.designVariant(mode, 'x', B.FLAVOURS[0], { baseUrl: 'http://localhost:11434', model: 'm' }, fetchFn, undefined, { library: LIB });
      expect(bodies[0]!.messages[0].content, mode).toContain('Acme');
    }
  });
});

function speakerAnswer(): Obj {
  return {
    label: 'Bookshelf', note: 'A sealed two-way.', arrangement: 'two-way', baffleWidthCm: 20, baffleHeightCm: 34, xoverHz: [2500], chambers: 'shared', baffleStep: true, quantity: 2,
    slots: [
      { driver: '5.25 in', type: 'sealed', volumeL: 8, tuneHz: 50, portDiameterCm: 5, open: false },
      { driver: '1 in dome', type: 'sealed', volumeL: 0.5, tuneHz: 50, portDiameterCm: 5, open: false },
    ],
  };
}
function carAnswer(): Obj {
  return {
    label: 'Trunk sub', note: 'One 12 in sealed.', cabin: 'sedan',
    sub: { driver: '12 in car sub', type: 'sealed', volumeL: 40, tuneHz: 40, portDiameterCm: 10, frontVolumeL: 20, count: 1, series: 1, coils: 2, coilSeries: 1 },
    amp: { powerW: 500, loadOhm: 1, minLoadOhm: 1, bridged: false, class: 'd', subsonicHz: 25 },
    supply: { supplyV: 13.8, cableAwg: 4, cableM: 5, duty: 0.125, alternatorA: 120, otherLoadsA: 40 },
    space: { id: 'trunk-compact', shape: 'box', taper: 0.5 },
    front: { enabled: false },
  };
}
