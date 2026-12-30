// Which unit to show: one for the whole app, and a different one for single exercises when needed
// (a machine marked in lb in a kg gym).
import { getMeta, setMeta } from './db.js';
import { getLinks, resolveKey } from './progress.js';
import { useLive } from '../lib/useLive.js';

const clean = (u) => (u === 'lb' ? 'lb' : 'kg');

/** @returns {Promise<{ app: 'kg'|'lb', of: (historyKey?: string) => 'kg'|'lb' }>} */
export async function loadUnits() {
  const [app, own, links] = [clean(await getMeta('unit')), (await getMeta('exerciseUnits')) ?? {}, await getLinks()];
  return { app, of: (key) => (key ? clean(own[resolveKey(key, links)] ?? own[key] ?? app) : app) };
}

export const useUnits = () => useLive(loadUnits, []);

export async function setExerciseUnit(historyKey, unit) {
  const own = { ...((await getMeta('exerciseUnits')) ?? {}) };
  const key = resolveKey(historyKey, await getLinks());
  delete own[historyKey];
  if (unit === clean(await getMeta('unit'))) delete own[key]; else own[key] = unit;
  await setMeta('exerciseUnits', own);
}
