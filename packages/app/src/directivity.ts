// Copyright (C) 2026 Spinsycle
// SPDX-License-Identifier: AGPL-3.0-only
// A home speaker off axis (1.51, spec v0.28): every driver a piston at its place on the baffle with the baffle's diffraction, summed
// with its crossover leg, trim, polarity and offset, at both orbits; the spin curves from them; and each driver's own directivity
// index at the crossover points.
import * as P from '@soundsystemdesigner/physics';
import { type BaffleGeo, type Loudspeaker, baffleModelOf, loudspeakerEvaluator, slotLabel } from './loudspeaker';
import { measuredOf } from './model';

const N = 160;
/** Fewer points than the on-axis plot: 72 directions each. */
export const DIR_FREQS: readonly number[] = Array.from({ length: N }, (_, k) => 20 * 1000 ** (k / (N - 1)));
/** A driver's directivity index differing from its neighbour's by more than this at their crossover is warned. */
export const DI_STEP_DB = 2;

export interface SpeakerDirectivity {
  freqs: readonly number[];
  /** dB SPL at 1 m (as the on-axis plot): on axis and the spin curves. */
  on: number[];
  lw: number[];
  er: number[];
  sp: number[];
  pir: number[];
  /** Directivity indexes, dB: listening window over sound power, and over early reflections. */
  di: number[];
  erdi: number[];
  /** dB SPL at each angle of P.ORBIT_DEGS (rows) and frequency (columns), each orbit. */
  hor: number[][];
  ver: number[][];
  /** Each slot's own directivity index at its crossover points with the next slot up. */
  steps: { lower: string; upper: string; hz: number; lowerDi: number; upperDi: number }[];
  warnings: string[];
  notes: string[];
}

/** Why the page cannot show directivity, or null. */
export function directivityBlocked(sp: Loudspeaker, geo: BaffleGeo | null): string | null {
  const m = baffleModelOf(sp);
  if (m === 'step') return 'Directivity needs each driver on its baffle: set Baffle to Diffraction (or Off for a speaker in a wall).';
  if (!geo) return 'Directivity needs the cabinet laid out with its baffle facing the listener; a baffle facing the floor has none.';
  return null;
}

type Slot = ReturnType<typeof loudspeakerEvaluator>['slots'][number];

const AXIS: P.Dir = { x: 0, y: 0, z: 1 };
/** Most the measured-on-baffle correction may lift the pattern, as a ratio (12 dB), so a null of the simulated on-axis pattern the measurement does not share cannot blow it up. */
const MAX_CORRECTION = 4;

/**
 * For a driver measured on its baffle (1.53.1, spec v0.32) the measurement already holds the baffle's diffraction on axis, so off axis it is
 * that measurement times the simulated pattern's change from on axis: P(u) [(1 - w) P0 + w] / P0 above the splice, w the splice's weight.
 * This is the factor on P(u): (1 - w) + w / P0, limited to 12 dB.
 */
export function measuredPatternCorrection(w: number, p0: P.Cx): P.Cx {
  if (w === 0) return P.cx(1);
  const m = P.add(P.cx(1 - w), P.scale(P.cx(p0.re, -p0.im), w / Math.max(p0.re * p0.re + p0.im * p0.im, 1e-12)));
  const a = P.abs(m);
  return a > MAX_CORRECTION ? P.scale(m, MAX_CORRECTION / a) : m;
}

/**
 * A slot's own pattern factor seen from u: the mean over its drivers of each one's piston and baffle (`H`) with the phase of its place
 * on the baffle. In a wall there are no edges (an infinite baffle): the piston in front, nothing behind. A slot with no driver on the
 * front baffle is the simple step in every direction.
 */
function slotPattern(spots: { x: number; y: number; src: P.EdgeSource[] }[], ka: number, wall: boolean, radiusM: number, step: (f: number) => P.Cx) {
  return (f: number, u: P.Dir): P.Cx => {
    if (!spots.length) return step(f);
    const k = (2 * Math.PI * f) / P.C;
    let acc = P.cx(0);
    for (const s of spots) {
      const h = wall ? P.cx(u.z >= 0 ? P.pistonD(ka, Math.hypot(u.x, u.y)) : 0) : P.offAxis(f, s.src, u, ka, radiusM);
      const ph = k * (s.x * u.x + s.y * u.y);
      acc = P.add(acc, P.mul(h, P.cx(Math.cos(ph), Math.sin(ph))));
    }
    return P.scale(acc, 1 / spots.length);
  };
}

