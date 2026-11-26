// Prompt-tuning harness against a real local model. Skipped unless OLLAMA_EVAL=1:
//   OLLAMA_EVAL=1 npx vitest run brief-eval            (set OLLAMA_MODEL to try another model)
// Twenty-four fixed briefs (the sixteen of v1.4, then eight for the v1.9 box types), every variant; it reports how often the validator accepted the first answer, the second, or neither.
// OLLAMA_EVAL_ONLY=new runs only the eight v1.9 briefs; OLLAMA_EVAL_ONLY=v122 only the twelve 1.22 briefs (each also checks the answer used
// the feature it asks for, reported as `used`).
import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FLAVOURS, type BriefMode, type LibDriver, boxMetricsOf, metricsOf } from '../src/brief';
import { type XoAnswer, xoMetricsOf } from '../src/briefxo';
import { DEFAULT_XO, type XoState, sanitizeXo } from '../src/crossover';
import type { DriverSnapshot } from '../src/drivers/entry';
import type { Design } from '../src/model';
import { designVariant } from '../src/ollama';
import type { SystemAnswer } from '../src/brief';
import { type CarAnswer, type SpeakerAnswer, carMetricsOf, speakerMetricsOf } from '../src/briefhome';

const snap = (name: string, fs: number, sd: number, vasL: number, pe: number): DriverSnapshot => ({ id: name, name, fs, re: 5.6, qes: 0.42, qms: 5, vasM3: vasL / 1000, sd, xmax: 0.008, pe });
/** A small made-up database: the 1.22 briefs name these. */
const LIB: LibDriver[] = [
  { name: 'Acme S15', kind: 'subwoofer', snap: snap('Acme S15', 26, 0.085, 150, 600) },
  { name: 'Acme W65', kind: 'woofer', snap: snap('Acme W65', 55, 0.0133, 18, 80) },
  { name: 'Acme T1', kind: 'tweeter', snap: snap('Acme T1', 900, 0.0008, 0.01, 40) },
];
const xo = (ways: number): XoState => sanitizeXo({ ...DEFAULT_XO, ways });
type V = Record<string, any>;

const ALL: { mode: BriefMode; text: string; isNew?: boolean; v122?: boolean; used?: (v: V) => boolean; ways?: number }[] = [
  { mode: 'system', text: 'A two-way PA for a 200-person room: an 18 in ported sub and 12 in tops.' },
  { mode: 'system', text: 'A compact three-way active system for a small club, about 60 people, with a horn-loaded high end.' },
  { mode: 'system', text: 'A Jamaican-style four-way sound system stack with scoop bass bins and horn mids for an outdoor dance, with plenty of bass.' },
  { mode: 'system', text: 'A single full-range speaker for a coffee shop, quiet and small.' },
  { mode: 'box', text: 'A sealed 12 in box for a studio monitor wedge.' },
  { mode: 'box', text: 'A ported box for one 15 in driver, tuned for deep bass at a dance.' },
  { mode: 'box', text: 'A band-pass subwoofer box using an 18 in driver.' },
  { mode: 'box', text: 'A small high-frequency horn for a compression driver, crossed at 2 kHz.' },
  { mode: 'speaker', text: 'A small desktop speaker pair for a computer desk, sealed, about 14 cm wide.' },
  { mode: 'speaker', text: 'A slim floorstanding MTM tower for a living room, ported, about 100 cm tall.' },
  { mode: 'speaker', text: 'A three-way floorstander with a 10 in woofer for a big room, plenty of bass.' },
  { mode: 'speaker', text: 'A bookshelf 2.5-way speaker with two 5.25 in woofers and a dome tweeter.' },
  { mode: 'car', text: 'A single 12 in sealed sub in a sedan trunk, about 500 W, tight and musical.' },
  { mode: 'car', text: 'Two 10 in subs in a ported box for a hatchback, about 1000 W, loud.' },
  { mode: 'car', text: 'A shallow 10 in sub under the seat of a pickup truck, small and quiet, no fronts.' },
  { mode: 'car', text: 'A 12 in sub in a sedan trunk plus component door speakers, 6.5 in, a balanced daily system.' },
  // v1.9: the new box types
  { mode: 'box', isNew: true, text: 'A 6th-order band-pass subwoofer box for a 15 in driver, playing 35 to 70 Hz.' },
  { mode: 'box', isNew: true, text: 'An 8th-order band-pass subwoofer with the steepest possible sides for an 18 in driver, 40 to 90 Hz.' },
  { mode: 'box', isNew: true, text: 'A compact passive-radiator box for a 12 in woofer, no port.' },
  { mode: 'box', isNew: true, text: 'A tall TQWT tower for a full-range 8 in driver in a living room.' },
  { mode: 'system', isNew: true, text: 'A two-way system for a small hall: two 15 in 6th-order band-pass subs for 40 to 80 Hz and 12 in tops.' },
  { mode: 'speaker', isNew: true, text: 'A compact bookshelf 2-way with a 5.25 in woofer on a passive radiator instead of a port.' },
  { mode: 'car', isNew: true, text: 'Two 12 in subs in a 6th-order band-pass box in an SUV, about 1500 W, SPL, 30 to 60 Hz.' },
  { mode: 'car', isNew: true, text: 'A 10 in sub in a passive-radiator box for a small hatchback trunk, about 400 W.' },
  // 1.22: the features the Brief learned
  { mode: 'box', v122: true, text: 'A ported box for one 15 in driver with a slot port running along the bottom wall.', used: (v) => v.portShape === 'rect' && v.portOnWall === true },
  { mode: 'box', v122: true, text: 'A sealed 12 in box, fully stuffed with fibre fill.', used: (v) => v.fillPct > 0 },
  { mode: 'box', v122: true, text: 'A passive-radiator box for a 12 in woofer with a heavy 300 g radiator.', used: (v) => v.type === 'passive' && v.pr.massG > 0 },
  { mode: 'box', v122: true, text: 'A TQWT tower for an 8 in full-range driver, stuffed with polyester.', used: (v) => v.type === 'tqwt' && v.tl.stuffing === 'polyester' },
  { mode: 'box', v122: true, text: 'A folded scoop bass bin for an 18 in driver, folded into four legs.', used: (v) => v.type === 'horn' && v.horn.loading === 'rear' && v.horn.fold === true && v.horn.legs === 4 },
  { mode: 'box', v122: true, text: 'A ported 15 in subwoofer whose driver fires down at the floor.', used: (v) => v.layout.facing === 'down' },
  { mode: 'box', v122: true, text: 'A ported box for my Acme S15 subwoofer.', used: (v) => v.libDriver?.name === 'Acme S15' },
  { mode: 'system', v122: true, text: 'A two-way PA with window bracing and a double baffle on every box, crossed with a 3rd-order Butterworth.', used: (v) => v.project.xoShape.alignment === 'butterworth' && v.project.xoShape.order === 3 && v.project.bands.slice(0, v.project.nBands).every((b: V) => b.build.doubleBaffle === true && b.build.brace === 'window') },
  { mode: 'speaker', v122: true, text: 'A tapered tower 2-way floorstander with a double baffle.', used: (v) => v.speaker.boxShape === 'tower' && v.speaker.doubleBaffle === true },
  { mode: 'car', v122: true, text: 'My Acme S15 sub in a sealed box in a sedan trunk, with my Acme W65 woofers and Acme T1 tweeters as component door speakers.', used: (v) => v.car.design.libDriver?.name === 'Acme S15' && v.car.front.wooferDriver?.name === 'Acme W65' && v.car.front.tweeterDriver?.name === 'Acme T1' },
  { mode: 'crossover', v122: true, ways: 2, text: 'A passive two-way for one amplifier, gentle on the tweeter.', used: (v) => v.xo.mode === 'passive' },
  { mode: 'crossover', v122: true, ways: 3, text: 'An active three-way with steep 8th-order Linkwitz-Riley slopes.', used: (v) => v.xo.mode === 'active' && v.xo.order === 8 && v.xo.alignment === 'linkwitz-riley' },
];

