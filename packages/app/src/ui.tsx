// Copyright (C) 2026 Spinsycle
// SPDX-License-Identifier: AGPL-3.0-only
// Small shared controls (1.24): a labelled drop-down for any one-of-several setting, and a page section that folds away.
// 1.28: Notes, long help text folded away until asked for.
import { type ReactNode, createContext, useContext, useState } from 'react';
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

/** Long help text (captions, note lists) folded under "Notes", closed by default; main.tsx opens every one for printing. */
export function Notes({ children, summary = 'Notes' }: { children: ReactNode; summary?: string }) {
  return (
    <details className="notes-fold">
      <summary>{summary}</summary>
      {children}
    </details>
  );
}