export function speakerDirectivity(sp: Loudspeaker, geo: BaffleGeo, freqs: readonly number[] = DIR_FREQS): SpeakerDirectivity {
  const wall = baffleModelOf(sp) === 'off';
  // the diffraction model's slots carry their baffle on axis; here the pattern replaces it, so the evaluator is asked for no baffle
  const ev = loudspeakerEvaluator({ ...sp, baffleStep: false }, null);
  const stepOf = loudspeakerEvaluator(sp, null).step;
  const radiusM = (sp.edgeRadiusMm ?? 0) / 1000;
  const pats = ev.slots.map((x: Slot, k) => {
    const spots = geo.spots.filter((s) => s.slot === k).flatMap((s) => {
      const src = P.edgeSources(geo.outline, s.x, s.y);
      return src ? [{ x: s.x, y: s.y, src }] : [];
    });
    const a = Math.sqrt(x.driver.sd / Math.PI);
    const meas = measuredOf(sp.slots[k]!.design);
    return { slot: x, a, spots, meas: meas?.onBaffle && !wall ? meas : null, p0: new Map<number, P.Cx>() };
  });
  const at = (f: number, u: P.Dir): P.Cx => {
    let sum = P.cx(0);
    for (const q of pats) {
      const ka = ((2 * Math.PI * f) / P.C) * q.a;
      let pat = slotPattern(q.spots, ka, wall, radiusM, stepOf)(f, u);
      if (q.meas && q.spots.length) {
        // a driver measured on its baffle: the measurement times the simulated pattern's change from on axis
        let p0 = q.p0.get(f);
        if (!p0) q.p0.set(f, (p0 = slotPattern(q.spots, ka, wall, radiusM, stepOf)(f, AXIS)));
        pat = P.mul(pat, measuredPatternCorrection(P.spliceWeight(f, q.meas.spliceHz), p0));
      }
      const ph = -2 * Math.PI * f * q.slot.delayS;
      sum = P.add(sum, P.mul(P.mul(q.slot.played(f), pat), P.cx(Math.cos(ph), Math.sin(ph))));
    }
    return sum;
  };
  const spl = (pa: number): number => P.splDb(Math.max(pa, 1e-12));
  const hor = P.ORBIT_DEGS.map((deg) => freqs.map((f) => P.abs(at(f, P.direction('hor', deg)))));
  const ver = P.ORBIT_DEGS.map((deg) => freqs.map((f) => P.abs(at(f, P.direction('ver', deg)))));
  const row = (plane: P.Plane, deg: number): number[] => {
    const i = P.ORBIT_DEGS.indexOf(deg === -180 ? 180 : deg);
    return plane === 'ver' && (deg === 0 || deg === 180) ? hor[i]! : (plane === 'hor' ? hor : ver)[i]!;
  };
  const spins = freqs.map((_, j) => P.spin((plane, deg) => row(plane, deg)[j]!));
  const on = row('hor', 0).map(spl);
  const lw = spins.map((s) => spl(s.lw));
  const sp2 = spins.map((s) => spl(s.sp));

  // each slot's own index at its crossover with the next one up (the box response cancels in a ratio of two of its own curves)
  const diOf = (q: (typeof pats)[number], f: number): number => {
    const ka = ((2 * Math.PI * f) / P.C) * q.a;
    const pat = slotPattern(q.spots, ka, wall, radiusM, stepOf);
    const s = P.spin((plane, deg) => P.abs(pat(f, P.direction(plane, deg))));
    return P.dB(s.lw / s.sp);
  };
  const pairs: [number, number, number][] = ev.arr.kind === 'partition' ? ev.xover.slice(0, ev.n - 1).map((fx, k) => [k, k + 1, fx]) : [[1, 2, ev.xover[1]!]];
  const steps = pairs.map(([lo, hi, hz]) => ({ lower: slotLabel(ev.arr, lo), upper: slotLabel(ev.arr, hi), hz, lowerDi: diOf(pats[lo]!, hz), upperDi: diOf(pats[hi]!, hz) }));
  const warnings = steps
    .filter((s) => Math.abs(s.lowerDi - s.upperDi) > DI_STEP_DB)
    .map((s) => `${s.lower} / ${s.upper} at ${Math.round(s.hz)} Hz: the ${s.lower.toLowerCase()} beams ${s.lowerDi > s.upperDi ? 'more' : 'less'} than the ${s.upper.toLowerCase()} there (directivity index ${s.lowerDi.toFixed(1)} against ${s.upperDi.toFixed(1)} dB), so the sound power ${s.lowerDi > s.upperDi ? 'dips' : 'bumps'} at the crossover. ${s.lowerDi > s.upperDi ? 'Cross lower, use a smaller' : 'Cross higher, or use a bigger'} ${s.lowerDi > s.upperDi ? s.lower.toLowerCase() : s.upper.toLowerCase()}, or a waveguide on the tweeter.`);
  const notes = [
    `Each driver is a rigid piston at its place on the baffle${wall ? ' in an infinite wall (nothing behind it)' : ', with the baffle’s edge diffraction'}; the drivers sum with their crossover legs, trims, polarity and offsets, so the drivers' spacing lobes off axis. Cone breakup, the cabinet's sides and the floor are not modelled.`,
    'Sound power and the in-room curve are estimates: the 70 points are weighted by the part of the sphere each stands for, derived from the geometry, not taken from the CTA-2034 standard’s own table.',
  ];
  const measured = ev.slots.map((x, k) => (measuredOf(sp.slots[k]!.design) ? slotLabel(ev.arr, k) : '')).filter(Boolean);
  if (measured.length) notes.push(`${measured.join(', ')}: on axis the response is your measurement above its splice; off axis it is that measurement times the simulated pattern's change from on axis (a piston with the baffle's diffraction). The measurement's own off-axis curves would be better: this is an estimate from the model.`);
  const unplaced = pats.filter((q) => !q.spots.length).map((q) => slotLabel(ev.arr, ev.slots.indexOf(q.slot)));
  if (unplaced.length) notes.push(`${unplaced.join(', ')}: not on the front baffle, taken as the same in every direction.`);
  return {
    freqs,
    on,
    lw,
    er: spins.map((s) => spl(s.er)),
    sp: sp2,
    pir: spins.map((s) => spl(s.pir)),
    di: lw.map((v, j) => v - sp2[j]!),
    erdi: lw.map((v, j) => v - spl(spins[j]!.er)),
    hor: hor.map((r) => r.map(spl)),
    ver: ver.map((r) => r.map(spl)),
    steps,
    warnings,
    notes,
  };
}

