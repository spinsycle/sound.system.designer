// Copyright (C) 2026 Spinsycle
// SPDX-License-Identifier: AGPL-3.0-only
// Saved designs (1.35): the Library page (every saved box, speaker, car sub, system and crossover: rename, notes, delete, save as a
// file, open files, export and import the whole library, use one) and the bar on each design page that saves the design shown and
// loads a saved one. Using an item copies it in; the caller records the undo.
import { useState } from 'react';
import { openText, saveText } from './desktop';
import { applyToDesign } from './crossoverapply';
import { type ItemType, ITEM_TYPES, type SavedItem, TYPE_LABEL, TYPE_PLURAL, TYPE_WORD, applyItem, editItem, exportLibrary, itemFileName, makeItem, mergeItems, parseSavedFile, removeItem, serializeItem } from './saved';
import { type Project, bandName } from './system';

const today = (): string => new Date().toISOString().slice(0, 10);

interface Common {
  items: SavedItem[];
  onItems: (items: SavedItem[]) => void;
  project: Project;
  /** A changed project from using an item; the caller keeps the undo. */
  onLoad: (p: Project, message: string) => void;
}

/** Opens saved-item or library files into the library. */
async function openInto(items: SavedItem[], onItems: (i: SavedItem[]) => void): Promise<string> {
  const r = await openText(['json']);
  if (!r.ok) return r.cancelled ? '' : r.error;
  const f = parseSavedFile(r.text, today());
  if (!f.ok) return f.error;
  const m = mergeItems(items, f.items);
  onItems(m.items);
  return `${r.name}: ${m.added} added, ${m.replaced} replaced in the library.`;
}

const BandSelect = ({ project, value, onPick, id }: { project: Project; value: number; onPick: (k: number) => void; id: string }) => (
  <select id={id} aria-label="Band" value={value} onChange={(e) => onPick(Number(e.target.value))}>
    {project.bands.slice(0, project.nBands).map((_, k) => (
      <option key={k} value={k}>
        {bandName(project.nBands, k)} band
      </option>
    ))}
  </select>
);

