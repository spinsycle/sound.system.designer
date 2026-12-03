// Copyright (C) 2026 Spinsycle
// SPDX-License-Identifier: AGPL-3.0-only
// The home speaker build: cabinet, cut-list inputs, air-speed fit and baffle geometry (split from buildlist.ts in 1.58).
import * as P from '@soundsystemdesigner/physics';
import { baffleDepthOf, boxWallsOf, outerOf } from './build';
import { type BaffleGeo, arrangementOf, slotLabel } from './loudspeaker';
import { type Mount, MOTOR_CLEAR_M, designMount, driverLabel, driverPrice } from './mount';
import { type Design, portForSpeed, portLabel, portSpeedOf, driverOf, isIso, portLengthOf, prOf } from './model';
import type { Project } from './system';
import { formatLength } from './units';
import { withT, rectPortParts, holePositions, HOLE_MARGIN, HOLE_GAP, MIN_INTERIOR, MIN_DEPTH, ceilTenth, Cutout, Hole, Cabinet, BandBuild, fl, portBuilt, portCut, portDispOf, driversPer, isoBuild, fitHoles, floorWarning, wallsWithHoles, placeDrivers, taperHoleNarrow, taperLining, sizeOf, frameRing, gridHoles, fmtCm, FIT_SPEEDS, portsFit, speedText, speedWarning, frontOutline } from './buildlist';

/**
 * A tapered box whose baffle (the wide end: wI wide, hI high inside) is fixed: only the depth follows from the air. `solveTaper` scales
 * proportions, so the depth proportion that makes the scale 1 is found by passes (the braces' wood depends on the size).
 */
function solveTaperFixedBaffle(vNet: number, disp: number, wI: number, hI: number, taper: number, axis: P.TaperAxis, t: number, brace: P.Brace, shelfFrac: readonly number[] = [], braceFrac?: readonly number[]): P.TaperGeometry {
  let g = P.solveTaper(vNet, disp, wI, hI, 1, taper, axis, t, brace, shelfFrac, braceFrac);
  for (let pass = 0; pass < 8; pass++) {
    const rd = (vNet + disp + g.braceM3 + g.shelfM3) / (((1 + taper) / 2) * wI * hI);
    g = P.solveTaper(vNet, disp, wI, hI, rd, taper, axis, t, brace, shelfFrac, braceFrac);
  }
  return g;
}

/**
 * One cabinet for a loudspeaker: the baffle is the size asked for, the depth follows from the air its chambers hold plus
 * everything inside (drivers, port tubes, chamber partitions, braces). Drivers sit centred across the baffle in the
 * arrangement's order from the top, the whole stack a third of the way down; ports go under the lowest driver.
 */
