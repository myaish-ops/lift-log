// Body weight, one entry per day, kept with the synced settings (see WEIGHT_PREFIX in syncCore.js).
import { db, setMeta } from './db.js';
import { WEIGHT_PREFIX } from './syncCore.js';
import { toKg } from '../domain/units.js';

export const WEIGHT_MIN = 20;
export const WEIGHT_MAX = 400;

/** "72,4" or "72.4" typed in `unit` → kg (one decimal as typed); anything else, or an unlikely weight, → null. */
export function parseWeight(text, unit = 'kg') {
  const t = String(text ?? '').trim().replace(',', '.');
  if (!/^\d{1,3}(\.\d+)?$/.test(t)) return null;
  const n = toKg(Math.round(Number(t) * 10) / 10, unit);
  return n >= WEIGHT_MIN && n <= WEIGHT_MAX ? n : null;
}

/** Turns stored rows into entries, oldest first, leaving out removed days. */
export function entriesFrom(rows) {
  return rows
    .map((r) => ({ date: r.key.slice(WEIGHT_PREFIX.length), kg: r.value?.kg ?? null }))
    .filter((e) => e.kg !== null && /^\d{4}-\d{2}-\d{2}$/.test(e.date))
    .sort((a, b) => (a.date < b.date ? -1 : 1));
}

export const listWeights = async () => entriesFrom(await db.meta.where('key').startsWith(WEIGHT_PREFIX).toArray());
export const saveWeight = (date, kg) => setMeta(`${WEIGHT_PREFIX}${date}`, { kg });
/** A removed day is saved as empty, so the removal reaches your other phones too. */
export const removeWeight = (date) => setMeta(`${WEIGHT_PREFIX}${date}`, { kg: null });