export function LibraryView(p: Common & { onClose: () => void }) {
  const [msg, setMsg] = useState('');
  const [type, setType] = useState<ItemType | 'all'>('all');
  const [text, setText] = useState('');
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  const [band, setBand] = useState(0);
  const q = text.trim().toLowerCase();
  const shown = p.items.filter((it) => (type === 'all' || it.type === type) && (!q || `${it.name} ${it.notes}`.toLowerCase().includes(q)));

  const saveFile = async (it: SavedItem): Promise<void> => {
    const r = await saveText(itemFileName(it), serializeItem(it), 'application/json');
    setMsg(r.ok ? `Saved ${r.where}` : r.cancelled ? '' : r.error);
  };
  const exportAll = async (): Promise<void> => {
    const r = await saveText('saved-designs.ssd-library.json', exportLibrary(p.items), 'application/json');
    setMsg(r.ok ? `Saved ${r.where}` : r.cancelled ? '' : r.error);
  };
  const use = (it: SavedItem): void => {
    const k = Math.min(band, p.project.nBands - 1);
    p.onLoad(applyItem(p.project, it, k), `Loaded ${it.name}${it.type === 'box' ? ` into the ${bandName(p.project.nBands, k)} band` : ''}. "Undo last load" brings back what you had.`);
  };

  return (
    <section aria-label="Library" className="driversview">
      <div className="actions">
        <h2>Library</h2>
        <button type="button" onClick={p.onClose}>
          Back to the design
        </button>
      </div>
      <p className="hint">
        {shown.length} of {p.items.length} saved designs. Save boxes, speakers, car subs, systems and crossovers from their own pages. Using one copies it into the design: changing it here later does not change designs that used it.
      </p>
      <div className="actions filters">
        <label>
          Search <input type="text" className="left" size={22} aria-label="Search saved designs" value={text} onChange={(e) => setText(e.target.value)} />
        </label>
        <label>
          Type{' '}
          <select value={type} onChange={(e) => setType(e.target.value as ItemType | 'all')}>
            <option value="all">All</option>
            {ITEM_TYPES.map((t) => (
              <option key={t} value={t}>
                {TYPE_LABEL[t]}
              </option>
            ))}
          </select>
        </label>
        <label>
          A box goes into the <BandSelect id="lib-band" project={p.project} value={Math.min(band, p.project.nBands - 1)} onPick={setBand} />
        </label>
      </div>
      <div className="actions">
        <button type="button" onClick={() => void openInto(p.items, p.onItems).then(setMsg)}>
          Open files
        </button>
        <button type="button" onClick={() => void exportAll()} disabled={p.items.length === 0}>
          Export the library
        </button>
        {msg && (
          <span className="hint" role="status">
            {msg}
          </span>
        )}
      </div>
      <table>
        <thead>
          <tr>
            <th scope="col" className="left">Name</th>
            <th scope="col" className="left">Type</th>
            <th scope="col" className="left">Saved</th>
            <th scope="col" className="left">Notes</th>
            <th scope="col" className="left">Actions</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((it) => (
            <tr key={it.id}>
              <th scope="row" className="left">
                <input type="text" className="left" aria-label={`Name of ${it.name}`} defaultValue={it.name} onBlur={(e) => e.target.value !== it.name && p.onItems(editItem(p.items, it.id, { name: e.target.value }))} />
              </th>
              <td className="left">{TYPE_LABEL[it.type]}</td>
              <td className="left">{it.savedAt}</td>
              <td className="left">
                <input type="text" className="left" size={30} aria-label={`Notes for ${it.name}`} defaultValue={it.notes} onBlur={(e) => e.target.value !== it.notes && p.onItems(editItem(p.items, it.id, { notes: e.target.value }))} />
              </td>
              <td className="left">
                <button type="button" onClick={() => use(it)}>
                  Use
                </button>{' '}
                <button type="button" onClick={() => void saveFile(it)}>
                  Save as file
                </button>{' '}
                {confirmDel === it.id ? (
                  <>
                    <button type="button" onClick={() => { p.onItems(removeItem(p.items, it.id)); setConfirmDel(null); }}>
                      Delete for good
                    </button>{' '}
                    <button type="button" onClick={() => setConfirmDel(null)}>
                      Keep
                    </button>
                  </>
                ) : (
                  <button type="button" onClick={() => setConfirmDel(it.id)}>
                    Delete
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

const Picker = ({ items, t, value, onPick, id }: { items: SavedItem[]; t: ItemType; value: string; onPick: (v: string) => void; id: string }) => {
  const of = items.filter((it) => it.type === t);
  return (
    <select id={id} aria-label={`Saved ${TYPE_WORD[t]}`} value={value} onChange={(e) => onPick(e.target.value)}>
      <option value="">{of.length ? `Saved ${TYPE_PLURAL[t]}…` : `No saved ${TYPE_PLURAL[t]} yet`}</option>
      {of.map((it) => (
        <option key={it.id} value={it.id}>
          {it.name}
        </option>
      ))}
    </select>
  );
};

/** The save/load bar on a design page. `type` is what that page shows. */
export function SavedBar(p: Common & { type: ItemType }) {
  const [msg, setMsg] = useState('');
  const [pick, setPick] = useState('');
  const [boxPick, setBoxPick] = useState('');
  const [boxBand, setBoxBand] = useState(0);
  const [xoPick, setXoPick] = useState('');
  const label = TYPE_WORD[p.type];
  const done = (next: Project, message: string): void => {
    setMsg('');
    p.onLoad(next, message);
  };
  const find = (id: string): SavedItem | undefined => p.items.find((it) => it.id === id);
  const defaultName = (): string => (p.type === 'box' ? `${bandName(p.project.nBands, p.project.selected)} box` : p.type === 'system' ? p.project.name : TYPE_LABEL[p.type]);

  const save = (): void => {
    const name = window.prompt(`Name for this ${label}`, defaultName());
    if (name === null) return;
    const it = makeItem(p.project, p.type, name, today());
    const m = mergeItems(p.items, [it]);
    p.onItems(m.items);
    setMsg(m.replaced ? `Replaced "${it.name}" in the library.` : `Saved "${it.name}" to the library.`);
  };
  const load = (id: string): void => {
    const it = find(id);
    if (it) done(applyItem(p.project, it), `Loaded ${it.name}. "Undo last load" brings back what you had.`);
  };

  return (
    <div className="actions savedbar">
      <button type="button" onClick={save}>
        Save {label} to library
      </button>
      <Picker items={p.items} t={p.type} id={`saved-${p.type}`} value={pick} onPick={setPick} />
      <button type="button" disabled={!pick} onClick={() => load(pick)}>
        Load it
      </button>
      <button type="button" onClick={() => void openInto(p.items, p.onItems).then(setMsg)}>
        Open a file
      </button>
      {p.type === 'system' && (
        <>
          <Picker items={p.items} t="box" id="saved-box-band" value={boxPick} onPick={setBoxPick} />
          <BandSelect id="saved-box-target" project={p.project} value={Math.min(boxBand, p.project.nBands - 1)} onPick={setBoxBand} />
          <button
            type="button"
            disabled={!boxPick}
            onClick={() => {
              const it = find(boxPick);
              const k = Math.min(boxBand, p.project.nBands - 1);
              if (it) done({ ...applyItem(p.project, it, k), view: 'system' }, `${it.name} is now the ${bandName(p.project.nBands, k)} box. "Undo last load" brings back what you had.`);
            }}
          >
            Use the box
          </button>
          <Picker items={p.items} t="crossover" id="saved-xo-apply" value={xoPick} onPick={setXoPick} />
          <button
            type="button"
            disabled={!xoPick}
            onClick={() => {
              const it = find(xoPick);
              if (it?.type !== 'crossover') return;
              const r = applyToDesign({ ...p.project, xo: it.item }, 'system');
              if (!r.ok) return setMsg(r.reason);
              done(r.project, r.message);
            }}
          >
            Apply the crossover
          </button>
        </>
      )}
      {msg && (
        <span className="hint" role="status">
          {msg}
        </span>
      )}
    </div>
  );
}
