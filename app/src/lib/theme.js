// Look (background) and colour: chosen in Settings, synced with the account, and remembered on this
// phone so the app opens in the right colours straight away.
import { liveQuery } from 'dexie';
import { getMeta, setMeta } from '../data/db.js';
import { DEMO } from './demo.js';

/** key, name, its own colour, the browser bar's colour */
export const LOOKS = [
  ['dark', 'Dark', 'green', '#0B0E0D'],
  ['midnight', 'Midnight', 'blue', '#0A0F1E'],
  ['black', 'Black', 'lime', '#000000'],
  ['light', 'Light', 'green', '#F4F6F4'],
];
/** key, name, on dark looks, on the light look (deeper, so words in it stay readable) */
export const ACCENTS = [
  ['green', 'Green', '#7ee2a8', '#12764a'],
  ['lime', 'Lime', '#c9f24b', '#4c6600'],
  ['blue', 'Blue', '#7cb8ff', '#1c5fb4'],
  ['violet', 'Violet', '#b9a8ff', '#5a43c8'],
  ['pink', 'Pink', '#ff9fcb', '#b0286b'],
  ['gold', 'Gold', '#ffcf5c', '#855c00'],
];
// The sample keeps its own, so colours tried there never follow you out.
const LOCAL = DEMO ? 'liftlog-accent-demo' : 'liftlog-accent';
const LOCAL_LOOK = DEMO ? 'liftlog-look-demo' : 'liftlog-look';

const remember = (key, v) => { try { localStorage.setItem(key, v); } catch { /* private mode */ } };

export function applyAccent(name) {
  const v = ACCENTS.some(([k]) => k === name) ? name : 'green';
  document.documentElement.dataset.accent = v;
  remember(LOCAL, v);
  return v;
}

export function applyLook(name) {
  const look = LOOKS.find(([k]) => k === name) ?? LOOKS[0];
  document.documentElement.dataset.look = look[0];
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', look[3]);
  remember(LOCAL_LOOK, look[0]);
  return look[0];
}

export async function pickAccent(name) { await setMeta('accent', applyAccent(name)); }
/** A look brings its own colour; any other can be picked after. */
export async function pickLook(name) {
  const look = applyLook(name);
  await pickAccent(LOOKS.find(([k]) => k === look)[2]);
  await setMeta('look', look);
}

export function startTheme() {
  try { applyLook(localStorage.getItem(LOCAL_LOOK)); applyAccent(localStorage.getItem(LOCAL)); } catch { /* private mode */ }
  liveQuery(() => getMeta('accent')).subscribe({ next: (v) => applyAccent(v ?? 'green'), error: () => {} });
  liveQuery(() => getMeta('look')).subscribe({ next: (v) => applyLook(v ?? 'dark'), error: () => {} });
}
