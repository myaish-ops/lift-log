// Checks one logged field as the person typed it.
// Returns the value to save, or a short, friendly message to show under the row.
// "warning" messages still save (the number is possible, just unusual);
// "error" messages do not save, so a typo never overwrites a good value.

import { parseNumber } from './parse.js';
import { toKg } from './units.js';

const LIMITS = {
  loadKg: { max: 500, unusual: 'Over 500 kg — double-check that' },
  reps: { max: 100, unusual: 'Over 100 reps — double-check that' },
  durationS: { max: 300 * 60, unusual: 'Over 5 hours — double-check that' },
  distanceM: { max: 50000, unusual: 'Over 50 km — double-check that' },
};

const NAMES = { loadKg: 'Weight', reps: 'Reps', durationS: 'Minutes', distanceM: 'Metres' };

/**
 * @param {'loadKg'|'reps'|'durationS'|'distanceM'} field
 * @param {string} text what is in the box
 * @param {'kg'|'lb'} unit what the weight box is in; the value returned is always kg
 * @returns {{ok: true, value: number|null, warning?: string} | {ok: false, error: string}}
 */
export function checkField(field, text, unit = 'kg') {
  const raw = (text ?? '').trim();
  if (raw === '') return { ok: true, value: null };
  const n = parseNumber(raw);
  const name = NAMES[field];
  if (n === null) {
    if (/^-/.test(raw.replace(/\s/g, ''))) return { ok: false, error: `${name} can't be negative` };
    return { ok: false, error: `${name} must be a number` };
  }
  if (n < 0) return { ok: false, error: `${name} can't be negative` };
  if (field === 'reps') {
    if (!Number.isInteger(n)) return { ok: false, error: 'Reps must be a whole number' };
    if (n === 0) return { ok: false, error: 'Reps must be at least 1' };
  }
  if ((field === 'durationS' || field === 'distanceM') && n === 0) {
    return { ok: false, error: `${name} must be more than 0` };
  }
  const value = field === 'durationS' ? Math.round(n * 60) : field === 'loadKg' ? toKg(n, unit) : n;
  const limit = LIMITS[field];
  if (value > limit.max) return { ok: true, value, warning: field === 'loadKg' && unit === 'lb' ? 'Over 1,100 lb — double-check that' : limit.unusual };
  return { ok: true, value };
}

/** What to say when someone ticks a set without the main number. */
export function missingMessage(field) {
  if (field === 'reps') return 'Enter reps first';
  if (field === 'durationS') return 'Enter minutes first';
  return 'Enter metres first';
}
