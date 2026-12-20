// Accent colour: chosen in Settings, synced with the account, and remembered on this phone so the
// app opens in the right colour straight away.
import { liveQuery } from 'dexie';
import { getMeta } from '../data/db.js';

export const ACCENTS = [
  ['green', 'Green', '#7ee2a8'],
  ['blue', 'Blue', '#7cb8ff'],
  ['violet', 'Violet', '#b9a8ff'],
  ['pink', 'Pink', '#ff9fcb'],
  ['gold', 'Gold', '#ffcf5c'],
];
const LOCAL = 'liftlog-accent';

export function applyAccent(name) {
  const v = ACCENTS.some(([k]) => k === name) ? name : 'green';
  if (v === 'green') delete document.documentElement.dataset.accent;
  else document.documentElement.dataset.accent = v;
  try { localStorage.setItem(LOCAL, v); } catch { /* private mode */ }
  return v;
}

export function startTheme() {
  try { applyAccent(localStorage.getItem(LOCAL)); } catch { /* private mode */ }
  liveQuery(() => getMeta('accent')).subscribe({ next: (v) => { if (v) applyAccent(v); }, error: () => {} });
}
