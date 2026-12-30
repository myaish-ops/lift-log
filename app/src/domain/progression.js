// Session verdicts (progressed / held / dropped) and the "what to beat" hint.

import { summarize, isComparable, compareLoad, countedSets, loadKey } from './sets.js';
import { stepHint } from './pyramid.js';
import { fmtWU, stepWeight, toShown } from './units.js';
import { round1 } from './e1rm.js';

const PROGRESS_E1RM = 0.01; // +1% estimated max counts as progress
const DROP_E1RM = -0.02; // more than −2% counts as a drop

const pct = (x) => `${x >= 0 ? '+' : '−'}${round1(Math.abs(x) * 100)}%`;
const est = (kg, unit) => (Math.round(toShown(kg, unit) * 10) / 10).toFixed(1);
const e1Reason = (c, p, unit) => `Est. max ~${est(c, unit)} vs ~${est(p, unit)} ${unit} (${pct(c / p - 1)})`;
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

function atLoad(kind, kg, unit) {
  if (kind === 'bodyweight') return kg > 0 ? ` at +${fmtWU(kg, unit)}` : '';
  if (kind === 'assisted') return ` at ${fmtWU(kg, unit)} assistance`;
  return ` at ${fmtWU(kg, unit)}`;
}

function loadChangeReason(kind, c, p, unit) {
  // The difference between the two shown numbers, so "135 → 140" always reads "+5".
  const d = `${Math.round(Math.abs(toShown(c, unit) - toShown(p, unit)) * 100) / 100} ${unit}`;
  if (kind === 'assisted') return c < p ? `−${d} assistance` : `+${d} assistance`;
  return c > p ? `+${d} on top set` : `−${d} on top set`;
}

/**
 * Compares an exposure with the previous comparable one.
 * @param {object|null} prev
 * @param {object} curr
 * @returns {{verdict: 'progressed'|'held'|'dropped'|null, reason: string}}
 */
