// Session verdicts (progressed / held / dropped) and the "what to beat" hint.

import { summarize, isComparable, compareLoad, countedSets, loadKey, fmtKg } from './sets.js';
import { round1 } from './e1rm.js';

const PROGRESS_E1RM = 0.01; // +1% estimated max counts as progress
const DROP_E1RM = -0.02; // more than −2% counts as a drop

const pct = (x) => `${x >= 0 ? '+' : '−'}${round1(Math.abs(x) * 100)}%`;
const e1Reason = (c, p) => `e1RM ~${round1(c).toFixed(1)} vs ~${round1(p).toFixed(1)} kg (${pct(c / p - 1)})`;
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

function atLoad(kind, kg) {
  if (kind === 'bodyweight') return kg > 0 ? ` at +${fmtKg(kg)} kg` : '';
  if (kind === 'assisted') return ` at ${fmtKg(kg)} kg assistance`;
  return ` at ${fmtKg(kg)} kg`;
}

function loadChangeReason(kind, c, p) {
  const d = Math.abs(c - p);
  if (kind === 'assisted') return c < p ? `−${fmtKg(d)} kg assistance` : `+${fmtKg(d)} kg assistance`;
  return c > p ? `+${fmtKg(d)} kg on top set` : `−${fmtKg(d)} kg on top set`;
}

/**
 * Compares an exposure with the previous comparable one.
 * @param {object|null} prev
 * @param {object} curr
 * @returns {{verdict: 'progressed'|'held'|'dropped'|null, reason: string}}
 */
export function sessionVerdict(prev, curr) {
  if (!curr || !isComparable(curr)) return { verdict: null, reason: 'Not comparable' };
  if (!prev || !isComparable(prev)) return { verdict: null, reason: 'First comparable session' };

  const kind = curr.kind ?? 'weighted';
  const c = summarize(curr);
  const p = summarize(prev);

  if (kind === 'distance' || kind === 'time') {
    const cm = kind === 'distance' ? c.bestDistance : c.bestDuration;
    const pm = kind === 'distance' ? p.bestDistance : p.bestDuration;
    const unit = kind === 'distance' ? 'm' : 's';
    const load = compareLoad(kind, c.top.loadKg, p.top.loadKg);
    if (cm > pm) return { verdict: 'progressed', reason: `+${cm - pm} ${unit}` };
    if (cm < pm) return { verdict: 'dropped', reason: `−${pm - cm} ${unit}` };
    if (load > 0) return { verdict: 'progressed', reason: loadChangeReason('weighted', c.top.loadKg, p.top.loadKg) };
    if (load < 0) return { verdict: 'dropped', reason: loadChangeReason('weighted', c.top.loadKg, p.top.loadKg) };
    return { verdict: 'held', reason: 'Same as last time' };
  }

  const repMin = curr.target?.kind === 'reps' ? curr.target.min : null;
  const cmp = compareLoad(kind, c.top.loadKg, p.top.loadKg);
  const hasE1 = c.bestE1rm !== null && p.bestE1rm !== null;
  const e1Change = hasE1 ? c.bestE1rm / p.bestE1rm - 1 : null;

  // 1. A better top weight that still reached the bottom of the rep target.
  if (cmp > 0 && (repMin === null || c.top.reps >= repMin)) {
    return { verdict: 'progressed', reason: loadChangeReason(kind, c.top.loadKg, p.top.loadKg) };
  }

  // 2. The same top weight with more total reps at that weight.
  let repDiff = 0;
  if (cmp === 0) {
    const key = loadKey(c.top.loadKg);
    repDiff = (c.repsAtLoad.get(key)?.total ?? 0) - (p.repsAtLoad.get(key)?.total ?? 0);
    if (repDiff > 0) {
      return { verdict: 'progressed', reason: `+${plural(repDiff, 'rep')}${atLoad(kind, c.top.loadKg)}` };
    }
  }

  // 3. Estimated max up by at least 1%.
  if (hasE1 && e1Change >= PROGRESS_E1RM) {
    return { verdict: 'progressed', reason: e1Reason(c.bestE1rm, p.bestE1rm) };
  }

  const wentDown = cmp < 0 || (cmp === 0 && repDiff < 0);
  if (wentDown) {
    if (hasE1) {
      if (e1Change < DROP_E1RM) return { verdict: 'dropped', reason: e1Reason(c.bestE1rm, p.bestE1rm) };
    } else {
      const reason = cmp < 0
        ? loadChangeReason(kind, c.top.loadKg, p.top.loadKg)
        : `−${plural(-repDiff, 'rep')}${atLoad(kind, c.top.loadKg)}`;
      return { verdict: 'dropped', reason };
    }
  }

  if (hasE1) return { verdict: 'held', reason: e1Reason(c.bestE1rm, p.bestE1rm) };
  return { verdict: 'held', reason: 'Same as last time' };
}

/** The most recent comparable exposure before index `i` in a date-ordered list. */
export function previousComparable(exposures, i) {
  for (let j = i - 1; j >= 0; j -= 1) if (isComparable(exposures[j])) return exposures[j];
  return null;
}

/**
 * Double-progression hint from the last comparable session and the user's own target.
 * @param {object|null} last
 * @param {object|null} target parseTarget result
 * @param {{kind?: string, stepKg?: number}} [opts]
 * @returns {null | {text: string, sets: {loadKg:number, reps:number|null}[]}}
 */
export function whatToBeat(last, target, opts = {}) {
  if (!last || !isComparable(last)) return null;
  const kind = opts.kind ?? last.kind ?? 'weighted';
  const stepKg = opts.stepKg ?? 2.5;
  const sets = countedSets(last);

  if (kind === 'distance' || kind === 'time' || !target || target.kind !== 'reps') {
    return {
      text: 'Match or beat last time',
      sets: sets.map((s) => ({ loadKg: s.loadKg ?? 0, reps: s.reps ?? null })),
    };
  }

  const { min, max } = target;
  const top = summarize(last).top.loadKg;

  if (sets.every((s) => s.reps >= max)) {
    const next = kind === 'assisted' ? Math.max(0, top - stepKg) : top + stepKg;
    const text = kind === 'assisted'
      ? `Try ${fmtKg(next)} kg assistance for ${min}+`
      : `Try ${fmtKg(next)} kg for ${min}+`;
    return { text, sets: sets.map(() => ({ loadKg: next, reps: min })) };
  }

  const short = [];
  const out = sets.map((s, i) => {
    if (s.reps < max) {
      short.push(i + 1);
      return { loadKg: s.loadKg ?? 0, reps: s.reps + 1 };
    }
    return { loadKg: s.loadKg ?? 0, reps: s.reps };
  });
  const list = short.length === 1
    ? `set ${short[0]}`
    : `sets ${short.slice(0, -1).join(', ')} and ${short.at(-1)}`;
  return { text: `Same weight, one more rep on ${list}`, sets: out };
}
