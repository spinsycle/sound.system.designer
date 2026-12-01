// Room modes (v0.33): the shared vectors and the known results.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as P from '../src/index';

interface V { id: string; inputs: Record<string, number>; outputs: Record<string, number>; tol: { abs_db?: number; abs?: number; rel?: number } }
const vs = new Map((JSON.parse(readFileSync(new URL('./test-vectors.json', import.meta.url), 'utf8')) as { vectors: V[] }).vectors.map((v) => [v.id, v]));
const v = (id: string): V => vs.get(id)!;
const d = { lx: 5, ly: 4, lz: 3 };
const db = (h: P.Cx): number => 20 * Math.log10(P.abs(h));

describe('room modes (v0.33)', () => {
  it('axial modes and the count', () => {
    const m = P.roomModes(d, 250);
    const o = v('room_axial_modes').outputs;
    const hz = (n: number[]): number => m.find((x) => x.n.join() === n.join())!.hz;
    expect(hz([1, 0, 0])).toBeCloseTo(o.f_100!, 9);
    expect(hz([0, 1, 0])).toBeCloseTo(o.f_010!, 9);
    expect(hz([0, 0, 1])).toBeCloseTo(o.f_001!, 9);
    expect(m.length).toBe(o.n_modes);
  });
  it('a source at a node does not excite its mode', () => {
    const o = v('room_node').outputs;
    const m: P.Mode[] = [100, 200, 300].map((k) => ({ hz: 1, n: [k / 100, 0, 0], weight: 2 }));
    const s = P.modeShapes(m, d, [2.5, 0.3, 0.3]);
    expect(Math.abs(s[0]! - o.psi_100!)).toBeLessThan(1e-12);
    expect(Math.abs(s[1]! - o.psi_200!)).toBeLessThan(1e-12);
    expect(Math.abs(s[2]! - o.psi_300!)).toBeLessThan(1e-12);
  });
  it('response matches the reference', () => {
    const o = v('room_response').outputs;
    for (const f of [25, 34.3, 50, 80, 120, 200]) expect(Math.abs(db(P.roomH(f, d, 0.6, [0.3, 0.3, 0.3], [3.2, 2.1, 1.2])) - o[`db_${Math.trunc(f)}`]!)).toBeLessThan(1e-6);
  });
  it('two subs on opposite end walls do not excite the first length mode', () => {
    const o = v('room_two_subs').outputs;
    const m = P.roomModes(d);
    const f = v('room_two_subs').inputs.f!;
    const a = P.modeShapes(m, d, [0, 2, 1.5]);
    const b = P.modeShapes(m, d, [5, 2, 1.5]);
    const i = m.findIndex((x) => x.n.join() === '1,0,0');
    expect(Math.abs(a[i]! + b[i]!)).toBeLessThan(1e-12);
    expect(o.excitation).toBe(0);
    const seat = P.modeShapes(m, d, [1.1, 1.3, 1.2]);
    const ha = P.roomTransfer(f, m, a, seat, d, 0.6);
    const hb = P.roomTransfer(f, m, b, seat, d, 0.6);
    expect(Math.abs(db(ha) - o.db_one!)).toBeLessThan(1e-6);
    expect(Math.abs(db(P.add(ha, hb)) - o.db_two!)).toBeLessThan(1e-6);
  });
});