export function sessionVerdict(prev, curr, unit = 'kg') {
  if (!curr || !isComparable(curr)) return { verdict: null, reason: 'Not comparable' };
  if (!prev || !isComparable(prev)) return { verdict: null, reason: 'First workout to compare' };

  const kind = curr.kind ?? 'weighted';
  const c = summarize(curr);
  const p = summarize(prev);

  if (kind === 'distance' || kind === 'time') {
    const cm = kind === 'distance' ? c.bestDistance : c.bestDuration;
    const pm = kind === 'distance' ? p.bestDistance : p.bestDuration;
    const measure = kind === 'distance' ? 'm' : 's';
    const load = compareLoad(kind, c.top.loadKg, p.top.loadKg);
    if (cm > pm) return { verdict: 'progressed', reason: `+${cm - pm} ${measure}` };
    if (cm < pm) return { verdict: 'dropped', reason: `−${pm - cm} ${measure}` };
    if (load > 0) return { verdict: 'progressed', reason: loadChangeReason('weighted', c.top.loadKg, p.top.loadKg, unit) };
    if (load < 0) return { verdict: 'dropped', reason: loadChangeReason('weighted', c.top.loadKg, p.top.loadKg, unit) };
    return { verdict: 'held', reason: 'Same as last time' };
  }

  const repMin = curr.target?.kind === 'reps' ? curr.target.min : null;
  const cmp = compareLoad(kind, c.top.loadKg, p.top.loadKg);
  const hasE1 = c.bestE1rm !== null && p.bestE1rm !== null;
  const e1Change = hasE1 ? c.bestE1rm / p.bestE1rm - 1 : null;

  // 1. A better top weight that still reached the bottom of the rep target.
  if (cmp > 0 && (repMin === null || c.top.reps >= repMin)) {
    return { verdict: 'progressed', reason: loadChangeReason(kind, c.top.loadKg, p.top.loadKg, unit) };
  }

  // 2. The same top weight with more total reps at that weight.
  let repDiff = 0;
  if (cmp === 0) {
    const key = loadKey(c.top.loadKg);
    repDiff = (c.repsAtLoad.get(key)?.total ?? 0) - (p.repsAtLoad.get(key)?.total ?? 0);
    if (repDiff > 0) {
      return { verdict: 'progressed', reason: `+${plural(repDiff, 'rep')}${atLoad(kind, c.top.loadKg, unit)}` };
    }
  }

  // 3. Estimated max up by at least 1%.
  if (hasE1 && e1Change >= PROGRESS_E1RM) {
    return { verdict: 'progressed', reason: e1Reason(c.bestE1rm, p.bestE1rm, unit) };
  }

  const wentDown = cmp < 0 || (cmp === 0 && repDiff < 0);
  if (wentDown) {
    if (hasE1) {
      if (e1Change < DROP_E1RM) return { verdict: 'dropped', reason: e1Reason(c.bestE1rm, p.bestE1rm, unit) };
    } else {
      const reason = cmp < 0
        ? loadChangeReason(kind, c.top.loadKg, p.top.loadKg, unit)
        : `−${plural(-repDiff, 'rep')}${atLoad(kind, c.top.loadKg, unit)}`;
      return { verdict: 'dropped', reason };
    }
  }

  if (hasE1) return { verdict: 'held', reason: e1Reason(c.bestE1rm, p.bestE1rm, unit) };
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
 * @param {{kind?: string, unit?: 'kg'|'lb'}} [opts]
 * @returns {null | {text: string, sets: {loadKg:number, reps:number|null}[]}}
 */
export function whatToBeat(last, target, opts = {}) {
  if (!last || !isComparable(last)) return null;
  const kind = opts.kind ?? last.kind ?? 'weighted';
  const unit = opts.unit ?? 'kg';
  // Only as many sets as the plan has now: an extra set last time isn't something to beat.
  const all = countedSets(last);
  const sets = opts.sets > 0 ? all.slice(0, opts.sets) : all;

  if (opts.steps?.length) return pyramidToBeat(opts.steps, sets, kind, unit);

  if (kind === 'distance' || kind === 'time' || !target || target.kind !== 'reps') {
    return {
      text: 'Match or beat last time',
      sets: sets.map((s) => ({ loadKg: s.loadKg ?? 0, reps: s.reps ?? null })),
    };
  }

  const { min, max } = target;
  const best = (a, b) => (compareLoad(kind, b, a) > 0 ? b : a);
  const top = sets.map((s) => s.loadKg ?? 0).reduce(best);

  if (sets.every((s) => s.reps >= max)) {
    // The top of the range on some of the planned sets: do them all before adding weight.
    if (sets.length < opts.sets) {
      return { text: `${sameLoads(sets)} for all ${opts.sets} sets`, sets: sets.map((s) => ({ loadKg: s.loadKg ?? 0, reps: s.reps })) };
    }
    const next = stepWeight(top, unit, kind === 'assisted' ? -1 : 1);
    const text = kind === 'assisted'
      ? `Try ${fmtWU(next, unit)} assistance for ${min}+`
      : `Try ${fmtWU(next, unit)} for ${min}+`;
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
  return { text: `${sameLoads(sets)}, one more rep on ${setList(short, sets.length)}`, sets: out };
}

const sameLoads = (sets) => (new Set(sets.map((s) => loadKey(s.loadKg))).size > 1 ? 'Same weights' : 'Same weight');

/** "set 3", "sets 1 and 2", "each set" */
function setList(numbers, total) {
  if (numbers.length === total && total > 1) return 'each set';
  return numbers.length === 1 ? `set ${numbers[0]}` : `sets ${numbers.slice(0, -1).join(', ')} and ${numbers.at(-1)}`;
}

/** A pyramid has its own target for every set, so the advice is set by set, as in the workout. */
function pyramidToBeat(steps, sets, kind, unit) {
  const aims = steps.slice(0, sets.length).map((step, i) => stepHint(step, sets[i], { kind, unit }));
  if (!aims.length) return null;
  const up = aims.flatMap((a, i) => (a.up ? [i + 1] : []));
  const more = kind === 'assisted' ? 'Less help' : 'More weight';
  const text = up.length === 0 ? `${sameLoads(sets)}, one more rep on each set`
    : up.length === aims.length ? `${more} on each set`
      : `${more} on ${setList(up, aims.length)}, one more rep on the rest`;
  return { text, sets: aims.map(({ loadKg, reps }) => ({ loadKg, reps })) };
}
