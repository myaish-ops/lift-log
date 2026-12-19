// Personal records. Measured records are actual lifts; the estimated max is an estimate
// and every record carries `measured` so the UI can label it.

import { summarize, isComparable, compareLoad, loadKey } from './sets.js';

/**
 * @typedef {{
 *   type: 'heaviest'|'reps-at-load'|'e1rm'|'volume'|'distance'|'duration',
 *   measured: boolean, value: number, previous: number, loadKg?: number }} RecordHit
 */

/** Best values over a list of exposures of one exercise. */
export function bestsOf(exposures) {
  const bests = {
    heaviest: null, repsAtLoad: new Map(), e1rm: null, volume: null, distance: null, duration: null,
  };
  for (const ex of exposures) {
    if (!isComparable(ex)) continue;
    const kind = ex.kind ?? 'weighted';
    const s = summarize(ex);
    if (bests.heaviest === null || compareLoad(kind, s.top.loadKg, bests.heaviest) > 0) bests.heaviest = s.top.loadKg;
    for (const [key, v] of s.repsAtLoad) {
      bests.repsAtLoad.set(key, Math.max(bests.repsAtLoad.get(key) ?? 0, v.best));
    }
    if (s.bestE1rm !== null) bests.e1rm = Math.max(bests.e1rm ?? 0, s.bestE1rm);
    if (kind === 'weighted') bests.volume = Math.max(bests.volume ?? 0, s.volume);
    if (s.bestDistance !== null) bests.distance = Math.max(bests.distance ?? 0, s.bestDistance);
    if (s.bestDuration !== null) bests.duration = Math.max(bests.duration ?? 0, s.bestDuration);
  }
  return bests;
}

/**
 * Records set by `current`, compared with every earlier exposure of the same exercise.
 * A first session sets the baseline and never counts as a record.
 * @param {object[]} prior earlier exposures (any order)
 * @param {object} current
 * @returns {RecordHit[]}
 */
export function detectRecords(prior, current) {
  if (!isComparable(current)) return [];
  const before = prior.filter(isComparable);
  if (before.length === 0) return [];

  const kind = current.kind ?? 'weighted';
  const b = bestsOf(before);
  const s = summarize(current);
  const hits = [];

  const loadMatters = kind === 'weighted' || kind === 'assisted'
    || (kind === 'bodyweight' && (s.top.loadKg > 0 || (b.heaviest ?? 0) > 0))
    || ((kind === 'distance' || kind === 'time') && s.top.loadKg > 0);
  if (loadMatters && b.heaviest !== null && compareLoad(kind, s.top.loadKg, b.heaviest) > 0) {
    hits.push({ type: 'heaviest', measured: true, value: s.top.loadKg, previous: b.heaviest });
  }

  if (kind !== 'distance' && kind !== 'time') {
    for (const [key, v] of s.repsAtLoad) {
      const prev = b.repsAtLoad.get(key);
      if (prev !== undefined && v.best > prev) {
        hits.push({ type: 'reps-at-load', measured: true, value: v.best, previous: prev, loadKg: v.loadKg });
      }
    }
  }

  if (s.bestE1rm !== null && b.e1rm !== null && s.bestE1rm > b.e1rm + 1e-9) {
    hits.push({ type: 'e1rm', measured: false, value: s.bestE1rm, previous: b.e1rm });
  }
  if (kind === 'weighted' && b.volume !== null && s.volume > b.volume + 1e-9) {
    hits.push({ type: 'volume', measured: true, value: s.volume, previous: b.volume });
  }
  if (s.bestDistance !== null && b.distance !== null && s.bestDistance > b.distance) {
    hits.push({ type: 'distance', measured: true, value: s.bestDistance, previous: b.distance });
  }
  if (s.bestDuration !== null && b.duration !== null && s.bestDuration > b.duration) {
    hits.push({ type: 'duration', measured: true, value: s.bestDuration, previous: b.duration });
  }
  return hits;
}

export { loadKey };
