// Lifts with no new best for a while, with one thing to try. Built on the plateau rules, which
// ignore light days and never react to a single bad workout.
import { detectPlateau, PLATEAU_RULES } from './plateau.js';
import { isComparable, countedSets } from './sets.js';
import { daysBetween } from './dates.js';
import { fmtWU, roundLoad } from './units.js';

export const STALL_DAYS = 21;
const STALE_DAYS = 28; // not trained lately: not stalled, just resting
const KINDS = new Set(['weighted', 'bodyweight', 'assisted']);

/**
 * @param {{ kind: string, exposures: object[] }} lift exposures oldest first
 * @param {string} today
 * @returns {null | { weeks: number, workouts: number, since: string, tip: string }}
 */
export function stalledLift(lift, today, unit = 'kg') {
  if (!KINDS.has(lift.kind)) return null;
  const list = lift.exposures.filter((e) => isComparable(e) && countedSets(e).length);
  const last = list.at(-1);
  if (!last || daysBetween(last.date, today) > STALE_DAYS) return null;
  const { plateau, sessions } = detectPlateau(list, { ...PLATEAU_RULES, minWindowDays: 0 });
  if (!plateau) return null;
  const best = list[list.length - sessions.length - 1]; // the workout that last moved it forward
  if (!best) return null;
  const days = daysBetween(best.date, last.date);
  if (days < STALL_DAYS) return null;
  return { weeks: Math.floor(days / 7), workouts: sessions.length, since: best.date, tip: tipFor(lift.kind, sessions, unit) };
}

function tipFor(kind, sessions, unit) {
  if (kind === 'bodyweight') return 'Try one more rep on your first set only, or add a set.';
  if (kind === 'assisted') return `Try ${unit === 'lb' ? '5 lb' : '2.5 kg'} less help on your first set, even for fewer reps.`;
  const top = sessions.at(-1)?.topSet?.loadKg;
  if (!top) return 'Try one more rep on your first set only.';
  return `Try a lighter workout (about ${fmtWU(roundLoad(top * 0.9, unit), unit)}), then come back and aim for one more rep at ${fmtWU(top, unit)}.`;
}
