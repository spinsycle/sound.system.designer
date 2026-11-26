// Copyright (C) 2026 Spinsycle
// SPDX-License-Identifier: AGPL-3.0-only
// Brief for the Crossover page (1.22): the model chooses active or passive, the alignment, order, active topology, the E-series
// and the crossover points; the drivers and the number of ways stay the page's own. Same rules as brief.ts: a strict validator,
// and the app's calculators judge the result.
import * as P from '@soundsystemdesigner/physics';
import { type Validated, fmtNum, isObj, num, text, unit } from './brief';
import { SERIES, XO_RANGES, type XoState, sanitizeXo } from './crossover';
import { type XoMetrics, ALIGN_NAME, metricsOf, variantProblem } from './xocompare';
import { computeCrossover, xoverUsed } from './crossover';

export interface XoAnswer {
  xo: XoState;
  label: string;
  note: string;
}

/** Strict check of a crossover answer against the page's current state (its drivers and number of ways). */
export function validateXo(raw: unknown, base: XoState): Validated<XoAnswer> {
  const errors: string[] = [];
  if (!isObj(raw)) return { ok: false, value: null, errors: ['expected an object'] };
  const label = text(raw.label, 'label', 40, errors);
  const note = text(raw.note, 'note', 240, errors);
  const mode = raw.mode === 'active' || raw.mode === 'passive' ? raw.mode : null;
  if (!mode) errors.push('mode: expected "active" or "passive"');
  const alignment = (P.ALIGNMENTS as readonly unknown[]).includes(raw.alignment) ? (raw.alignment as P.Alignment) : null;
  if (!alignment) errors.push(`alignment: expected one of ${P.ALIGNMENTS.map((a) => `"${a}"`).join(', ')}`);
  const order = num(raw.order, { label: 'Order', unit: '', min: 1, max: P.MAX_ORDER, linear: true }, 'order', errors);
  if (mode && alignment && order !== null) {
    const why = variantProblem({ mode, alignment, order });
    if (why) errors.push(`order: ${why}`);
  }
  const topology = (P.TOPOLOGIES as readonly unknown[]).includes(raw.topology) ? (raw.topology as P.Topology) : null;
  if (!topology) errors.push(`topology: expected one of ${P.TOPOLOGIES.map((t) => `"${t}"`).join(', ')}`);
  const series = (SERIES as readonly unknown[]).includes(raw.series) ? (raw.series as (typeof SERIES)[number]) : null;
  if (!series) errors.push(`series: expected one of ${SERIES.map((x) => `"${x}"`).join(', ')}`);
  const need = base.ways - 1;
  const xs: number[] = [];
  if (!Array.isArray(raw.xoverHz)) errors.push(`xoverHz: expected a list of ${need} crossover ${need === 1 ? 'frequency' : 'frequencies'} in Hz`);
  else {
    raw.xoverHz.forEach((x, i) => {
      const v = num(x, XO_RANGES.xover, `xoverHz[${i}]`, errors);
      if (v !== null) xs.push(v);
    });
    if (raw.xoverHz.length !== need) errors.push(`xoverHz: a ${base.ways}-way crossover needs ${need}, got ${raw.xoverHz.length}`);
    for (let i = 1; i < xs.length; i++) if (xs[i]! < xs[i - 1]! * 1.2) errors.push(`xoverHz: crossover points must rise and be at least 1.2 times apart (${fmtNum(xs[i - 1]!)} then ${fmtNum(xs[i]!)})`);
  }
  if (errors.length > 0 || !mode || !alignment || order === null || !topology || !series) return { ok: false, value: null, errors };
  const xo = sanitizeXo({ ...base, mode, alignment, order, topology, series, xover: [...xs, ...base.xover.slice(xs.length)], tuned: null });
  return { ok: true, value: { xo, label, note }, errors };
}

