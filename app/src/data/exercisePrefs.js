// Things remembered about one exercise: a note about the machine, and how long to rest.
// Kept by lift, so they show in every plan that uses it.
import { getMeta, setMeta } from './db.js';
import { getLinks, resolveKey } from './progress.js';

export const NOTE_MAX = 120;

/** @returns {Promise<{ note: (key: string) => string, rest: (key: string) => number|null }>} */
export async function loadExercisePrefs() {
  const [notes, rests, links] = [(await getMeta('exerciseNotes')) ?? {}, (await getMeta('exerciseRest')) ?? {}, await getLinks()];
  const at = (map, key) => map[resolveKey(key, links)] ?? map[key];
  return { note: (key) => String(at(notes, key) ?? ''), rest: (key) => { const n = at(rests, key); return Number.isFinite(n) ? n : null; } };
}

async function save(setting, historyKey, value) {
  const map = { ...((await getMeta(setting)) ?? {}) };
  const key = resolveKey(historyKey, await getLinks());
  delete map[historyKey];
  if (value === null || value === '') delete map[key]; else map[key] = value;
  await setMeta(setting, map);
}
export const saveNote = (key, text) => save('exerciseNotes', key, String(text ?? '').trim().slice(0, NOTE_MAX));
/** Seconds of rest after a working set; 0 for none, null to go back to the plan's. */
export const saveRest = (key, seconds) => save('exerciseRest', key, seconds);
