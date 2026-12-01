// Copyright (C) 2026 Spinsycle
// SPDX-License-Identifier: AGPL-3.0-only
// The Room page (1.54): a rectangular room, up to four subs and three seats, the bass response at each seat from the room modes,
// a plan view, and a search for the sub positions that make the seats flattest.
import { useMemo, useState } from 'react';
import { Chart } from './Chart';
import { MAX_SEATS, MAX_SUBS, type Layout, ROOM_FREQS, ROOM_RANGES, type RoomState, type RoomSub, SEARCH_BAND_HZ, type Xyz, findPositions, flatness, roomSources, sanitizeRoom, seatResponses } from './roomplan';
import { type SavedItem } from './saved';
import { type Project } from './system';

const AXES = ['x', 'y', 'z'] as const;
const SEAT_COLORS = ['var(--seat-1, #e6d36a)', 'var(--seat-2, #6fb6c9)', 'var(--seat-3, #d9a6e0)'];

/** A plain number box; the model's sanitiser clamps whatever is typed. */
function Num(p: { id: string; label: string; value: number; step?: number; onChange: (v: number) => void }) {
  return (
    <label className="roomnum">
      {p.label}{' '}
      <input id={p.id} type="number" step={p.step ?? 0.1} value={Number(p.value.toFixed(3))} onChange={(e) => Number.isFinite(e.target.valueAsNumber) && p.onChange(e.target.valueAsNumber)} />
    </label>
  );
}

function Plan({ room }: { room: RoomState }) {
  const [lx, ly] = room.dims;
  const k = 360 / Math.max(lx, ly);
  const w = lx * k;
  const h = ly * k;
  return (
    <svg className="roomplan" viewBox={`-14 -14 ${w + 28} ${h + 28}`} role="img" aria-label="Plan view of the room: subs as circles, seats as squares">
      <rect x={0} y={0} width={w} height={h} fill="none" stroke="currentColor" strokeWidth={2} />
      {room.subs.map((s, i) => (
        <g key={`s${i}`}>
          <circle cx={s.pos[0] * k} cy={s.pos[1] * k} r={9} fill="var(--amber-core, #e8a33a)" />
          <text x={s.pos[0] * k} y={s.pos[1] * k + 4} textAnchor="middle" fontSize={11} fill="#000">{i + 1}</text>
        </g>
      ))}
      {room.seats.map((s, i) => (
        <g key={`t${i}`}>
          <rect x={s[0] * k - 8} y={s[1] * k - 8} width={16} height={16} fill={SEAT_COLORS[i]} />
          <text x={s[0] * k} y={s[1] * k + 4} textAnchor="middle" fontSize={11} fill="#000">{String.fromCharCode(65 + i)}</text>
        </g>
      ))}
    </svg>
  );
}

