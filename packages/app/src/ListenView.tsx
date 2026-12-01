// Copyright (C) 2026 Spinsycle
// SPDX-License-Identifier: AGPL-3.0-only
// The Listen page (1.55): play your own audio file through up to three designs and the bare file, switching between them
// instantly. Each design is its impulse response (physics/fft.ts) on a ConvolverNode, level matched at 1 kHz.
import { useEffect, useMemo, useRef, useState } from 'react';
import * as P from '@soundsystemdesigner/physics';
import { MAX_SLOTS, levelMatchedIr, listenSources } from './listen';
import { type RoomState } from './roomplan';
import { type SavedItem } from './saved';
import { type Project } from './system';

/** The crossfade between choices, s. */
const FADE_S = 0.02;
type Choice = 'flat' | number;
const SLOT_NAMES = ['A', 'B', 'C'] as const;

interface Engine {
  ctx: AudioContext;
  master: GainNode;
  flat: GainNode;
  delay: DelayNode;
  conv: ConvolverNode[];
  gains: GainNode[];
  src: AudioBufferSourceNode | null;
}

function makeEngine(): Engine {
  const ctx = new AudioContext({ sampleRate: P.IR_FS });
  const master = ctx.createGain();
  master.gain.value = 0.5;
  master.connect(ctx.destination);
  // the bare file waits as long as the impulse responses are predelayed, so switching does not shift the music
  const delay = ctx.createDelay(0.1);
  delay.delayTime.value = P.IR_PREDELAY / P.IR_FS;
  const flat = ctx.createGain();
  delay.connect(flat);
  flat.connect(master);
  const conv: ConvolverNode[] = [];
  const gains: GainNode[] = [];
  for (let i = 0; i < MAX_SLOTS; i++) {
    const c = ctx.createConvolver();
    c.normalize = false;
    const g = ctx.createGain();
    g.gain.value = 0;
    c.connect(g);
    g.connect(master);
    conv.push(c);
    gains.push(g);
  }
  return { ctx, master, flat, delay, conv, gains, src: null };
}

