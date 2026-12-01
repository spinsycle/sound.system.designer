// Copyright (C) 2026 Spinsycle
// SPDX-License-Identifier: AGPL-3.0-only
// A polar map (1.51): level against frequency (across, log) and angle (up), relative to on axis, in 3 dB bands of one hue that fades
// to the surface as the level falls. Canvas for the cells; hover reads out the angle, frequency and level.
import { useEffect, useRef, useState } from 'react';

const BANDS = 11; // 0 to -30 dB in 3 dB steps, plus anything above 0
const LO = -30;
const M = { l: 40, r: 8, t: 8, b: 22 };
const F_TICKS = [50, 100, 200, 500, 1000, 2000, 5000, 10000];

/** One hue (the app's data cyan) from near the surface (quiet) to near white (on-axis level and above), linear in sRGB. */
const STOPS: readonly [number, number, number][] = [
  [0x12, 0x22, 0x27],
  [0x3f, 0xb8, 0xd0],
  [0xe2, 0xf6, 0xfa],
];
export function bandColor(db: number): string {
  const b = Math.max(0, Math.min(BANDS - 1, Math.floor((db - LO) / 3)));
  const t = b / (BANDS - 1);
  const seg = t < 0.6 ? 0 : 1;
  const u = seg === 0 ? t / 0.6 : (t - 0.6) / 0.4;
  const [a, c] = [STOPS[seg]!, STOPS[seg + 1]!];
  return `rgb(${a.map((v, i) => Math.round(v + (c[i]! - v) * u)).join(',')})`;
}

export function PolarMap(p: { title: string; freqs: readonly number[]; degs: readonly number[]; db: readonly (readonly number[])[]; on: readonly number[] }) {
  const box = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const [w, setW] = useState(480);
  const [hover, setHover] = useState<{ deg: number; f: number; v: number } | null>(null);
  const H = 200;
  // rows bottom to top: -180 (the 180 row again), -170 ... 180
  const rows = [180, ...p.degs].map((d, i) => ({ deg: i === 0 ? -180 : d, row: p.db[p.degs.indexOf(d)]! }));
  const fMin = p.freqs[0]!;
  const fMax = p.freqs[p.freqs.length - 1]!;
  const x = (f: number): number => M.l + ((w - M.l - M.r) * Math.log(f / fMin)) / Math.log(fMax / fMin);
  const y = (deg: number): number => M.t + ((H - M.t - M.b) * (180 - deg)) / 360;
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(240, Math.round(e!.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    const c = cv.current;
    const g = c?.getContext('2d');
    if (!c || !g) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = Math.round(w * dpr);
    c.height = Math.round(H * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, H);
    const rowH = (H - M.t - M.b) / rows.length;
    rows.forEach((r, i) => {
      const top = M.t + (H - M.t - M.b) - (i + 1) * rowH;
      p.freqs.forEach((f, j) => {
        const x0 = j === 0 ? x(f) : (x(f) + x(p.freqs[j - 1]!)) / 2;
        const x1 = j === p.freqs.length - 1 ? x(f) : (x(f) + x(p.freqs[j + 1]!)) / 2;
        g.fillStyle = bandColor(r.row[j]! - p.on[j]!);
        g.fillRect(x0, top, x1 - x0 + 0.5, rowH + 0.5);
      });
    });
  }, [w, p.db, p.on, p.freqs]);
  const pick = (e: React.MouseEvent): void => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const px = e.clientX - r.left;
    const py = e.clientY - r.top;
    if (px < M.l || px > w - M.r || py < M.t || py > H - M.b) return setHover(null);
    const f = fMin * (fMax / fMin) ** ((px - M.l) / (w - M.l - M.r));
    const j = p.freqs.reduce((best, g, k) => (Math.abs(Math.log(g / f)) < Math.abs(Math.log(p.freqs[best]! / f)) ? k : best), 0);
    const deg = Math.round((180 - ((py - M.t) / (H - M.t - M.b)) * 360) / 10) * 10;
    const d = deg <= -180 ? 180 : deg;
    const row = p.db[p.degs.indexOf(d)];
    if (!row) return setHover(null);
    setHover({ deg, f: p.freqs[j]!, v: row[j]! - p.on[j]! });
  };
  const tick = (f: number): string => (f >= 1000 ? `${f / 1000}k` : String(f));
  return (
    <figure className="chart polar-map">
      <figcaption>
        <span>{p.title}</span>
        <span className="chart-readout">{hover ? `${hover.deg}°, ${hover.f < 1000 ? hover.f.toFixed(0) : (hover.f / 1000).toFixed(2) + 'k'} Hz: ${hover.v.toFixed(1)} dB` : 'dB re on axis'}</span>
      </figcaption>
      <div ref={box} className="polar-plot" style={{ position: 'relative', height: H }} onMouseMove={pick} onMouseLeave={() => setHover(null)}>
        <canvas ref={cv} style={{ position: 'absolute', inset: 0, width: w, height: H }} />
        <svg width={w} height={H} style={{ position: 'absolute', inset: 0 }} aria-hidden="true">
          {[-180, -90, 0, 90, 180].map((d) => (
            <g key={d}>
              <line className="grid" x1={M.l} x2={w - M.r} y1={y(d)} y2={y(d)} />
              <text className="tick" x={M.l - 6} y={y(d) + 4} textAnchor="end">
                {d}
              </text>
            </g>
          ))}
          {F_TICKS.filter((f) => f >= fMin && f <= fMax).map((f) => (
            <text key={f} className="tick" x={x(f)} y={H - 6} textAnchor="middle">
              {tick(f)}
            </text>
          ))}
          {hover && <rect className="cursor-box" x={x(hover.f) - 3} y={y(hover.deg) - 3} width={6} height={6} />}
          <rect className="frame" x={M.l} y={M.t} width={w - M.l - M.r} height={H - M.t - M.b} />
        </svg>
      </div>
      <ul className="legend polar-key" aria-label="Colour key, dB relative to on axis">
        {Array.from({ length: BANDS }, (_, b) => BANDS - 1 - b).map((b) => (
          <li key={b}>
            <span className="swatch" style={{ background: bandColor(LO + b * 3 + 0.5) }} />
            {b === BANDS - 1 ? `${LO + b * 3} and up` : b === 0 ? `under ${LO + 3}` : `${LO + b * 3}`}
          </li>
        ))}
      </ul>
    </figure>
  );
}