export function speakerBuild(p: Project): BandBuild {
  const sp = p.speaker;
  const arr = arrangementOf(sp.arrangement);
  const name = 'Speaker';
  const u = p.units;
  const t = p.shop.thicknessMm / 1000;
  const outerT = outerOf(sp, p.shop.thicknessMm);
  const warnings: string[] = [];
  // a board per wall (1.48), rectangular cabinets only: the baffle size you asked for is the outside, so the inside loses each wall's own
  const bw0 = boxWallsOf(sp, t);
  const bwRect = bw0 && sp.boxShape === 'box' ? bw0 : undefined;
  if (bw0 && !bwRect) warnings.push(`${name}: a board per panel is for a rectangular cabinet; this ${sp.boxShape === 'trapezoid' ? 'trapezoid' : 'tower'} is built from the wall material throughout.`);
  const W = bwRect ?? P.sameWalls(t);
  const wI = Math.max(sp.baffleWidthCm / 100 - 2 * W.sides, MIN_INTERIOR);
  const hI = Math.max(sp.baffleHeightCm / 100 - W.top - W.bottom, MIN_INTERIOR);
  const drivers: BandBuild['drivers'] = [];
  const ports: BandBuild['ports'] = [];
  const prHoles: Cutout[] = [];
  const diameters: number[] = [];
  const mounts: Mount[] = [];
  let air = 0;
  let disp = 0;
  const isoParts: NonNullable<BandBuild['parts']> = [];
  arr.slots.forEach((spec, k) => {
    const s = sp.slots[k]!;
    const d = s.design;
    const driver = driverOf(d);
    const dname = driverLabel(d);
    drivers.push({ name: dname, qty: spec.count * driversPer(d), ...driverPrice(d) });
    const m = designMount(d);
    mounts.push(m);
    diameters.push(m.cutoutM);
    const iso = isoBuild(d, spec.count, m, t);
    isoParts.push(...iso.parts);
    disp += spec.count * P.driverDisplacementMount(driver.sd, d.layout.mount === 'out') + iso.disp;
    // an open-baffle driver has no chamber, and a tweeter has its sealed back built in: neither adds air or a partition
    if (s.open || spec.role === 'tweeter') return;
    air += d.volumeL / 1000;
    if (d.type === 'bandpass' || d.type === 'bandpass6' || d.type === 'bandpass8' || d.type === 'horn' || d.type === 'tline' || d.type === 'tqwt') warnings.push(`${slotLabel(arr, k)}: a ${d.type} slot is built as a sealed chamber here; the cut list has no ${d.type === 'horn' ? 'horn' : d.type === 'tline' || d.type === 'tqwt' ? 'line' : 'divider'}. Use sealed, ported or passive radiator.`);
    if (d.type === 'passive') {
      // one radiator for each driver of the slot, each in its share of the air; its hole goes on the baffle with the others
      const each: Design = { ...d, volumeL: d.volumeL / spec.count };
      const pr = prOf(each);
      const prDia = 2 * Math.sqrt(pr.radiator.sdp / Math.PI);
      for (let i = 0; i < spec.count; i++) {
        prHoles.push({ kind: 'driver', diameterM: prDia });
        disp += P.driverDisplacementMount(pr.radiator.sdp, false);
      }
      drivers.push({ name: `Passive radiator, ${fmtCm(prDia * 100)} cm cone`, qty: spec.count });
      warnings.push(pr.addedKg >= 0 ? `${slotLabel(arr, k)}: add ${Math.round(pr.addedKg * 1000)} g to each passive radiator (clay, lead or a metal weight stuck to the centre) to tune the box to ${Math.round(d.tuneHz)} Hz; check the tuning by measuring the impedance dip and adjust.` : `${slotLabel(arr, k)}: each passive radiator alone is heavier than ${Math.round(d.tuneHz)} Hz needs (it tunes to ${Math.round(pr.fbHz)} Hz). Use a lighter or more compliant radiator.`);
    }
    if (d.type === 'ported') {
      for (let i = 0; i < spec.count; i++) {
        const lengthM = portLengthOf(d, d.volumeL / spec.count);
        if (!(lengthM > 0)) {
          warnings.push(`${slotLabel(arr, k)}: the port does not fit (its length comes out negative), so the cut list has no port tube. Fix the tuning, diameter or volume.`);
          break;
        }
        const built = portBuilt(d, lengthM);
        ports.push(built);
        disp += portDispOf(built, t, outerT);
      }
    }
  });
  // chambers in baffle order from the top: a shared slot is one chamber (where it first appears), separate ones one per driver
  const chamberAir: number[] = [];
  const seen = new Set<number>();
  for (const k of arr.layout) {
    const s = sp.slots[k]!;
    const spec = arr.slots[k]!;
    if (s.open || spec.role === 'tweeter') continue;
    if (sp.chambers === 'separate') chamberAir.push(s.design.volumeL / spec.count);
    else if (!seen.has(k)) {
      seen.add(k);
      chamberAir.push(s.design.volumeL);
    }
  }
  const partitions = Math.max(chamberAir.length - 1, 0);
  // the other brace kinds (1.33) in a rectangular cabinet; the magnet support reaches the deepest driver
  const spExtra = sp.extraBraces ?? [];
  const spReach = Math.max(0, ...mounts.map((m) => m.depthM - W.front + MOTOR_CLEAR_M));
  let braces = 0;
  let nBraces = 0;
  let dI = MIN_DEPTH;
  for (let pass = 0; pass < 8; pass++) {
    // the shelves are wI x dI x t each, so their wood grows with the depth: solve for it directly
    dI = Math.max((air + disp + braces) / (wI * Math.max(hI - partitions * W.inner, MIN_INTERIOR)), MIN_DEPTH);
    nBraces = P.braceCount(sp.brace, dI);
    braces = nBraces * P.braceVolume(wI, hI, W.inner) + P.extraBracesVolume(spExtra, wI, hI, dI, W.inner, spReach);
  }
  // a trapezoid or tower: the baffle is its wide end; it needs one chamber, one column, a baffle facing front and the ports under the drivers
  const lay1 = sp.slots[0]!.design.layout;
  const wantShape = sp.boxShape;
  const taperOk = lay1.cols <= 1 && lay1.facing === 'front';
  // the air above each chamber partition, as a share of all of it: where the shelves go
  const totalAir = chamberAir.reduce((a, b) => a + b, 0);
  let running = 0;
  const shelfFrac = chamberAir.slice(0, -1).map((a) => (running += a) / totalAir);
  const tg = wantShape !== 'box' && taperOk ? solveTaperFixedBaffle(air, disp, wI, hI, sp.taper, wantShape === 'trapezoid' ? 'plan' : 'height', t, sp.brace, shelfFrac, sp.braceAt) : undefined;
  if (wantShape !== 'box' && !tg) warnings.push(`${name}: the ${wantShape === 'trapezoid' ? 'trapezoid' : 'tapered tower'} shape needs one column of drivers and a baffle facing front; this has ${lay1.cols > 1 ? 'several columns' : 'a baffle facing down'}, so it is built rectangular.`);
  if (tg) {
    dI = tg.dI;
    nBraces = tg.braces;
    warnings.push(`${name}: the ${tg.axis === 'plan' ? 'side walls angle in over the depth' : 'side walls lean in over the height'}: ${fl(tg.wideO, u)} wide at the ${tg.axis === 'plan' ? 'front' : 'bottom'}, ${fl(tg.narrowO, u)} at the ${tg.axis === 'plan' ? 'back' : 'top'}, ${fl(tg.dO, u)} deep, sides at ${tg.angleDeg.toFixed(1)} degrees (bevel the edges). The baffle is the wide end, so its width and height are the ones you asked for.`);
  }
  const g: P.BoxGeometry = tg
    ? { wI: tg.wideI, hI: tg.hI, dI: tg.dI, wO: tg.wideO, hO: tg.hO, dO: tg.dO, braces: tg.braces, braceAt: tg.braceAt, netM3: tg.netM3 }
    : P.outsideOf({ wI, hI, dI, wO: 0, hO: 0, dO: 0, braces: nBraces, braceAt: P.braceSpots(nBraces, dI, W.inner, sp.braceAt), netM3: wI * hI * dI - disp - braces - partitions * wI * dI * W.inner }, W);
  const panels = tg ? P.taperPanels(tg) : [...P.boxPanels(g, bwRect ?? t, false), ...withT(P.extraBracePanels(spExtra, wI, hI, dI, spReach), bwRect?.inner)];
  if (tg && spExtra.length) warnings.push(`${name}: the shelf, dowel, rib, corner, block and magnet braces are for a rectangular cabinet; this ${wantShape === 'trapezoid' ? 'trapezoid' : 'tower'} is built without them.`);
  if (partitions > 0 && !tg) panels.push({ name: 'Chamber partition', l: wI, w: dI, qty: partitions, ...(bwRect ? { t: bwRect.inner } : {}) });
  // each shelf sits where the air above it has run out: the interior is shared out in proportion to the chambers' air
  const shelves = tg ? tg.shelfAt : shelfFrac.map((f) => hI * f);

  // the holes: drivers in layout order from the top, then the ports. One column (the default) stacks them; more columns lay the
  // same order out row by row. A baffle facing down is the bottom panel, so its height is the depth.
  const lay0 = sp.slots[0]!.design.layout;
  const down = lay0.facing === 'down';
  const baffleH = down ? g.dO : g.hO;
  const pp = sp.portPos;
  // the back wall: the narrow end of a plan trapezoid, otherwise as wide as the baffle (a tower's back is a trapezoid like its front)
  const rearW = tg?.axis === 'plan' ? tg.narrowO : g.wO;
  const portHoles = ports.map(portCut);
  // a port under the drivers (the default) is part of the stack; one beside a driver or on the back is placed after it
  const below = pp.place === 'below';
  const slotHoles = below ? portHoles.filter((x) => x.onWall) : [];
  const stack: Cutout[] = [...arr.layout.map((k) => ({ kind: 'driver' as const, diameterM: diameters[k]!, mount: mounts[k]! })), ...(below ? portHoles.filter((x) => !x.onWall) : []), ...prHoles];
  let holes: Hole[];
  if (lay0.cols > 1) {
    holes = gridHoles(arr.layout.map((k) => ({ kind: 'driver' as const, diameterM: diameters[k]!, mount: mounts[k]! })), [...(below ? portHoles : []), ...prHoles], lay0.cols, g.wO, baffleH, W.sides, down ? W.back : W.bottom);
  } else {
    const room = (h: Cutout): number => h.diameterM + 2 * frameRing(h);
    const total = stack.reduce((a, h) => a + room(h), 0) + HOLE_GAP * Math.max(stack.length - 1, 0);
    let y = Math.max(HOLE_MARGIN - (stack[0] ? frameRing(stack[0]) : 0), (baffleH - total) / 3);
    const top = y;
    holes = stack.map((h) => {
      // a chamber shelf across this hole: the hole (and everything after it) moves down to clear the shelf by a hole gap, so each
      // driver sits wholly inside one chamber and no motor runs into a shelf. Shelves are measured from the top of the interior.
      if (!down) {
        for (const s of shelves) {
          const shelfTop = W.top + s - HOLE_GAP;
          const shelfBottom = W.top + s + W.inner + HOLE_GAP;
          if (y < shelfBottom && y + room(h) > shelfTop) y = shelfBottom;
        }
      }
      const cy = y + room(h) / 2;
      y += room(h) + HOLE_GAP;
      return { ...h, cx: g.wO / 2, cy };
    });
    // a slot lies on the bottom wall (or against a side when it stands up), not in the stack
    for (const sl of slotHoles) holes.push(sl.hM! > sl.wM! ? { ...sl, cx: W.sides + sl.wM! / 2, cy: baffleH / 2 } : { ...sl, cx: g.wO / 2, cy: baffleH - (down ? W.back : W.bottom) - sl.hM! / 2 });
    const bottom = holes.length ? Math.max(...holes.map((h) => h.cy + h.diameterM / 2)) : 0;
    const widest = Math.max(...stack.map((h) => h.diameterM));
    if (widest + 2 * HOLE_MARGIN > g.wO) warnings.push(`${name}: the ${fl(widest, u)} hole does not fit the ${formatLength(g.wO * 1000, u)} wide baffle. Make the baffle wider or choose a smaller driver.`);
    if (Math.max(top + total, bottom) + HOLE_MARGIN > baffleH + 1e-9) warnings.push(`${name}: the drivers and ports do not all fit the ${fl(baffleH, u)} high baffle. Make it taller.`);
  }
  let rearHoles: Hole[] | undefined;
  if (portHoles.length && !below) {
    const dx = pp.dxCm / 100;
    const dy = pp.dyCm / 100;
    if (pp.place === 'rear') {
      // on the back wall, seen from behind: a third of the way down, centred, then nudged
      rearHoles = portHoles.map((h, i) => ({ ...h, cx: rearW / 2 + dx + i * (sizeOf(h).w + HOLE_GAP), cy: baffleH / 3 + dy }));
    } else {
      // beside the first (top) or last (bottom) driver of the layout, on its right or left; further ports continue outwards
      const ref = holes[pp.place.startsWith('top') ? 0 : arr.layout.length - 1]!;
      const dir = pp.place.endsWith('right') ? 1 : -1;
      let edge = ref.cx + (dir * sizeOf(ref).w) / 2;
      portHoles.forEach((h) => {
        const w = sizeOf(h).w;
        edge += dir * HOLE_GAP;
        holes.push({ ...h, cx: edge + (dir * w) / 2 + dx, cy: ref.cy + dy });
        edge += dir * w;
      });
    }
  }
  if (lay0.cols > 1 || !below) fitHoles(name, holes, g.wO, baffleH, u, warnings);
  if (rearHoles) fitHoles(`${name} (back wall)`, rearHoles, rearW, baffleH, u, warnings);
  floorWarning(name, lay0, Math.max(...stack.map((h) => h.diameterM)), u, warnings);
  const parts = [...rectPortParts(ports, t), ...isoParts];
  const cab: Cabinet = { title: 'Cabinet', geometry: g, panels, cutouts: [...stack, ...slotHoles, ...(below ? [] : portHoles)], holes, ...(bwRect ? { walls: bwRect } : {}), ...(rearHoles ? { rearHoles } : {}), shelves, facing: down ? 'down' : 'front', clearanceM: down ? lay0.clearanceCm / 100 : 0, magnetOut: sp.slots.some((s) => s.design.layout.mount === 'out'), liningM2: tg ? taperLining(tg) : ceilTenth(2 * (g.wI * g.hI + g.wI * g.dI + g.hI * g.dI) - g.wI * g.hI), ...(tg ? { taper: tg } : {}), ...(!tg && spExtra.length ? { extraBraces: { items: spExtra, reachM: spReach } } : {}) };
  if (tg?.axis === 'height') {
    for (const h of [...holePositions(cab), ...holePositions(cab, true)]) {
      const wide = taperHoleNarrow(tg, h);
      if (wide !== null) warnings.push(`${name}: the ${fl(h.w, u)} ${h.kind === 'driver' ? 'driver' : 'port'} hole reaches ${fl(Math.max(wide - h.w, 0) / 2, u)} from the leaning side wall at its upper edge; the baffle is ${fl(wide, u)} wide there. Move it down, make the speaker taller or less tapered, or use a smaller hole.`);
    }
  }
  const sums = arr.slots.map((spec, k) => `${slotLabel(arr, k)}: ${driverOf(sp.slots[k]!.design).name}`);
  return { name, summary: `${arr.label}. ${sums.join(', ')}`, count: sp.quantity, driver: drivers[0]!.name, drivers, cabinets: [cab], horn: null, port: ports[0] ?? null, ports, warnings, ...(parts.length ? { parts } : {}) };
}

