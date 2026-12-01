// Copyright (C) 2026 Spinsycle
// SPDX-License-Identifier: AGPL-3.0-only
// The Listen page model (1.55): what can be played through, the impulse response of each, and the level matching.
import * as P from '@soundsystemdesigner/physics';
import { loudspeakerEvaluator } from './loudspeaker';
import { type RoomState, roomSources, seatTransfers } from './roomplan';
import { type SavedItem } from './saved';
import { type Project, systemEvaluator } from './system';

export const MAX_SLOTS = 3;
/** Every choice is scaled to this level at 1 kHz so they play equally loud there. */
export const MATCH_HZ = 1000;
/** The Room page response is bass only: faded out between these frequencies (the modes above 250 Hz are not a room). */
const ROOM_FADE_HZ = { from: 250, to: 400 } as const;

export interface ListenSource {
  id: string;
  label: string;
  /** What it is and what it leaves out, one line. */
  note: string;
  response: (f: number) => P.Cx;
  /** The frequency it is level matched at; 1 kHz unless the source has nothing there (the bass-only room seats). */
  matchHz?: number;
}

/** Everything that can be played through: the system sum, the home speaker, each band, saved boxes, the Room page's seats. */
export function listenSources(project: Project, items: readonly SavedItem[], room: RoomState): ListenSource[] {
  const out: ListenSource[] = [];
  const sys = systemEvaluator(project);
  out.push({ id: 'system', label: 'PA system', note: 'The summed bands on axis at the listening distance, with placement and measured responses. No room.', response: sys.total });
  const sp = loudspeakerEvaluator(project.speaker);
  out.push({ id: 'speaker', label: 'Home speaker', note: 'The summed speaker on axis, baffle step included. No room.', response: sp.total });
  const srcs = roomSources(project, items);
  for (const s of srcs) out.push({ id: s.id, label: s.label, note: s.id.startsWith('band:') ? 'One band at 1 m, with its crossover leg and trim.' : 'One saved box at 1 m, on axis.', response: s.p });
  if (srcs.length > 0) {
    const at = seatTransfers(room, srcs);
    room.seats.forEach((_, k) =>
      out.push({
        id: `seat:${k}`,
        label: `Room: seat ${String.fromCharCode(65 + k)}`,
        note: 'The Room page subs at that seat: bass only (up to about 250 Hz), the rest is silent. Level matched at 80 Hz.',
        matchHz: 80,
        response: (f) => {
          const w = f <= ROOM_FADE_HZ.from ? 1 : f >= ROOM_FADE_HZ.to ? 0 : 0.5 * (1 + Math.cos((Math.PI * (f - ROOM_FADE_HZ.from)) / (ROOM_FADE_HZ.to - ROOM_FADE_HZ.from)));
          return w === 0 ? P.cx(0) : P.scale(at(f)[k]!, w);
        },
      }),
    );
  }
  return out;
}

/** The factor that puts a response at the matching level (1) at `hz`; 1 when there is nothing there to match. */
export function matchGain(h: (f: number) => P.Cx, hz = MATCH_HZ): number {
  const m = P.abs(h(hz));
  return m > 1e-9 ? 1 / m : 1;
}

/** Impulse response taps of a source, level matched at its matching frequency. */
export function levelMatchedIr(src: Pick<ListenSource, 'response' | 'matchHz'>): Float64Array {
  const g = matchGain(src.response, src.matchHz);
  return P.impulseResponse((f) => P.scale(src.response(f), g));
}
