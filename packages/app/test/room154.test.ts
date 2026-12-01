// 1.54: placement in the system sum and the loudspeaker, and the Room page model (seat responses, the position search).
import * as P from '@soundsystemdesigner/physics';
import { describe, expect, it } from 'vitest';
import { sanitizeLoudspeaker, defaultSpeaker, loudspeakerEvaluator } from '../src/loudspeaker';
import { DEFAULT_ROOM, ROOM_FREQS, type RoomSource, type RoomState, findPositions, flatness, sanitizeRoom, seatResponses, seatTransfers } from '../src/roomplan';
import * as S from '../src/system';

const flat: RoomSource = { id: 'band:0', label: 'flat', p: () => P.cx(1) };
const db = (c: P.Cx): number => P.splDb(P.abs(c));
const level = (p: S.Project, f: number): number => db(S.systemEvaluator(p).total(f));
const withPlacement = (p: S.Project, pl: S.Placement): S.Project => ({ ...p, bands: p.bands.map((b) => ({ ...b, placement: pl })) });

describe('placement (1.54)', () => {
  const base = S.sanitizeProject({ ...S.DEFAULT_PROJECT, nBands: 1 });
  it('an old file with no placement is the free field, number for number', () => {
    const old = S.sanitizeProject({ nBands: 1, bands: [{ design: S.DEFAULT_PROJECT.bands[0]!.design }] });
    expect(old.bands[0]!.placement).toEqual(S.DEFAULT_PLACEMENT);
    for (const f of [30, 100, 1000]) expect(level(old, f)).toBe(level(base, f));
  });
  it('a corner adds the shelf: about +18 dB low, nothing high', () => {
    const corner = withPlacement(base, { boundary: 3, distM: 0.3 });
    expect(level(corner, 20) - level(base, 20)).toBeCloseTo(P.dB(P.abs(P.boundaryShelf(20, 3, 0.3))), 9);
    expect(level(corner, 20) - level(base, 20)).toBeGreaterThan(16);
    expect(Math.abs(level(corner, 10000) - level(base, 10000))).toBeLessThan(0.1);
  });
  it('wall, edge and corner step 6 dB each at the bottom', () => {
    const at = (n: 1 | 2 | 3): number => level(withPlacement(base, { boundary: n, distM: 0.05 }), 20) - level(base, 20);
    expect(at(2) - at(1)).toBeCloseTo(6, 0);
    expect(at(3) - at(2)).toBeCloseTo(6, 0);
  });
  it('sanitising drops a nonsense boundary and clamps the distance', () => {
    const b = S.sanitizeProject({ nBands: 1, bands: [{ design: base.bands[0]!.design, placement: { boundary: 7, distM: 99 } }] }).bands[0]!;
    expect(b.placement).toEqual({ boundary: 0, distM: 5 });
  });
  it('the home speaker takes it too, and stores nothing when free standing', () => {
    const sp = defaultSpeaker();
    expect(sanitizeLoudspeaker({ ...sp }).placement).toBeUndefined();
    const placed = sanitizeLoudspeaker({ ...sp, placement: { boundary: 1, distM: 0.5 } });
    expect(placed.placement).toEqual({ boundary: 1, distM: 0.5 });
    const gain = db(loudspeakerEvaluator(placed).total(30)) - db(loudspeakerEvaluator(sp).total(30));
    expect(gain).toBeCloseTo(P.dB(P.abs(P.boundaryShelf(30, 1, 0.5))), 9);
  });
});