/** The home speaker with its ported slots sized for air speed (1.20): each at its driver's rated power, 17 m/s and up to 30 where the tube does not fit; the cabinet's depth comes from its air, so it does not grow. */
export function fitSpeaker(p: Project): BandBuild {
  const sp = p.speaker;
  const arr = arrangementOf(sp.arrangement);
  const frontM = baffleDepthOf(sp, p.shop.thicknessMm, sp.slots[0]!.design.layout.facing === 'down');
  const ported = arr.slots.map((spec, k) => ({ k, count: spec.count, s: sp.slots[k]! })).filter((x) => x.s.design.type === 'ported' && !x.s.open);
  const withSpeed = (speed: number): Project => ({
    ...p,
    speaker: {
      ...sp,
      slots: sp.slots.map((s, k) => {
        const x = ported.find((y) => y.k === k);
        return x && s.design.portAuto ? { ...s, design: portForSpeed(s.design, driverOf(s.design).pe, speed, s.design.volumeL / x.count) } : s;
      }),
    },
  });
  let q = p;
  let v = speakerBuild(p);
  let fits = portsFit(v, frontM);
  if (ported.some((x) => x.s.design.portAuto)) {
    for (const speed of FIT_SPEEDS) {
      q = withSpeed(speed);
      v = speakerBuild(q);
      fits = portsFit(v, frontM);
      if (fits) break;
    }
  }
  v.notes = [];
  for (const x of ported) {
    const des = q.speaker.slots[x.k]!.design;
    const power = driverOf(des).pe;
    const ps = portSpeedOf(des, power, des.volumeL / x.count);
    if (!ps) continue;
    v.notes.push(`${slotLabel(arr, x.k)}: port ${portLabel(des)}; ${speedText(ps, power, "the driver's rated power")}.`);
    const sw = speedWarning(slotLabel(arr, x.k), ps);
    if (sw) v.warnings.push(sw);
  }
  if (!fits) v.warnings.push('Speaker: a port tube is longer than the cabinet is deep (it must end a port\'s width short of the back wall). Make the baffle smaller so the cabinet gets deeper, use a narrower port, or put the port on the back.');
  return v;
}

/**
 * The speaker's front baffle for the diffraction model (1.50): its outside outline and where each slot's drivers sit on it, m from the
 * top-left, as the cut list places them (drivers moved by hand included). Null when the baffle fires at the floor.
 */
export function speakerBaffle(p: Project): BaffleGeo | null {
  const sp = p.speaker;
  const bb = fitSpeaker(p);
  const c = bb.cabinets[0]!;
  if (c.facing === 'down') return null;
  if (sp.driverAt?.length && !sp.slots.some((s) => isIso(s.design))) placeDrivers(c, sp.driverAt, bb.name, p.units, []);
  const front = wallsWithHoles(c).find((w) => w.wall === 'front');
  const layout = arrangementOf(sp.arrangement).layout;
  const spots = (front?.holes ?? []).filter((h) => h.kind === 'driver' && h.dk !== undefined && h.dk < layout.length).map((h) => ({ slot: layout[h.dk!]!, x: h.cx, y: h.cy }));
  return { outline: frontOutline(c), spots };
}