export function xoSchema(base: XoState): Record<string, unknown> {
  const need = base.ways - 1;
  return {
    type: 'object',
    properties: {
      label: { type: 'string', maxLength: 40 },
      note: { type: 'string', maxLength: 240 },
      mode: { type: 'string', enum: ['active', 'passive'] },
      alignment: { type: 'string', enum: [...P.ALIGNMENTS] },
      order: { type: 'integer', minimum: 1, maximum: P.MAX_ORDER },
      topology: { type: 'string', enum: [...P.TOPOLOGIES] },
      series: { type: 'string', enum: [...SERIES] },
      xoverHz: { type: 'array', items: { type: 'number', minimum: XO_RANGES.xover.min, maximum: XO_RANGES.xover.max }, minItems: need, maxItems: need },
    },
    required: ['label', 'note', 'mode', 'alignment', 'order', 'topology', 'series', 'xoverHz'],
  };
}

export function xoPrompt(base: XoState): string {
  const ways = base.drivers.slice(0, base.ways).map((d, k) => `- way ${k + 1}: ${d.name || d.role}, ${fmtNum(d.nomOhm)} ohm, Fs ${fmtNum(d.fsHz)} Hz${d.upperHz ? `, plays up to about ${fmtNum(d.upperHz)} Hz` : ''}, ${fmtNum(d.sensDb)} dB`).join('\n');
  const now = `${base.mode} ${ALIGN_NAME[base.alignment]} order ${base.order}, points ${base.xover.slice(0, base.ways - 1).map(fmtNum).join(', ')} Hz`;
  const example = `{"label":"Example","note":"Format example only, not a recommendation.","mode":"active","alignment":"linkwitz-riley","order":4,"topology":"sk-equal","series":"E24","xoverHz":[${Array.from({ length: base.ways - 1 }, (_, k) => [2500, 350, 120][base.ways - 2 - k] ?? 1000).join(',')}]}`;
  return `You design loudspeaker crossovers for a design program. You choose the filter only: the program computes the circuit, the parts and the response, so never calculate or claim results. Reply with one JSON object and nothing else, keeping every number inside its range. "label" is a name of at most 40 characters; "note" is one or two sentences saying why.\n\nThe crossover is ${base.ways}-way; its drivers are fixed (lowest first):\n${ways}\nIt is now: ${now}.\n\nThe object has "label", "note", "mode" ("active": line-level filters before one amplifier channel per way; "passive": coils and capacitors between one amplifier and the drivers), "alignment" (${P.ALIGNMENTS.map((a) => `"${a}"`).join(', ')}), "order" (1 to ${P.MAX_ORDER}: 6 dB per octave each; Linkwitz-Riley takes 2, 4, 6 or 8; passive goes up to ${P.MAX_PASSIVE_ORDER} and an even-order Chebyshev cannot be passive), "topology" (active filter circuit: "sk-equal" or "sk-unity" Sallen-Key, "mfb" multiple feedback, "state-variable"; give "sk-equal" for a passive one, it is ignored), "series" (${SERIES.map((x) => `"${x}"`).join(', ')}: the standard part values to snap to; "none" keeps the exact values) and "xoverHz" (${base.ways - 1} rising crossover ${base.ways === 2 ? 'frequency' : 'frequencies'}, each ${unit(XO_RANGES.xover)} and at least 1.2 times apart).\n\nRules: Linkwitz-Riley 4 is the usual choice: the drivers sum flat. A higher order protects a tweeter or a horn driver and narrows the overlap; Butterworth 3 or Linkwitz-Riley 2 suit a simple passive two-way; Bessel keeps the group delay smooth. Cross a tweeter at least twice its Fs and a woofer below where it beams (about 3 kHz for 5.25 in, 2 kHz for 8 in, 1.2 kHz for 10 in). Active is best when the brief allows several amplifier channels; passive when it wants one amplifier.\n\nFormat example (a different brief needs different numbers): ${example}`;
}

/** The figures shown in the compare table. */
export function xoMetricsOf(s: XoState): XoMetrics {
  return metricsOf(computeCrossover(s), xoverUsed(s));
}