// OLLAMA_EVAL_MODES=speaker,car runs only those modes
const MODES = process.env.OLLAMA_EVAL_MODES?.split(',');
const ONLY = process.env.OLLAMA_EVAL_ONLY;
const BRIEFS = ALL.filter((b) => (!MODES || MODES.includes(b.mode)) && (ONLY !== 'new' || b.isNew) && (ONLY !== 'v122' || b.v122));
const MODEL = process.env.OLLAMA_MODEL ?? 'llama3.1:8b';
const cfg = { baseUrl: 'http://localhost:11434', model: MODEL };

describe.skipIf(!process.env.OLLAMA_EVAL)('real model', () => {
  it('answers the fixed briefs', async () => {
    const rows: Record<string, unknown>[] = [];
    let first = 0;
    let second = 0;
    let failed = 0;
    let used = 0;
    let asked = 0;
    for (const b of BRIEFS) {
      for (const f of FLAVOURS) {
        const t0 = Date.now();
        const r = await designVariant(b.mode, b.text, f, cfg, fetch, undefined, { library: LIB, xo: xo(b.ways ?? 2) });
        const secs = Math.round((Date.now() - t0) / 1000);
        if (r.ok) {
          if (r.attempts === 1) first++;
          else second++;
          const m = b.mode === 'system' ? metricsOf((r.value as SystemAnswer).project) : b.mode === 'speaker' ? speakerMetricsOf((r.value as SpeakerAnswer).speaker) : b.mode === 'car' ? carMetricsOf((r.value as CarAnswer).car) : b.mode === 'crossover' ? xoMetricsOf((r.value as XoAnswer).xo) : boxMetricsOf(r.value as Design);
          const u = b.used ? b.used(r.value as V) : undefined;
          if (b.used) {
            asked++;
            if (u) used++;
          }
          rows.push({ brief: b.text.slice(0, 40), flavour: f.id, attempts: r.attempts, secs, ...(u === undefined ? {} : { used: u }), ...m });
        } else {
          failed++;
          rows.push({ brief: b.text.slice(0, 40), flavour: f.id, attempts: r.attempts, secs, errors: r.errors.slice(0, 3) });
        }
        console.log(JSON.stringify(rows[rows.length - 1]));
      }
    }
    const summary = { model: MODEL, first, second, failed, total: first + second + failed, used, asked };
    console.log('SUMMARY ' + JSON.stringify(summary));
    if (process.env.OLLAMA_EVAL_OUT) writeFileSync(process.env.OLLAMA_EVAL_OUT, JSON.stringify({ summary, rows }, null, 2));
    expect(summary.total).toBe(BRIEFS.length * 3);
  }, 3_600_000);
});
