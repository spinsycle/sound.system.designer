// Copyright (C) 2026 Spinsycle
// SPDX-License-Identifier: AGPL-3.0-only
// Small shared controls (1.24): a labelled drop-down for any one-of-several setting, and a page section that folds away.
// 1.28: Notes, long help text folded away until asked for.
import { type ReactNode, createContext, useContext, useState, useSyncExternalStore } from 'react';
import { type UnitSystem, localizeText } from './units';

/** The app-wide Metric / Imperial preference (1.34), set in the header. */
export const UnitsContext = createContext<UnitSystem>('metric');
export const useUnitSystem = (): UnitSystem => useContext(UnitsContext);
/** Rewrites litres and lengths in a readout, warning or summary for the current system. */
export const useLocalize = (): ((text: string) => string) => {
  const s = useUnitSystem();
  return (text) => localizeText(text, s);
};

let nextId = 0;

/**
 * A labelled drop-down. `value` may be one no option has (a typed number, a hand-made size): it then shows `other` and picking an
 * option replaces it. Ids may be strings or numbers; they are matched as given.
 */
export function Choice<T extends string | number>({ label, value, options, onPick, other = 'Custom', id }: { label: string; value: T; options: readonly { id: T; label: string }[]; onPick: (v: T) => void; other?: string; id?: string }) {
  const [auto] = useState(() => `choice-${nextId++}`);
  const at = options.findIndex((o) => o.id === value);
  const elId = id ?? auto;
  return (
    <div className="field">
      <label htmlFor={elId}>{label}</label>
      <select id={elId} value={at < 0 ? '' : String(at)} onChange={(e) => e.target.value !== '' && onPick(options[Number(e.target.value)]!.id)}>
        {at < 0 && (
          <option value="" disabled>
            {other}
          </option>
        )}
        {options.map((o, i) => (
          <option key={String(o.id)} value={String(i)}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

const KEY = 'soundsystemdesigner.sections.v1';
function remembered(): Record<string, boolean> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, boolean>;
  } catch {
    return {};
  }
}

/** A page section with its heading as a fold: click the heading to hide or show it. Open or shut is remembered per title. */
export function Section({ title, children, open = true, className }: { title: string; children: ReactNode; open?: boolean; className?: string }) {
  const [isOpen, setOpen] = useState(() => remembered()[title] ?? open);
  return (
    <section className={className}>
      <details
        open={isOpen}
        onToggle={(e) => {
          const now = e.currentTarget.open;
          if (now === isOpen) return;
          setOpen(now);
          try {
            localStorage.setItem(KEY, JSON.stringify({ ...remembered(), [title]: now }));
          } catch {
            // private window or blocked storage: it just is not remembered
          }
        }}
      >
        <summary>
          <h2>{title}</h2>
        </summary>
        {children}
      </details>
    </section>
  );
}

const TAB_KEY = 'soundsystemdesigner.tabs.v1';

/** The open tab of a design page (1.40), remembered per page on this computer; falls back to the first tab. */
export function useTab(page: string, tabs: readonly { id: string }[]): [string, (id: string) => void] {
  const [tab, setTab] = useState<string>(() => {
    try {
      const t = (JSON.parse(localStorage.getItem(TAB_KEY) ?? '{}') as Record<string, string>)[page];
      if (t && tabs.some((x) => x.id === t)) return t;
    } catch {
      // unreadable storage: start on the first tab
    }
    return tabs[0]!.id;
  });
  const pick = (id: string): void => {
    setTab(id);
    try {
      localStorage.setItem(TAB_KEY, JSON.stringify({ ...(JSON.parse(localStorage.getItem(TAB_KEY) ?? '{}') as Record<string, string>), [page]: id }));
    } catch {
      // private window or blocked storage: it just is not remembered
    }
  };
  return [tab, pick];
}

/** One reading on a design page's strip; `state` colours it (pass green, fault scarlet). */
export interface StripItem {
  label: string;
  value: string;
  state?: 'pass' | 'fault';
  onClick?: () => void;
  /** The full reading, shown on hover when the strip shortens it. */
  title?: string;
}

/** The readings named in `pick` (by the start of their label), shortened for the strip: anything in brackets goes to the hover text. */
export function stripOf(all: readonly { label: string; value: string }[], pick: readonly string[], loc: (t: string) => string): StripItem[] {
  const cut = (t: string): string => t.replace(/\s*\(.*\)\s*$/, '').replace(/,.*$/, '');
  return pick.flatMap((k) => all.filter((r) => r.label.startsWith(k)).slice(0, 1)).map((r) => ({ label: cut(r.label), value: cut(loc(r.value)), title: `${r.label}: ${loc(r.value)}` }));
}

/**
 * A page that fits the window (1.40, widened in 1.41). A row of tabs across the top; under it an optional settings column on the left,
 * and on the right, top to bottom, any of: the 3D view (always in view when given), the tab's plots filling what is left, and wide
 * cards or tables (which scroll in their own panel when longer than the window). A strip of readings along the bottom.
 * In a wizard `tabs` is omitted: the wizard's own steps choose what shows.
 */
export function DesignPage(p: { tabs?: readonly { id: string; label: string }[]; tab?: string; onTab?: (id: string) => void; left?: ReactNode; viewer?: ReactNode; charts?: ReactNode; body?: ReactNode; strip?: readonly StripItem[]; wide?: boolean; className?: string }) {
  const cls = ['design-page', p.wide && 'wide', !p.left && 'no-left', !p.tabs && 'no-tabs', !p.strip?.length && 'no-strip', p.className].filter(Boolean).join(' ');
  return (
    <div className={cls}>
      {p.tabs && (
        <div className="tabs no-print" role="tablist">
          {p.tabs.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={p.tab === t.id} className={p.tab === t.id ? 'on' : ''} onClick={() => p.onTab?.(t.id)}>
              {t.label}
            </button>
          ))}
        </div>
      )}
      {p.left && <div className="dp-left controls">{p.left}</div>}
      <div className="dp-right">
        {p.viewer && <div className="dp-3d no-print">{p.viewer}</div>}
        {p.charts && <div className="charts fill-charts">{p.charts}</div>}
        {p.body && <div className="dp-wide">{p.body}</div>}
      </div>
      {p.strip && p.strip.length > 0 && (
        <div className="readout-strip">
          {p.strip.map((r) => {
            const body = (
              <>
                <span className="rl">{r.label}</span>
                <span className="rv">{r.value}</span>
              </>
            );
            const c = `readout${r.state ? ` ${r.state}` : ''}`;
            return r.onClick ? (
              <button key={r.label} type="button" className={c} title={r.title} onClick={r.onClick}>
                {body}
              </button>
            ) : (
              <div key={r.label} className={c} title={r.title}>
                {body}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

let printing = false;
const printSubs = new Set<() => void>();
/** True while the page is being printed (1.41): tabbed pages then show every tab's parts, so paper gets all of it. */
export const usePrinting = (): boolean =>
  useSyncExternalStore(
    (f) => {
      printSubs.add(f);
      return () => printSubs.delete(f);
    },
    () => printing,
  );
export function setPrinting(on: boolean): void {
  printing = on;
  for (const f of printSubs) f();
}

/** Long help text (captions, note lists) folded under "Notes", closed by default; main.tsx opens every one for printing. */
export function Notes({ children, summary = 'Notes' }: { children: ReactNode; summary?: string }) {
  return (
    <details className="notes-fold">
      <summary>{summary}</summary>
      {children}
    </details>
  );
}