export function ListenView(p: { project: Project; items: SavedItem[]; room: RoomState; onClose: () => void }) {
  const sources = useMemo(() => listenSources(p.project, p.items, p.room), [p.project, p.items, p.room]);
  const eng = useRef<Engine | null>(null);
  const audio = useRef<AudioBuffer | null>(null);
  const [fileName, setFileName] = useState('');
  const [duration, setDuration] = useState(0);
  const [slots, setSlots] = useState<string[]>(['', '', '']);
  const [ready, setReady] = useState<boolean[]>([false, false, false]);
  const [busy, setBusy] = useState<number | null>(null);
  const [active, setActive] = useState<Choice>('flat');
  const [playing, setPlaying] = useState(false);
  const [loop, setLoop] = useState(false);
  const [loopFrom, setLoopFrom] = useState(0);
  const [loopTo, setLoopTo] = useState(0);
  const [volume, setVolume] = useState(0.5);
  const [msg, setMsg] = useState('');

  const engine = (): Engine => (eng.current ??= makeEngine());
  useEffect(() => () => void eng.current?.ctx.close(), []);

  /** Ramp every branch to its target over the fade: the chosen one to 1, the rest to 0. */
  const route = (choice: Choice): void => {
    const e = eng.current;
    if (!e) return;
    const t = e.ctx.currentTime;
    const set = (g: GainNode, target: number): void => {
      g.gain.cancelScheduledValues(t);
      g.gain.setValueAtTime(g.gain.value, t);
      g.gain.linearRampToValueAtTime(target, t + FADE_S);
    };
    set(e.flat, choice === 'flat' ? 1 : 0);
    e.gains.forEach((g, i) => set(g, choice === i ? 1 : 0));
  };
  const choose = (c: Choice): void => {
    setActive(c);
    route(c);
  };
  useEffect(() => {
    if (eng.current) eng.current.master.gain.value = volume;
  }, [volume]);

  const pickFile = async (file: File | undefined): Promise<void> => {
    if (!file) return;
    try {
      stop();
      const buf = await engine().ctx.decodeAudioData(await file.arrayBuffer());
      audio.current = buf;
      setFileName(file.name);
      setDuration(buf.duration);
      setLoopFrom(0);
      setLoopTo(Math.round(buf.duration * 10) / 10);
      setMsg('');
    } catch {
      setMsg('That file could not be read as audio.');
    }
  };

  const setSlot = (i: number, id: string): void => {
    setSlots(slots.map((s, k) => (k === i ? id : s)));
    setReady(ready.map((r, k) => (k === i ? false : r)));
    if (active === i) choose('flat');
    const src = sources.find((s) => s.id === id);
    if (!src) return;
    setBusy(i);
    // let the page repaint before the 16 000-point evaluation blocks the thread
    setTimeout(() => {
      const e = engine();
      const ir = levelMatchedIr(src);
      const b = e.ctx.createBuffer(1, ir.length, P.IR_FS);
      b.copyToChannel(Float32Array.from(ir), 0);
      e.conv[i]!.buffer = b;
      setReady((r) => r.map((v, k) => (k === i ? true : v)));
      setBusy(null);
    }, 20);
  };

  const stop = (): void => {
    const e = eng.current;
    if (e?.src) {
      e.src.onended = null;
      try {
        e.src.stop();
      } catch {
        // already stopped
      }
      e.src.disconnect();
      e.src = null;
    }
    setPlaying(false);
  };
  const play = async (): Promise<void> => {
    const buf = audio.current;
    if (!buf) return setMsg('Open an audio file first.');
    const e = engine();
    await e.ctx.resume();
    stop();
    const s = e.ctx.createBufferSource();
    s.buffer = buf;
    const from = Math.max(0, Math.min(loopFrom, buf.duration));
    const to = Math.max(from + 0.05, Math.min(loopTo, buf.duration));
    if (loop) {
      s.loop = true;
      s.loopStart = from;
      s.loopEnd = to;
    }
    s.connect(e.delay);
    e.conv.forEach((c) => s.connect(c));
    s.onended = () => setPlaying(false);
    s.start(0, loop ? from : 0);
    e.src = s;
    route(active);
    setPlaying(true);
  };

  const label = (c: Choice): string => (c === 'flat' ? 'Flat (the file as it is)' : `${SLOT_NAMES[c]}: ${sources.find((s) => s.id === slots[c])?.label ?? ''}`);

  return (
    <section aria-label="Listen" className="driversview listenpage">
      <div className="actions">
        <h2>Listen</h2>
        <button type="button" onClick={p.onClose}>Back to the design</button>
      </div>
      <p className="hint">
        Play your own audio file through up to three designs and switch between them while it plays. Each choice is the design&rsquo;s on-axis response turned into a filter, level matched at 1 kHz so a louder one does not win by being louder. The file stays on this computer. What you hear in the low bass depends on your own headphones or speakers: a small driver cannot show you what a big sub does.
      </p>
      <div className="actions">
        <label>
          Audio file <input type="file" accept="audio/*" aria-label="Audio file" onChange={(e) => void pickFile(e.target.files?.[0])} />
        </label>
        {fileName && <span className="hint">{fileName}, {duration.toFixed(1)} s</span>}
      </div>
      <h3>Choices</h3>
      {slots.map((id, i) => (
        <div key={i} className="actions roomrow">
          <strong>{SLOT_NAMES[i]}</strong>
          <select aria-label={`Choice ${SLOT_NAMES[i]}`} value={id} onChange={(e) => setSlot(i, e.target.value)}>
            <option value="">None</option>
            {sources.map((s) => (
              <option key={s.id} value={s.id}>{s.label}</option>
            ))}
          </select>
          {busy === i && <span className="hint" role="status">Preparing…</span>}
          {id && <span className="hint">{sources.find((s) => s.id === id)?.note}</span>}
        </div>
      ))}
      <h3>Play</h3>
      <div className="actions" role="group" aria-label="What you hear">
        <button type="button" aria-pressed={active === 'flat'} className={active === 'flat' ? 'on' : ''} onClick={() => choose('flat')}>Flat</button>
        {SLOT_NAMES.map((n, i) => (
          <button key={n} type="button" aria-pressed={active === i} className={active === i ? 'on' : ''} disabled={!ready[i]} onClick={() => choose(i)}>{n}</button>
        ))}
        <span className="hint" aria-live="polite">Hearing: {label(active)}</span>
      </div>
      <div className="actions">
        <button type="button" onClick={() => (playing ? stop() : void play())}>{playing ? 'Stop' : 'Play'}</button>
        <label>
          <input type="checkbox" checked={loop} onChange={(e) => setLoop(e.target.checked)} /> Loop
        </label>
        <label>from (s) <input type="number" min={0} step={0.1} value={loopFrom} onChange={(e) => setLoopFrom(e.target.valueAsNumber || 0)} /></label>
        <label>to (s) <input type="number" min={0} step={0.1} value={loopTo} onChange={(e) => setLoopTo(e.target.valueAsNumber || 0)} /></label>
        <label>Volume <input type="range" min={0} max={1} step={0.01} value={volume} aria-label="Volume" onChange={(e) => setVolume(Number(e.target.value))} /></label>
      </div>
      {msg && <p className="hint" role="status">{msg}</p>}
      <p className="hint">Changing the design or the Room page does not change a choice already prepared: pick the source again to refresh it. A small linear filter only: no distortion, no limiter, no room (except the Room choices), nothing above what the design&rsquo;s response holds.</p>
    </section>
  );
}
