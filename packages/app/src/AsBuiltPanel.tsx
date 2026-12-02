// Copyright (C) 2026 Spinsycle
// SPDX-License-Identifier: AGPL-3.0-only
// The box page's As built tab (1.56): load a measured impedance of the finished box, read the fitted numbers against the design's,
// and put them into the design (with an undo).
import { useState } from 'react';
import * as P from '@soundsystemdesigner/physics';
import { Chart } from './Chart';
import { type AsBuilt, asBuiltKindOf } from './asbuilt';
import { openText } from './desktop';
import { type Design } from './model';
import { Notes, Section } from './ui';

export interface AsBuiltFile {
  name: string;
  curve: P.MeasuredCurve;
}

export function AsBuiltSection(p: {
  design: Design;
  file: AsBuiltFile | null;
  onFile: (f: AsBuiltFile | null) => void;
  result: { ok: true; value: AsBuilt } | { ok: false; error: string } | null;
  onUse: (d: Design) => void;
}) {
  const [msg, setMsg] = useState('');
  const [before, setBefore] = useState<Design | null>(null);
  const kind = asBuiltKindOf(p.design);
  const load = async (): Promise<void> => {
    const r = await openText(['txt', 'zma', 'csv']);
    if (!r.ok) return setMsg(r.cancelled ? '' : r.error);
    const parsed = P.parseCurve(r.text, 'zma');
    if (!parsed.ok) return setMsg(`${r.name}: ${parsed.error}`);
    setMsg('');
    p.onFile({ name: r.name, curve: parsed.curve });
  };
  const ab = p.result && p.result.ok ? p.result.value : null;
  return (
    <Section title="As built">
      <p className="hint">
        Measure the finished box with the driver in it (REW, DATS or Driver Probe, saved as an impedance file with frequency, ohm and, best, phase), open it here, and the box&rsquo;s real volume, tuning and leakage are fitted from it, the driver held at its database values.
      </p>
      {'reason' in kind ? (
        <p className="hint" role="status">{kind.reason}</p>
      ) : (
        <div className="actions">
          <button type="button" onClick={() => void load()}>Open an impedance file</button>
          {p.file && <span className="hint">{p.file.name}</span>}
          {p.file && <button type="button" onClick={() => p.onFile(null)}>Clear</button>}
        </div>
      )}
      {msg && <p className="hint" role="status">{msg}</p>}
      {p.result && !p.result.ok && <p className="warnings" role="alert">{p.result.error}</p>}
      {ab && (
        <>
          <table className="comparetable">
            <thead>
              <tr>
                <th scope="col" className="left">Designed against as built</th>
                <th scope="col">Design</th>
                <th scope="col">As built</th>
              </tr>
            </thead>
            <tbody>
              {ab.rows.map((r) => (
                <tr key={r.label}>
                  <th scope="row" className="left">{r.label}</th>
                  <td>{r.designed}</td>
                  <td>{r.built}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <ul className={ab.leak ? 'warnings' : undefined}>
            {ab.advice.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
          <div className="actions">
            <button
              type="button"
              onClick={() => {
                setBefore(p.design);
                p.onUse(ab.applied);
              }}
            >
              Use as-built values
            </button>
            {before && (
              <button
                type="button"
                onClick={() => {
                  p.onUse(before);
                  setBefore(null);
                }}
              >
                Undo
              </button>
            )}
          </div>
          <Notes>
            <ul>
              <li>Fitted from {ab.pointsUsed} points between {P.FIT_BAND_HZ.lo} and {P.FIT_BAND_HZ.hi} Hz{ab.usedPhase ? ' using the impedance and its phase' : ', size only (the file has no phase)'}; the plus and minus are 95 % bands. The fitted curve is {(ab.fit.rmsResidual * 100).toFixed(1)} % off the measurement on average.</li>
              <li>&ldquo;Use as-built values&rdquo; puts the fitted volume, tuning and losses into this design so the response and the other tabs follow the box as built. A sealed box gets a leakage QL it did not have before; Undo brings back what you had.</li>
              <li>Sealed, ported and passive-radiator boxes only. Anything above {P.FIT_BAND_HZ.hi} Hz (port resonances, cone breakup) is left out.</li>
            </ul>
          </Notes>
        </>
      )}
    </Section>
  );
}

const imax = (v: readonly number[]): number => Math.max(...v);

/** The impedance and its phase: the design, the measurement and the fitted model. */
export function AsBuiltCharts(p: { ab: AsBuilt; hover: number | null; onHover: (i: number | null) => void }) {
  const { ab } = p;
  const top = Math.ceil(Math.max(imax(ab.designedOhm), imax(ab.measuredOhm), imax(ab.fittedOhm)) / 10) * 10;
  const common = { freqs: ab.freqs, hover: p.hover, onHover: p.onHover };
  return (
    <>
      <Chart
        {...common}
        title="Impedance, as built against the design"
        unit="Ω"
        values={ab.measuredOhm}
        mainLabel="Measured"
        overlays={[
          { label: 'Design', values: ab.designedOhm },
          { label: 'Fitted', values: ab.fittedOhm },
        ]}
        yMin={0}
        yMax={top}
        yStep={top / 5}
      />
      {ab.measuredDeg && (
        <Chart
          {...common}
          title="Impedance phase"
          unit="°"
          values={ab.measuredDeg}
          mainLabel="Measured"
          overlays={[
            { label: 'Design', values: ab.designedDeg },
            { label: 'Fitted', values: ab.fittedDeg },
          ]}
          yMin={-90}
          yMax={90}
          yStep={30}
        />
      )}
    </>
  );
}