const fmtNum = (v: number, d: number): string => v.toFixed(d);
const fileSafe = (s: string): string => s.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '');

/**
 * Files for VituixCAD (1.51): each driver's response at every angle of both orbits (driver alone in its box, no crossover, about its
 * own centre: VituixCAD adds the places from its Drivers tab), each group's impedance, and a readme with the drivers' places. Response
 * files `<name>_hor_deg+30.frd`: the plane keyword before a signed angle, as VituixCAD's help gives for ARTA-style names; columns Hz,
 * dB SPL at 1 m for the reference voltage, phase in degrees. The vertical orbit leaves out 0 (VituixCAD takes hor 0 as the axis).
 */
export function vituixFiles(sp: Loudspeaker, geo: BaffleGeo, name: string, freqs: readonly number[] = SPEAKER_FREQS_FOR_EXPORT): { name: string; text: string }[] {
  const wall = baffleModelOf(sp) === 'off';
  const ev = loudspeakerEvaluator({ ...sp, baffleStep: false }, null);
  const radiusM = (sp.edgeRadiusMm ?? 0) / 1000;
  const files: { name: string; text: string }[] = [];
  const cx = geo.outline.reduce((a, p) => a + p[0], 0) / geo.outline.length;
  const cy = geo.outline.reduce((a, p) => a + p[1], 0) / geo.outline.length;
  const where: string[] = [];
  const base = fileSafe(name) || 'speaker';
  ev.slots.forEach((x, k) => {
    const label = slotLabel(ev.arr, k);
    const spots = geo.spots.filter((s) => s.slot === k);
    const a = Math.sqrt(x.driver.sd / Math.PI);
    const meas = measuredOf(sp.slots[k]!.design);
    const head = (what: string): string => `* Sound System Designer: ${label}, ${x.driver.name}, ${what}\n* Simulated, not measured: a rigid piston on a thin baffle${wall ? ' in a wall' : ' with edge diffraction'}\n`;
    files.push({
      name: `${base}_${fileSafe(label)}.zma`,
      text: head('impedance of one driver in its share of the air') + '* Hz\tohm\tdeg\n' + freqs.map((f) => { const z = x.z(f); return `${fmtNum(f, 2)}\t${fmtNum(P.abs(z), 4)}\t${fmtNum((Math.atan2(z.im, z.re) * 180) / Math.PI, 2)}`; }).join('\n') + '\n',
    });
    spots.forEach((s, n) => {
      const id = `${fileSafe(label)}${spots.length > 1 ? `-${n + 1}` : ''}`;
      const src = P.edgeSources(geo.outline, s.x, s.y);
      where.push(`${id}\t${x.driver.name}\tX ${fmtNum((s.x - cx) * 1000, 0)} mm\tY ${fmtNum((cy - s.y) * 1000, 0)} mm\tZ ${fmtNum(-x.s.backCm * 10, 0)} mm`);
      const one = (f: number): P.Cx => P.scale(x.box(f), 1 / x.spec.count);
      for (const plane of ['hor', 'ver'] as const) {
        for (const deg of P.ORBIT_DEGS) {
          if (plane === 'ver' && deg === 0) continue;
          const u = P.direction(plane, deg);
          const lines = freqs.map((f) => {
            const ka = ((2 * Math.PI * f) / P.C) * a;
            let h = wall || !src ? P.cx(u.z >= 0 ? P.pistonD(ka, Math.hypot(u.x, u.y)) : 0) : P.offAxis(f, src, u, ka, radiusM);
            if (meas?.onBaffle && !wall && src) h = P.mul(h, measuredPatternCorrection(P.spliceWeight(f, meas.spliceHz), P.offAxis(f, src, AXIS, ka, radiusM)));
            const p = P.mul(one(f), h);
            return `${fmtNum(f, 2)}\t${fmtNum(P.splDb(Math.max(P.abs(p), 1e-12)), 3)}\t${fmtNum((Math.atan2(p.im, p.re) * 180) / Math.PI, 2)}`;
          });
          files.push({ name: `${base}_${id}_${plane}_deg${deg >= 0 ? '+' : '-'}${Math.abs(deg)}.frd`, text: head(`${plane} ${deg} deg`) + '* Hz\tdB\tdeg\n' + lines.join('\n') + '\n' });
        }
      }
    });
  });
  files.push({
    name: `${base}_readme.txt`,
    text: [
      `Sound System Designer ${name}: simulated driver responses for VituixCAD.`,
      '',
      'Each driver: <name>_<driver>_hor_deg+NN.frd and _ver_deg+NN.frd from -170 to 180 degrees in 10 degree steps (VituixCAD takes hor 0 as the axis).',
      'The driver alone in its box (no crossover, no trim), on its own axis, at 1 m for the reference voltage of the app. Enter each driver’s place in VituixCAD’s Drivers tab:',
      'X across (right seen from the front), Y up, from the baffle’s centre; Z the voice coil’s offset (negative = behind).',
      '',
      ...where,
      '',
      'Impedance: <name>_<group>.zma, one driver in its share of the air.',
      'Simulated with a thin baffle and rigid pistons: no cone breakup, cabinet sides or floor. Check against measurements before you build a crossover on it.',
    ].join('\n'),
  });
  return files;
}

const NX = 400;
export const SPEAKER_FREQS_FOR_EXPORT: readonly number[] = Array.from({ length: NX }, (_, k) => 10 * 2400 ** (k / (NX - 1)));
