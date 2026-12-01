// Copyright (C) 2026 Spinsycle
// SPDX-License-Identifier: AGPL-3.0-only
// Voice-coil inductance in the acoustic response (spec: "Voice-coil inductance in the response", v0.29, app only).
import { type Cx, add, cx, div, jw, mul, scale } from './complex';

/**
 * The ratio of every acoustic output of a box (cone velocity, displacement, port flow) with a voice-coil inductance `le` (H) to the
 * same without it: Z0 / (Z0 + s le), Z0 = Re / (1 - Bl s x0) the input impedance without it, x0 the cone displacement per volt the
 * box function returns. Exact for any lumped box: the coil current is v Zmt / Bl whatever the electrical side.
 * ponytail: a real coil's inductance falls with frequency (eddy currents), so this overstates the roll-off a little.
 */
export function leFactor(f: number, x0: Cx, bl: number, re: number, le: number): Cx {
  if (le <= 0) return cx(1);
  const z0 = div(cx(re), add(cx(1), scale(mul(jw(f), x0), -bl)));
  return div(z0, add(z0, scale(jw(f), le)));
}