export function RoomView(p: { room: RoomState; onRoom: (r: RoomState) => void; project: Project; items: SavedItem[]; onClose: () => void }) {
  const { room } = p;
  const [hover, setHover] = useState<number | null>(null);
  const [found, setFound] = useState<Layout[] | null>(null);
  const [busy, setBusy] = useState(false);
  const sources = useMemo(() => roomSources(p.project, p.items), [p.project, p.items]);
  const db = useMemo(() => seatResponses(room, sources), [room, sources]);
  const flat = useMemo(() => flatness(db), [db]);
  const set = (patch: Partial<RoomState>): void => {
    setFound(null);
    p.onRoom(sanitizeRoom({ ...room, ...patch }));
  };
  const setSub = (i: number, patch: Partial<RoomSub>): void => set({ subs: room.subs.map((s, k) => (k === i ? { ...s, ...patch } : s)) });
  const setAxis = (list: Xyz[], i: number, a: number, v: number): Xyz[] => list.map((s, k) => (k === i ? (s.map((x, j) => (j === a ? v : x)) as Xyz) : s));
  const top = Math.ceil(Math.max(...db.flat()) / 10) * 10;
  const find = (): void => {
    setBusy(true);
    // let the button repaint before the search blocks the thread
    setTimeout(() => {
      setFound(findPositions(room, sources));
      setBusy(false);
    }, 20);
  };
  const use = (l: Layout): void => {
    p.onRoom(sanitizeRoom({ ...room, subs: room.subs.map((s, i) => ({ ...s, pos: l.subs[i]!.pos, delayMs: l.subs[i]!.delayMs })) }));
  };

  return (
    <section aria-label="Room" className="driversview roompage">
      <div className="actions">
        <h2>Room</h2>
        <button type="button" onClick={p.onClose}>Back to the design</button>
      </div>
      <p className="hint">
        Bass in a rectangular room with hard walls, 20 to 250 Hz: standing waves (room modes), one RT60 for all of them. Positions are metres from the corner at the left, top, floor. The wall and corner loading comes from the modes themselves, so the placement setting on the other pages is not added here.
      </p>
      <div className="roomgrid">
        <div>
          <h3>Room</h3>
          <div className="actions">
            {AXES.map((a, i) => (
              <Num key={a} id={`room-dim-${a}`} label={['Length', 'Width', 'Height'][i]! + ' (m)'} value={room.dims[i]!} onChange={(v) => set({ dims: room.dims.map((d, j) => (j === i ? v : d)) as Xyz })} />
            ))}
            <Num id="room-rt60" label={`${ROOM_RANGES.rt60.label} (s)`} value={room.rt60} onChange={(v) => set({ rt60: v })} />
          </div>
          <h3>Subs</h3>
          {room.subs.map((s, i) => (
            <div key={i} className="actions roomrow">
              <strong>{i + 1}</strong>
              <select aria-label={`Sub ${i + 1} response`} value={sources.some((x) => x.id === s.src) ? s.src : sources[0]!.id} onChange={(e) => setSub(i, { src: e.target.value })}>
                {sources.map((x) => (
                  <option key={x.id} value={x.id}>{x.label}</option>
                ))}
              </select>
              {AXES.map((a, j) => (
                <Num key={a} id={`sub-${i}-${a}`} label={a} value={s.pos[j]!} onChange={(v) => set({ subs: room.subs.map((q, k) => (k === i ? { ...q, pos: setAxis([q.pos], 0, j, v)[0]! } : q)) })} />
              ))}
              <Num id={`sub-${i}-gain`} label="dB" step={0.5} value={s.gainDb} onChange={(v) => setSub(i, { gainDb: v })} />
              <Num id={`sub-${i}-delay`} label="ms" step={0.5} value={s.delayMs} onChange={(v) => setSub(i, { delayMs: v })} />
              <label><input type="checkbox" checked={s.invert} onChange={(e) => setSub(i, { invert: e.target.checked })} /> Invert</label>
              {room.subs.length > 1 && <button type="button" onClick={() => set({ subs: room.subs.filter((_, k) => k !== i) })}>Remove</button>}
            </div>
          ))}
          {room.subs.length < MAX_SUBS && <button type="button" onClick={() => set({ subs: [...room.subs, { ...room.subs[room.subs.length - 1]!, pos: [room.dims[0], 0.15, room.subs[room.subs.length - 1]!.pos[2]] }] })}>Add a sub</button>}
          <h3>Seats</h3>
          {room.seats.map((s, i) => (
            <div key={i} className="actions roomrow">
              <strong style={{ color: SEAT_COLORS[i] }}>{String.fromCharCode(65 + i)}</strong>
              {AXES.map((a, j) => (
                <Num key={a} id={`seat-${i}-${a}`} label={a} value={s[j]!} onChange={(v) => set({ seats: setAxis(room.seats, i, j, v) })} />
              ))}
              {room.seats.length > 1 && <button type="button" onClick={() => set({ seats: room.seats.filter((_, k) => k !== i) })}>Remove</button>}
            </div>
          ))}
          {room.seats.length < MAX_SEATS && <button type="button" onClick={() => set({ seats: [...room.seats, [room.dims[0] * 0.6, room.dims[1] * 0.3 + room.seats.length, 1.2]] })}>Add a seat</button>}
        </div>
        <div>
          <Plan room={room} />
          <p className="hint">Flatness over the seats, {SEARCH_BAND_HZ.lo} to {SEARCH_BAND_HZ.hi} Hz: <strong>{flat.toFixed(1)} dB</strong> (standard deviation of every seat's level; lower is flatter).</p>
        </div>
      </div>
      <div className="charts one">
        <Chart
          title="Response at the seats"
          unit="dB SPL"
          freqs={ROOM_FREQS}
          values={db[0]!}
          overlays={db.slice(1).map((v, i) => ({ label: `Seat ${String.fromCharCode(66 + i)}`, values: v }))}
          mainLabel="Seat A"
          yMin={top - 60}
          yMax={top}
          yStep={10}
          hover={hover}
          onHover={setHover}
        />
      </div>
      <h3>Find positions</h3>
      <p className="hint">
        Tries the corners, wall midpoints, quarter points and the centre of the floor for each sub, at its own height, and ranks the layouts by seat-to-seat flatness from {SEARCH_BAND_HZ.lo} to {SEARCH_BAND_HZ.hi} Hz. Gain and polarity stay as set above.
      </p>
      <div className="actions">
        <label>
          <input type="checkbox" checked={room.tune} onChange={(e) => set({ tune: e.target.checked })} /> Also let it set the delay of every sub after the first (0 to 12 ms)
        </label>
        <button type="button" disabled={busy} onClick={find}>{busy ? 'Searching…' : 'Find positions'}</button>
      </div>
      {found && (
        <table className="comparetable">
          <thead>
            <tr>
              <th scope="col" className="left">#</th>
              <th scope="col" className="left">Subs (x, y m{room.tune ? ', delay ms' : ''})</th>
              <th scope="col">Flatness (dB)</th>
              <th scope="col"><span className="sr-only">Use</span></th>
            </tr>
          </thead>
          <tbody>
            {found.map((l, n) => (
              <tr key={n}>
                <th scope="row" className="left">{n + 1}</th>
                <td className="left">{l.subs.map((s, i) => `${i + 1}: ${s.pos[0].toFixed(2)}, ${s.pos[1].toFixed(2)}${room.tune ? `, ${s.delayMs}` : ''}`).join('   ')}</td>
                <td>{l.score.toFixed(1)}</td>
                <td><button type="button" onClick={() => use(l)}>Use this</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
