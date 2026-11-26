// Copyright (C) 2026 Spinsycle
// SPDX-License-Identifier: AGPL-3.0-only
// How a driver sits in a baffle: the hole it needs, its frame's outside diameter, how deep it reaches behind the baffle, its motor
// and flange. A database driver gives its own numbers; anything it lacks (and every generic class) is estimated from the cone and
// flagged, so the 3D view can draw it as generic and the clearance check still has a body to test. Pure functions.
import { CUSTOM_CLASS, type Design, driverOf } from './model';
import type { DriverSnapshot } from './drivers/entry';
import { mountDepthCm } from './carsub';
import { FRONT_INFO } from './carfront';

export interface Mount {
  /** Baffle hole: diameter of a round hole (the width of an oval), m. */
  cutoutM: number;
  /** Frame (outer ring) diameter, m. */
  outsideM: number;
  /** From the baffle's front face to the back of the motor, m. */
  depthM: number;
  /** Motor (magnet) diameter, m. */
  motorM: number;
  /** Flange (ring) thickness, m. */
  flangeM: number;
  /** True when any of the hole, frame or depth is an estimate. */
  estimated: boolean;
}

/** Room kept clear behind a motor, m: a motor touching a wall gets no air and buzzes against it. */
export const MOTOR_CLEAR_M = 0.005;

/**
 * An estimated frame: the cut-out plus a ring 1 cm and 3 % of the cut-out wide all round (a 5.5 in woofer's 15 cm frame over its 12.7 cm
 * hole, a 12 in sub's 31 cm over 28 cm, a dome's 10 cm faceplate over 7.5 cm).
 */
export const FRAME_RING_M = 0.01;
export const FRAME_RING_PER_CUT = 0.03;

/** Cone diameter from Sd, m. */
export const coneOf = (sd: number): number => 2 * Math.sqrt(sd / Math.PI);

/** A cone driver's baffle hole is about this much wider than its cone (Sd counts half the surround; the basket is wider still). */
export const CUTOUT_PER_CONE = 1.12;
/** A dome or planar tweeter's faceplate hole is about the dome plus this, m. */
export const DOME_CUTOUT_EXTRA_M = 0.04;

/** The estimated baffle hole of a generic class: a car front class's own number, a dome's faceplate, or a cone's 1.12 times its diameter. */
export function classCutoutM(name: string, sd: number): number {
  const front = FRONT_INFO[name];
  if (front) return front.cutout.wCm / 100;
  return /dome|planar/i.test(name) ? coneOf(sd) + DOME_CUTOUT_EXTRA_M : coneOf(sd) * CUTOUT_PER_CONE;
}

/**
 * The mounting numbers of a driver of cone area `sd`, taken from `snap` where it has them. Estimates (a hole 1.12 times the cone,
 * a frame with a ring 1 cm plus 3 % of the hole wide, a depth half the cone plus 3 cm, a motor 0.55 times the frame) err deep, so a generic driver is more
 * likely to show a clash than to hide one. A class passes its own hole (`classCutM`, see classCutoutM) and, where known (the car
 * subs), its mounting depth (`classDepthM`).
 */
export function mountOf(sd: number, snap?: DriverSnapshot, classDepthM = 0, classCutM = 0): Mount {
  const cone = coneOf(sd);
  const cutoutM = snap?.cutoutWM ?? (classCutM > 0 ? classCutM : cone * CUTOUT_PER_CONE);
  const outsideM = snap?.outsideDiaM ?? cutoutM + 2 * (FRAME_RING_M + FRAME_RING_PER_CUT * cutoutM);
  const depthM = snap?.depthM ?? (classDepthM > 0 ? classDepthM : cone * 0.5 + 0.03);
  return {
    cutoutM,
    outsideM,
    depthM,
    motorM: Math.min(outsideM * 0.55, cutoutM * 0.95),
    flangeM: snap?.flangeM ?? Math.min(Math.max(outsideM * 0.04, 0.004), 0.015),
    estimated: snap?.cutoutWM === undefined || snap?.outsideDiaM === undefined || snap?.depthM === undefined,
  };
}

/** A design's driver as mounted: its own database numbers when it is a library driver. */
export const designMount = (d: Design): Mount => {
  const dr = driverOf(d);
  if (d.driverClass === CUSTOM_CLASS) return mountOf(dr.sd, d.libDriver);
  return mountOf(dr.sd, undefined, mountDepthCm(dr.name) / 100, classCutoutM(dr.name, dr.sd));
};

/** A design's driver name for the cut list and the bill of materials: the class, the library driver's own name, or Custom. */
/** A database driver's own price (the price list's currency), spread into a bill-of-materials driver entry; none for a class. */
export const driverPrice = (d: Design): { price?: number } => (d.driverClass === CUSTOM_CLASS && d.libDriver?.price !== undefined ? { price: d.libDriver.price } : {});

export function driverLabel(d: Design): string {
  if (d.driverClass === CUSTOM_CLASS && d.libDriver) return d.libDriver.name;
  return d.driverClass === CUSTOM_CLASS ? 'Custom driver' : `${driverOf(d).name} driver`;
}