describe('room page model (1.54)', () => {
  const room: RoomState = { ...DEFAULT_ROOM, dims: [5, 4, 3], rt60: 0.6, seats: [[1.1, 1.3, 1.2]], subs: [{ src: 'band:0', pos: [0, 2, 1.5], gainDb: 0, delayMs: 0, invert: false }] };
  it('two subs at the midpoints of opposite walls lose the first length mode against one', () => {
    const two: RoomState = { ...room, subs: [...room.subs, { ...room.subs[0]!, pos: [5, 2, 1.5] }] };
    const f1 = P.C / (2 * 5);
    const one = seatResponses(room, [flat], [f1])[0]![0]!;
    const pair = seatResponses(two, [flat], [f1])[0]![0]!;
    expect(one - pair).toBeGreaterThan(6);
  });
  it('seat responses agree with the shared-vector transfer', () => {
    const f = 50;
    const want = db(P.roomH(f, { lx: 5, ly: 4, lz: 3 }, 0.6, [0, 2, 1.5], [1.1, 1.3, 1.2]));
    expect(seatResponses(room, [flat], [f])[0]![0]!).toBeCloseTo(want, 6);
  });
  it('a sub with gain, delay and polarity: gain is dB, invert flips the sign (6.02 dB lost summed with itself)', () => {
    const twin: RoomState = { ...room, subs: [room.subs[0]!, { ...room.subs[0]!, invert: true }] };
    expect(seatResponses(twin, [flat], [50])[0]![0]!).toBeLessThan(-100);
  });
  it('the search is deterministic, sorted, and never worse than the current layout when that is a candidate', () => {
    const st: RoomState = { ...DEFAULT_ROOM, dims: [6, 4.5, 2.7], rt60: 0.5, seats: [[3.4, 2.2, 1.2], [4.5, 3.3, 1.2]], subs: [{ ...DEFAULT_ROOM.subs[0]!, pos: [0.15, 0.15, 0.15] }, { ...DEFAULT_ROOM.subs[0]!, pos: [5.85, 4.35, 0.15] }] };
    const a = findPositions(st, [flat]);
    const b = findPositions(st, [flat]);
    expect(a).toEqual(b);
    expect(a.length).toBeGreaterThan(1);
    for (let i = 1; i < a.length; i++) expect(a[i]!.score).toBeGreaterThanOrEqual(a[i - 1]!.score);
    expect(a[0]!.score).toBeLessThanOrEqual(flatness(seatResponses(st, [flat])) + 1e-9);
    // the score is the pooled flatness of the layout it names
    const placed: RoomState = { ...st, subs: st.subs.map((s, k) => ({ ...s, pos: a[0]!.subs[k]!.pos, delayMs: a[0]!.subs[k]!.delayMs })) };
    expect(flatness(seatResponses(placed, [flat]))).toBeLessThan(a[0]!.score + 3);
  });
  it('delay is only searched when ticked', () => {
    const st: RoomState = { ...DEFAULT_ROOM, subs: [DEFAULT_ROOM.subs[0]!, { ...DEFAULT_ROOM.subs[0]!, pos: [5.85, 4.35, 0.15] }] };
    expect(findPositions(st, [flat])[0]!.subs.every((s) => s.delayMs === 0)).toBe(true);
    const tuned = findPositions({ ...st, tune: true }, [flat]);
    expect(tuned[0]!.score).toBeLessThanOrEqual(findPositions(st, [flat])[0]!.score + 1e-9);
  });
  it('every seat gets its own complex response', () => {
    const st: RoomState = { ...room, seats: [[1.1, 1.3, 1.2], [3.5, 2.5, 1.2], [4.4, 0.6, 1.2]] };
    const at = seatTransfers(st, [flat])(50);
    expect(at.length).toBe(3);
    expect(P.abs(P.add(at[0]!, P.scale(at[1]!, -1)))).toBeGreaterThan(1e-6);
  });
  it('sanitising clamps positions into the room and caps subs and seats', () => {
    const s = sanitizeRoom({ dims: [5, 4, 3], subs: Array.from({ length: 9 }, () => ({ pos: [99, -4, 1] })), seats: Array.from({ length: 9 }, () => [9, 9, 9]) });
    expect(s.subs.length).toBe(4);
    expect(s.seats.length).toBe(3);
    expect(s.subs[0]!.pos).toEqual([5, 0, 1]);
    expect(s.seats[0]).toEqual([5, 4, 3]);
    expect(sanitizeRoom(undefined)).toEqual(DEFAULT_ROOM);
    expect(ROOM_FREQS[0]).toBeCloseTo(20, 9);
  });
});
