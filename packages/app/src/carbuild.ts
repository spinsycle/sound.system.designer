// Copyright (C) 2026 Spinsycle
// SPDX-License-Identifier: AGPL-3.0-only
// The car subwoofer build and its front-speaker extras (split from buildlist.ts in 1.58).
import * as P from '@soundsystemdesigner/physics';
import { baffleDepthOf, boxWallsOf, outerOf } from './build';
import { type FrontRing, checkFront, ringOf, tweeterName, wooferName } from './carfront';
import { type CarSub, mountDepthCm } from './carsub';
import { designMount, driverLabel, driverPrice } from './mount';
import { portForSpeed, portLabel, portSpeedOf, driverOf, portLengthOf, prOf } from './model';
import { DEFAULT_PLACEMENT, type Band, type Project } from './system';
import { formatLength } from './units';
import { withT, sizeOf, rectPortParts, HOLE_MARGIN, ceilTenth, Cutout, Cabinet, BandBuild, fl, portBuilt, portCut, portDispOf, driversPer, isoBuild, fitHoles, floorWarning, pushPullSplit, slotSlide, braceShapeWarning, reachOf, bandBuild, gridHoles, fmtCm, fmtL, FIT_SPEEDS, FIT_GROW, wedgePortRoom, facesFit, portsFit, speedText, speedWarning } from './buildlist';

/** The front speakers of a car install: the checks they add, their drivers and the adapter ring parts. */
function carFrontExtras(fr: CarSub['front']): { ring: FrontRing | null; warnings: string[]; drivers: BandBuild['drivers']; parts: NonNullable<BandBuild['parts']> } {
  const ring = fr.enabled ? ringOf(fr) : null;
  const warnings: string[] = [];
  const drivers: BandBuild['drivers'] = [];
  const parts: NonNullable<BandBuild['parts']> = [];
  if (fr.enabled) {
    warnings.push(...checkFront(fr).warnings);
    const wName = wooferName(fr);
    drivers.push({ name: `${wName} (front, one each side)`, qty: 2, ...(fr.wooferDriver?.price !== undefined ? { price: fr.wooferDriver.price } : {}) });
    if (fr.type === 'component') drivers.push({ name: `${tweeterName(fr)} tweeter (front, one each side)`, qty: 2, ...(fr.tweeterDriver?.price !== undefined ? { price: fr.tweeterDriver.price } : {}) });
    if (ring) parts.push({ part: ring.title, l: ring.outer.wCm / 100, w: ring.outer.hCm / 100, qty: 2, note: `${fmtCm(ring.thicknessCm)} cm thick; cut ${ring.outer.kind === 'round' ? 'a round' : 'an oval'} ring: the size listed is the outside's bounding rectangle, the cut-out is ${ring.inner.kind === 'round' ? `${fmtCm(ring.inner.wCm)} cm round` : `${fmtCm(ring.inner.wCm)} x ${fmtCm(ring.inner.hCm)} cm oval`}` });
  }
  return { ring, warnings, drivers, parts };
}

/**
 * The car subwoofer enclosure: sealed or ported, one box shared by all the subs (each sees its share of the air, each ported
 * sub has its own port), rectangular or a wedge, checked against the space it has to fit. A band-pass install is built the
 * way a PA band-pass is, one box per sub.
 */
