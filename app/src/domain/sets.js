// Shared shapes and helpers for one exercise as done in one session.
//
// An "exposure" is one exercise in one session:
// {
//   date: 'YYYY-MM-DD',          // session's local date
//   lightDay: boolean,           // tagged as a planned easy session
//   kind: 'weighted' | 'bodyweight' | 'assisted' | 'distance' | 'time',
//   target: parseTarget(...) result or null,
//   sets: [{ kind: 'working' | 'warmup' | 'drop', loadKg, reps, distanceM, durationS, completed }]
// }
// For 'bodyweight', loadKg is added weight (0 when none).
// For 'assisted', loadKg is the assistance: less is better.

import { epley } from './e1rm.js';

export const KINDS = ['weighted', 'bodyweight', 'assisted', 'distance', 'time'];

const isNum = (n) => typeof n === 'number' && Number.isFinite(n);

/** Completed working sets with usable numbers. Warm-ups, drop sets and unticked sets never count. */
export function countedSets(exposure) {
  const kind = exposure.kind ?? 'weighted';
  return (exposure.sets ?? []).filter((s) => {
    if (!s || (s.kind ?? 'working') !== 'working' || s.completed !== true) return false;
    if (kind === 'distance') return isNum(s.distanceM) && s.distanceM > 0;
    if (kind === 'time') return isNum(s.durationS) && s.durationS > 0;
    return Number.isInteger(s.reps) && s.reps > 0 && isNum(s.loadKg ?? 0) && (s.loadKg ?? 0) >= 0;
  });
}

/** True when this exposure takes part in comparisons (verdicts, plateaus, records). */
export function isComparable(exposure) {
  return !exposure.lightDay && countedSets(exposure).length > 0;
}

/** Loads closer than this are the same weight: smaller than any plate, larger than kg ↔ lb rounding. */
const SAME_LOAD = 0.03;

/**
 * Compares two loads for an exercise kind. Positive when a is better than b.
 * Heavier is better, except for assisted exercises, where less assistance is better.
 */
export function compareLoad(kind, a, b) {
  const d = (a ?? 0) - (b ?? 0);
  const diff = Math.abs(d) < SAME_LOAD ? 0 : d;
  return kind === 'assisted' ? -diff : diff;
}

export const loadKey = (kg) => (Math.round((kg ?? 0) * 20) / 20).toFixed(2);

/** Formats kilograms without a trailing .0: 60 → '60', 62.5 → '62.5'. */
export function fmtKg(kg) {
  return String(Math.round(kg * 100) / 100);
}

/**
 * Summary of one exposure's counted sets.
 * @returns {null | {
 *   top: {loadKg:number, reps:number},
 *   repsAtLoad: Map<string, {loadKg:number, total:number, best:number}>,
 *   bestE1rm: number|null, volume: number,
 *   bestDistance: number|null, bestDuration: number|null }}
 */
export function summarize(exposure) {
  const kind = exposure.kind ?? 'weighted';
  const sets = countedSets(exposure);
  if (sets.length === 0) return null;

  let top = null;
  const repsAtLoad = new Map();
  let bestE1rm = null;
  let volume = 0;
  let bestDistance = null;
  let bestDuration = null;

  for (const s of sets) {
    const load = s.loadKg ?? 0;
    const reps = s.reps ?? 0;
    if (kind === 'distance') bestDistance = Math.max(bestDistance ?? 0, s.distanceM);
    if (kind === 'time') bestDuration = Math.max(bestDuration ?? 0, s.durationS);

    if (!top) top = { loadKg: load, reps };
    else {
      const c = compareLoad(kind, load, top.loadKg);
      if (c > 0 || (c === 0 && reps > top.reps)) top = { loadKg: load, reps };
    }

    if (reps > 0) {
      const key = loadKey(load);
      const entry = repsAtLoad.get(key) ?? { loadKg: load, total: 0, best: 0 };
      entry.total += reps;
      entry.best = Math.max(entry.best, reps);
      repsAtLoad.set(key, entry);
    }

    if (kind === 'weighted') {
      volume += load * reps;
      const e = epley(load, reps);
      if (e !== null) bestE1rm = Math.max(bestE1rm ?? 0, e);
    }
  }
  return { top, repsAtLoad, bestE1rm, volume, bestDistance, bestDuration };
}
