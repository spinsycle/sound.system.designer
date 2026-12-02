// Copyright (C) 2026 Spinsycle
// SPDX-License-Identifier: AGPL-3.0-only
// The box page's WinISD export (1.57): the driver as a .wdr and the box as a .wpr, written from the design on screen.
import { useState } from 'react';
import { saveText, savedMessage } from './desktop';
import { slug } from './export';
import { type Design, singleDriverOf } from './model';
import { Section } from './ui';
import { winisdDriverFile, winisdProjectFile } from './winisd';

export function WinisdSection({ design }: { design: Design }) {
  const [count, setCount] = useState(1);
  const [msg, setMsg] = useState('');
  const sp = singleDriverOf(design);
  const name = slug(sp.name === 'Custom' ? 'driver' : sp.name);
  const project = winisdProjectFile(design, { count });
  const save = (file: string, text: string): void => void saveText(file, text, 'text/plain').then((r) => setMsg(savedMessage(r)));
  return (
    <Section title="Export to WinISD" open={false}>
      <p className="hint">
        Writes WinISD&rsquo;s own file formats, read from files WinISD saved. Open the project in WinISD to see the same box there. Sealed, ported, 4th and 6th order band-pass and passive-radiator boxes; an isobaric pair is written as the single driver with WinISD&rsquo;s isobaric switch on.
      </p>
      <div className="actions">
        <label>
          Drivers sharing the box
          <input type="number" min={1} max={16} step={1} value={count} onChange={(e) => setCount(Math.min(16, Math.max(1, Math.round(Number(e.target.value)) || 1)))} />
        </label>
        <button type="button" disabled={!project.ok} onClick={() => project.ok && save(`${name}-${design.type}.wpr`, project.text)}>Save WinISD project (.wpr)</button>
        <button type="button" onClick={() => save(`${name}.wdr`, winisdDriverFile(sp))}>Save WinISD driver (.wdr)</button>
      </div>
      {!project.ok && <p className="hint" role="status">{project.error}</p>}
      {msg && <p className="hint" role="status">{msg}</p>}
    </Section>
  );
}
