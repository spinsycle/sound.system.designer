// 1.55: the Listen page model: sources, level matching at 1 kHz, and the impulse response of a real design.
import * as P from '@soundsystemdesigner/physics';
import { describe, expect, it } from 'vitest';
import { MATCH_HZ, levelMatchedIr, listenSources, matchGain } from '../src/listen';
import { DEFAULT_ROOM, roomSources, seatTransfers } from '../src/roomplan';
import * as S from '../src/system';

const project = S.sanitizeProject({ ...S.DEFAULT_PROJECT, nBands: 2 });
const sources = listenSources(project, [], DEFAULT_ROOM);
const db = (c: P.Cx): number => 20 * Math.log10(P.abs(c));
const delay = (f: number): P.Cx => P.cx(Math.cos((2 * Math.PI * f * P.IR_PREDELAY) / P.IR_FS), -Math.sin((2 * Math.PI * f * P.IR_PREDELAY) / P.IR_FS));

describe('listen sources (1.55)', () => {
  it('offers the system, the speaker, each active band and the room seats', () => {
    const ids = sources.map((s) => s.id);
    expect(ids).toEqual(expect.arrayContaining(['system', 'speaker', 'band:0', 'band:1', 'seat:0']));
    expect(ids).not.toContain('band:2');
  });
  it('every source answers with a finite response across the range', () => {
    for (const s of sources) for (const f of [20, 80, 1000, 16000]) expect(Number.isFinite(P.abs(s.response(f))), `${s.id} ${f}`).toBe(true);
  });
  it('the seat is bass only: its own response below 250 Hz, silent above 400 Hz', () => {
    const seat = sources.find((s) => s.id === 'seat:0')!;
    const at = seatTransfers(DEFAULT_ROOM, roomSources(project, []));
    expect(P.abs(P.add(seat.response(60), P.scale(at(60)[0]!, -1)))).toBeLessThan(1e-9);
    expect(P.abs(seat.response(500))).toBe(0);
    expect(P.abs(seat.response(2000))).toBe(0);
  });
});

describe('level matching and the impulse response (1.55)', () => {
  it('matches at 1 kHz', () => {
    expect(MATCH_HZ).toBe(1000);
  });
  it('scales a response to 1 at its matching frequency, and leaves a silent one alone', () => {
    const h = (f: number): P.Cx => P.cx(3 + f / 1000, 4);
    expect(P.abs(P.scale(h(MATCH_HZ), matchGain(h)))).toBeCloseTo(1, 12);
    expect(P.abs(P.scale(h(80), matchGain(h, 80)))).toBeCloseTo(1, 12);
    expect(matchGain(() => P.cx(0))).toBe(1);
  });
  it('two different designs play at the same level at 1 kHz', () => {
    for (const id of ['system', 'speaker', 'band:0']) {
      const src = sources.find((s) => s.id === id)!;
      const ir = levelMatchedIr(src);
      expect(Math.abs(db(P.responseOfTaps(ir, MATCH_HZ))), id).toBeLessThan(0.2);
    }
  });
  it('the seat is matched where it has sound (80 Hz), not at 1 kHz', () => {
    const src = sources.find((s) => s.id === 'seat:0')!;
    expect(src.matchHz).toBe(80);
    expect(Math.abs(db(P.responseOfTaps(levelMatchedIr(src), 80)))).toBeLessThan(0.2);
  });
  it('the taps of the PA system give its response back within 0.2 dB from 30 Hz to 18 kHz', () => {
    const src = sources.find((s) => s.id === 'system')!;
    const g = matchGain(src.response);
    const ir = levelMatchedIr(src);
    for (const f of [30, 60, 100, 300, 1000, 3000, 8000, 14000, 18000]) {
      const want = P.mul(P.scale(src.response(f), g), delay(f));
      expect(Math.abs(db(P.responseOfTaps(ir, f)) - db(want)), `${f} Hz`).toBeLessThan(0.2);
    }
  });
});
