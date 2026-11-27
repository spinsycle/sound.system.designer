// Copyright (C) 2026 Spinsycle
// SPDX-License-Identifier: AGPL-3.0-only
import { StrictMode } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';
import { setPrinting } from './ui';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// 1.28: folded Notes print open, then shut again
let opened: HTMLDetailsElement[] = [];
window.addEventListener('beforeprint', () => {
  // 1.41: every tab's parts render before the Notes in them are opened
  flushSync(() => setPrinting(true));
  opened = [...document.querySelectorAll<HTMLDetailsElement>('details.notes-fold:not([open])')];
  for (const d of opened) d.open = true;
});
window.addEventListener('afterprint', () => {
  setPrinting(false);
  for (const d of opened) d.open = false;
  opened = [];
});

// The exe's web mode serves this page from 127.0.0.1 and quits when these pings stop; anywhere else the request just 404s.
const ping = (): void => void fetch('/__ping').catch(() => undefined);
ping();
setInterval(ping, 5000);