export function carBuild(p: Project): BandBuild {
  const c = p.car;
  const d = c.design;
  const name = 'Subwoofer';
  const u = p.units;
  const t = p.shop.thicknessMm / 1000;
  const driver = driverOf(d);
  const dname = driverLabel(d);
  if (d.type === 'bandpass' || d.type === 'bandpass6' || d.type === 'bandpass8') {
    // one box per sub: every volume of the install's air is shared out (the 8th-order box's inner front chamber too)
    const n = c.count;
    const band: Band = {
      design: { ...d, volumeL: d.volumeL / n, frontVolumeL: d.frontVolumeL / n, bp8: { ...d.bp8, innerVolumeL: d.bp8.innerVolumeL / n } },
      count: c.count,
      series: c.series,
      perBox: 1,
      ampPowerW: c.ampPowerW,
      ampLoadOhm: c.ampLoadOhm,
      ampMinLoadOhm: c.ampMinLoadOhm,
      build: c.build,
      trimDb: 0,
      delayMs: 0,
      invert: false,
      solo: false,
      mute: false,
      placement: DEFAULT_PLACEMENT,
    };
    const bb = bandBuild(band, name, p.shop, u);
    if (c.shape === 'wedge') bb.warnings.push(`${name}: a band-pass box is built rectangular; the wedge shape is for sealed, ported and passive-radiator boxes.`);
    // the boxes side by side against the vehicle space
    const g0 = bb.cabinets[0]!.geometry;
    const outsideAll: [number, number, number] = [g0.wO * n, g0.hO, g0.dO];
    const spc = c.space;
    const spaceDims: [number, number, number] | null = spc.id !== 'none' ? [spc.wCm / 100, spc.hCm / 100, spc.dCm / 100] : null;
    const fitsAll = !spaceDims || (outsideAll[0] <= spaceDims[0] + 1e-9 && outsideAll[1] <= spaceDims[1] + 1e-9 && outsideAll[2] <= spaceDims[2] + 1e-9);
    if (spaceDims && !fitsAll) bb.warnings.push(`${name}: ${n > 1 ? `the ${n} boxes side by side are` : 'the box is'} ${formatLength(outsideAll[0] * 1000, u)} x ${formatLength(outsideAll[1] * 1000, u)} x ${fl(outsideAll[2], u)} outside and the space is ${formatLength(spaceDims[0] * 1000, u)} x ${formatLength(spaceDims[1] * 1000, u)} x ${fl(spaceDims[2], u)}. Use a smaller box or another space.`);
    bb.fit = { fits: fitsAll, outside: outsideAll, space: spaceDims };
    const fx = carFrontExtras(c.front);
    bb.warnings.push(...fx.warnings);
    bb.drivers.push(...fx.drivers);
    if (fx.parts.length) bb.parts = [...(bb.parts ?? []), ...fx.parts];
    if (fx.ring) bb.rings = [fx.ring];
    return bb;
  }
  const warnings: string[] = [];
  if (d.type === 'horn' || d.type === 'tline' || d.type === 'tqwt') warnings.push(`${name}: ${d.type === 'horn' ? 'a horn' : d.type === 'tline' ? 'a transmission line' : 'a TQWT'} is built as a sealed box here (a car has no room for it). Use sealed, ported, passive radiator or band-pass.`);
  const ports: BandBuild['ports'] = [];
  const lay = d.layout;
  const side = lay.pushPull && lay.pushPullStyle === 'side' && c.count >= 2;
  const nOut = side ? (lay.mount === 'out' ? Math.ceil(c.count / 2) : Math.floor(c.count / 2)) : lay.mount === 'out' ? c.count : 0;
  const iso = isoBuild(d, c.count, designMount(d), t);
  let disp = (c.count - nOut) * P.driverDisplacementMount(driver.sd, false) + nOut * P.driverDisplacementMount(driver.sd, true) + iso.disp;
  if (d.type === 'ported') {
    for (let i = 0; i < c.count; i++) {
      const lengthM = portLengthOf(d, d.volumeL / c.count);
      if (!(lengthM > 0)) {
        warnings.push(`${name}: the port does not fit (its length comes out negative), so the cut list has no port tube. Fix the tuning, diameter or volume.`);
        break;
      }
      const built = portBuilt(d, lengthM);
      ports.push(built);
      disp += portDispOf(built, t, outerOf(c.build, p.shop.thicknessMm));
    }
  }
  const prHoles: Cutout[] = [];
  let prDriver: { name: string; qty: number } | null = null;
  if (d.type === 'passive') {
    // one radiator for each sub, each in its share of the air; the holes go on the baffle with the subs'
    const pr = prOf({ ...d, volumeL: d.volumeL / c.count });
    const prDia = 2 * Math.sqrt(pr.radiator.sdp / Math.PI);
    for (let i = 0; i < c.count; i++) {
      prHoles.push({ kind: 'driver', diameterM: prDia });
      disp += P.driverDisplacementMount(pr.radiator.sdp, false);
    }
    prDriver = { name: `Passive radiator, ${fmtCm(prDia * 100)} cm cone`, qty: c.count };
    warnings.push(pr.addedKg >= 0 ? `${name}: add ${Math.round(pr.addedKg * 1000)} g to each passive radiator (clay, lead or a metal weight stuck to the centre) to tune the box to ${Math.round(d.tuneHz)} Hz; check the tuning by measuring the impedance dip and adjust.` : `${name}: each passive radiator alone is heavier than ${Math.round(d.tuneHz)} Hz needs (it tunes to ${Math.round(pr.fbHz)} Hz). Use a lighter or more compliant radiator.`);
  }
  const vNet = d.volumeL / 1000;
  const o = c.build;
  const wedge = c.shape === 'wedge';
  const dm = designMount(d);
  const driverDia = dm.cutoutM;
  const split = side ? { front: c.count, back: 0 } : pushPullSplit(c.count, lay.pushPull);
  if (lay.pushPull && c.count < 2) warnings.push(`${name}: push-pull needs at least two subs; this install has one.`);
  if (lay.pushPull && c.count % 2 === 1) warnings.push(`${name}: push-pull works in pairs; ${c.count} subs leaves one unpaired on the front.`);
  const down = lay.facing === 'down' && !wedge;
  if (lay.facing === 'down' && wedge) warnings.push(`${name}: a wedge box cannot fire down; it is built firing front.`);
  const frontDrivers0: Cutout[] = Array.from({ length: split.front }, (_, i) => ({ kind: 'driver', diameterM: driverDia, mount: dm, ...(side ? { magnetOut: (i < Math.ceil(c.count / 2)) === (lay.mount === 'out') } : {}) }));
  const rearDrivers0: Cutout[] = Array.from({ length: split.back }, () => ({ kind: 'driver', diameterM: driverDia, mount: dm }));
  let g: P.BoxGeometry;
  let panels: P.Panel[];
  let cabWedge: P.WedgeGeometry | undefined;
  let baffleH: number;
  let outside: [number, number, number];
  let lining: number;
  let carReach = 0;
  // a board per wall (1.48)
  const bw = boxWallsOf(o, t);
  const W = bw ?? P.sameWalls(t);
  if (wedge) {
    const w = P.solveWedge(vNet, disp, o.rw, o.rh, o.rd, c.taper, W);
    cabWedge = w;
    g = { wI: w.wI, hI: w.slantO - W.top - W.bottom, dI: w.dBottomI, wO: w.wO, hO: w.slantO, dO: w.dBottomI + W.front + W.back, braces: 0, netM3: w.netM3 };
    panels = P.wedgePanels(w, bw);
    baffleH = w.slantO;
    outside = [w.wO, w.hO, w.dBottomI + W.front + W.back];
    lining = ceilTenth(w.wI * w.hI + w.wI * w.dBottomI + w.wI * w.dTopI + w.hI * (w.dBottomI + w.dTopI));
  } else {
    carReach = reachOf(frontDrivers0, W.front);
    const g0 = P.solveBox(vNet, disp, o.rw, o.rh, o.rd, W.inner, o.brace, false, o.braceAt, o.extraBraces ?? [], carReach);
    g = bw ? P.outsideOf(g0, bw) : g0;
    panels = [...P.boxPanels(g, bw ?? t, false), ...withT(P.extraBracePanels(o.extraBraces ?? [], g.wI, g.hI, g.dI, carReach), bw?.inner)];
    baffleH = g.hO;
    outside = [g.wO, g.hO, g.dO];
    lining = ceilTenth(2 * (g.wI * g.hI + g.wI * g.dI + g.hI * g.dI) - g.wI * g.hI);
  }
  if (down) baffleH = g.dO;
  let holes = gridHoles(frontDrivers0, [...ports.map(portCut), ...prHoles], lay.cols, g.wO, baffleH, W.sides, down ? W.back : W.bottom);
  if (cabWedge) {
    // a slot on the bottom of a wedge lies level on the bottom panel (1.30): its opening in the slope is taller by slant / height
    const k = cabWedge.slantO / cabWedge.hO;
    holes = holes.map((h) => (slotSlide(h) === 'x' ? { ...h, hM: h.hM! * k, cy: baffleH - (W.bottom + h.hM! / 2) * k } : h));
  }
  const rearHoles = rearDrivers0.length ? gridHoles(rearDrivers0, [], lay.cols, g.wO, baffleH) : undefined;
  const cutouts: Cutout[] = holes.map((h) => ({ kind: h.kind, diameterM: h.diameterM, shape: h.shape, wM: h.wM, hM: h.hM, ...(h.mount ? { mount: h.mount } : {}), ...(h.onWall ? { onWall: true } : {}) }));
  // the holes must stay inside the baffle with a margin: the placement starts at the margin when a row is wider than the baffle
  const ext = holes.map((h) => ({ ...sizeOf(h), cx: h.cx, cy: h.cy }));
  const left = Math.min(...ext.map((h) => h.cx - h.w / 2));
  const right = Math.max(...ext.map((h) => h.cx + h.w / 2));
  const topEdge = Math.min(...ext.map((h) => h.cy - h.h / 2));
  const bottomEdge = Math.max(...ext.map((h) => h.cy + h.h / 2));
  if (left < HOLE_MARGIN - 1e-9 || right > g.wO - HOLE_MARGIN + 1e-9) warnings.push(`${name}: the holes in a row do not fit the ${formatLength(g.wO * 1000, u)} wide baffle. Make the box wider or use fewer or smaller subs.`);
  if (topEdge < HOLE_MARGIN - 1e-9 || bottomEdge > baffleH - HOLE_MARGIN + 1e-9) warnings.push(`${name}: the sub${ports.length ? 's and ports' : 's'} do not fit the ${fl(baffleH, u)} high baffle. Make the box taller${wedge ? ' or less sloped' : ''}.`);
  if (rearHoles) fitHoles(name, rearHoles, g.wO, baffleH, u, warnings);
  floorWarning(name, { ...lay, facing: down ? 'down' : 'front' }, driverDia, u, warnings);
  // the driver needs depth behind the baffle: the shallowest part of the box is the top of a wedge
  const need = mountDepthCm(driver.name) / 100;
  const depth = cabWedge ? Math.min(cabWedge.dBottomI, cabWedge.dTopI) : g.dI;
  if (need > 0 && depth < need) warnings.push(`${name}: the box is ${fl(depth, u)} deep inside and this driver needs about ${fl(need, u)} behind the baffle. Make it deeper or choose a shallow-mount sub.`);

  // a port runs along the depth of the box: one longer than the inside is deep has to be folded
  const longest = ports.length ? Math.max(...ports.map((x) => x.lengthM)) : 0;
  const portRoom = cabWedge ? Math.min(...holes.filter((h) => h.kind === 'port').map((h) => wedgePortRoom(cabWedge!, h.cy, W.bottom, slotSlide(h) === 'x'))) : g.dI;
  if (longest > portRoom + 1e-9) warnings.push(`${name}: the ports are ${fl(longest, u)} long and the box ${cabWedge ? `has ${fl(portRoom, u)} of room behind the baffle` : `is ${fl(portRoom, u)} deep inside`}. Fold them (a bent tube or a slot port), use a narrower port, tune higher or add air.`);
  const sp = c.space;
  const limited = sp.id !== 'none';
  const space: [number, number, number] | null = limited ? [sp.wCm / 100, sp.hCm / 100, sp.dCm / 100] : null;
  const fits = !space || (outside[0] <= space[0] + 1e-9 && outside[1] <= space[1] + 1e-9 && outside[2] <= space[2] + 1e-9);
  if (space && !fits) warnings.push(`${name}: the box is ${formatLength(outside[0] * 1000, u)} x ${formatLength(outside[1] * 1000, u)} x ${fl(outside[2], u)} outside and the space is ${formatLength(space[0] * 1000, u)} x ${formatLength(space[1] * 1000, u)} x ${fl(space[2], u)}. Use Fit to the space, a smaller box, or a wedge.`);

  // the front speakers: the adapter rings they sit on, and what the fit check says
  const fx = carFrontExtras(c.front);
  warnings.push(...fx.warnings);
  const frontDrivers = fx.drivers;
  const ring = fx.ring;
  if (wedge && o.extraBraces?.length) warnings.push(braceShapeWarning(name));
  const parts: NonNullable<BandBuild['parts']> = [...iso.parts, ...rectPortParts(ports, t, cabWedge ? (Math.atan2(cabWedge.dBottomI - cabWedge.dTopI, cabWedge.hO) * 180) / Math.PI : undefined), ...fx.parts];
  const cab: Cabinet = { title: wedge ? 'Wedge box' : 'Box', geometry: g, panels, cutouts, holes, ...(bw ? { walls: bw } : {}), ...(rearHoles ? { rearHoles } : {}), facing: down ? 'down' : 'front', magnetOut: lay.mount === 'out', clearanceM: down ? lay.clearanceCm / 100 : 0, wedge: cabWedge, outside, liningM2: lining, ...(!wedge && o.extraBraces?.length ? { extraBraces: { items: o.extraBraces, reachM: carReach } } : {}) };
  const sum = `${c.count > 1 ? `${c.count} x ` : ''}${driver.name}, ${fmtL(d.volumeL)} L ${d.type}${wedge ? ' wedge' : ''}`;
  return { name, summary: sum, count: 1, driver: dname, drivers: [{ name: dname, qty: c.count * driversPer(d), ...driverPrice(d) }, ...(prDriver ? [prDriver] : []), ...frontDrivers], cabinets: [cab], horn: null, port: ports[0] ?? null, ports, warnings, fit: { fits, outside, space }, parts, rings: ring ? [ring] : [] };
}

