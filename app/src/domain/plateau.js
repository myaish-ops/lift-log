// Plateau flag. Conservative by design: one bad workout can never trigger it.

import { isComparable, summarize } from './sets.js';
import { detectRecords } from './records.js';
import { sessionVerdict } from './progression.js';
import { daysBetween } from './dates.js';

export const PLATEAU_RULES = {
  minTotalSessions: 4,
  minWindowSessions: 3,
  minWindowDays: 21,
  recordTypes: ['heaviest', 'reps-at-load', 'e1rm', 'distance', 'duration'],
};

const sameTarget = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * @param {object[]} exposures one exercise, ordered by date (oldest first)
 * @returns {{ plateau: boolean, sessions: {date:string, topSet:{loadKg:number,reps:number}, bestE1rm:number|null}[] }}
 */
export function detectPlateau(exposures, rules = PLATEAU_RULES) {
  const list = exposures.filter(isComparable);
  if (list.length < rules.minTotalSessions) return { plateau: false, sessions: [] };

  const flat = list.map((ex, i) => {
    const records = detectRecords(list.slice(0, i), ex).filter((r) => rules.recordTypes.includes(r.type));
    const verdict = i > 0 ? sessionVerdict(list[i - 1], ex).verdict : null;
    return records.length === 0 && verdict !== 'progressed';
  });

  const last = list.at(-1);
  const window = [];
  for (let i = list.length - 1; i >= 0; i -= 1) {
    if (!flat[i] || !sameTarget(list[i].target, last.target)) break;
    window.unshift(list[i]);
  }

  const plateau = window.length >= rules.minWindowSessions
    && daysBetween(window[0].date, last.date) >= rules.minWindowDays;

  return {
    plateau,
    sessions: plateau
      ? window.map((ex) => {
        const s = summarize(ex);
        return { date: ex.date, topSet: s.top, bestE1rm: s.bestE1rm };
      })
      : [],
  };
}