/** The car subwoofer with its port sized for air speed (1.20): at the amplifier's power shared over the subs, 17 m/s and up to 30 where the tube does not fit the box. */
export function fitCar(p: Project): BandBuild {
  const c = p.car;
  const d = c.design;
  if (d.type !== 'ported') return carBuild(p);
  const power = c.ampPowerW / c.count;
  const chamberL = d.volumeL / c.count;
  const frontM = baffleDepthOf(c.build, p.shop.thicknessMm, d.layout.facing === 'down');
  let des = d;
  let grow = 1;
  let v = carBuild(p);
  if (d.portAuto) {
    search: for (const g of FIT_GROW) {
      for (const speed of g === 1 ? FIT_SPEEDS : [P.PORT_SPEED_MAX]) {
        des = portForSpeed(d, power, speed, chamberL);
        grow = g;
        v = carBuild({ ...p, car: { ...c, design: des, build: { ...c.build, rd: c.build.rd * g } } });
        if (portsFit(v, frontM) && (g === 1 || facesFit(v))) break search;
      }
    }
    if (!(portsFit(v, frontM) && (grow === 1 || facesFit(v)))) {
      grow = 1;
      des = portForSpeed(d, power, P.PORT_SPEED_MAX, chamberL);
      v = carBuild({ ...p, car: { ...c, design: des } });
    }
  }
  const ps = portSpeedOf(des, power, chamberL)!;
  v.notes = [`Subwoofer: port ${portLabel(des)}; ${speedText(ps, power, "the amplifier's power shared over the subs")}.`];
  if (grow > 1 + 1e-9) v.notes.push(`Subwoofer: the port did not fit at ${P.PORT_SPEED_MAX} m/s, so the box is ${Math.round((grow - 1) * 100)} % deeper than its proportions (the air is the same; the tuning holds). Check it still fits the space.`);
  const sw = speedWarning('Subwoofer', ps);
  if (sw) v.warnings.push(sw);
  return v;
}
