// Words and numbers for the Focus workout view: what to aim for, how a set went, and what an
// "easy" or "tough" set means for the next one. Written the way a training partner would say it.
import { compareLoad } from './sets.js';
import { stepHint } from './pyramid.js';
import { fmtW, fmtWU, stepWeight } from './units.js';

const hasReps = (kind) => kind !== 'time' && kind !== 'distance';
const same = (a, b) => Math.abs((a ?? 0) - (b ?? 0)) < 0.01;
const repsWord = (n) => `${n} ${n === 1 ? 'rep' : 'reps'}`;
const round = (n) => Math.round(n * 100) / 100;
/** Difference between two weights in the shown unit. */
const gapText = (a, b, unit) => `${round(Math.abs(Number(fmtW(a, unit)) - Number(fmtW(b, unit))))} ${unit}`;

export function setText(kind, s, unit = 'kg') {
  if (kind === 'time') { const t = s.durationS ?? 0; return t < 120 && t % 60 ? `${Math.round(t)} s` : `${round(t / 60)} min`; }
  if (kind === 'distance') return `${s.distanceM ?? 0} m`;
  const extra = s.loadKg ?? 0;
  if (kind === 'bodyweight') return extra > 0 ? `${s.reps} with ${fmtWU(extra, unit)}` : repsWord(s.reps);
  if (kind === 'assisted') return `${s.reps} with ${fmtWU(extra, unit)} of help`;
  return `${fmtWU(extra, unit)} × ${s.reps}`;
}

/**
 * The numbers to put in the boxes for one working set, before anything is typed.
 * @param {{ kind: string, unit?: string, target?: object, last?: object|null, hint?: {loadKg: number, reps: number}|null,
 *   step?: object|null, planKg?: number|null, prev?: object|null, prevAim?: object|null }} o
 *   last: this set last time. hint: what-to-beat's numbers. prev: the working set just done today. prevAim: what it would have been going by last time alone, so a change of weight lasts for every set after it.
 * @returns {{ loadKg: number|null, reps?: number|null, durationS?: number|null, distanceM?: number|null }}
 */
export function aimFor({ kind, unit = 'kg', target = null, last = null, hint = null, step = null, planKg = null, prev = null, prevAim = null }) {
  if (kind === 'time') return { loadKg: last?.loadKg ?? null, durationS: last?.durationS ?? prev?.durationS ?? (target?.kind === 'time' ? target.min : null) };
  if (kind === 'distance') return { loadKg: last?.loadKg ?? null, distanceM: last?.distanceM ?? prev?.distanceM ?? (target?.kind === 'distance' ? target.min : null) };
  if (step) {
    const h = last ? stepHint(step, last, { kind, unit }) : null;
    return h ? { loadKg: h.loadKg, reps: h.reps } : { loadKg: planKg ?? prev?.loadKg ?? null, reps: step.min };
  }
  const min = target?.kind === 'reps' ? target.min : null;
  const base = hint && hint.reps ? { loadKg: hint.loadKg, reps: hint.reps } : last ? { loadKg: last.loadKg ?? 0, reps: last.reps } : null;
  // Went heavier or lighter than planned on the set before: carry on from there.
  if (prev && (!base || (prevAim && !same(prev.loadKg, prevAim.loadKg)))) return { loadKg: prev.loadKg ?? null, reps: base && same(prev.loadKg, base.loadKg) ? base.reps : min ?? prev.reps };
  return base ?? { loadKg: planKg, reps: min };
}

/** The line above the boxes: last time, and what to go for. */
export function coachLine({ kind, unit = 'kg', last = null, aim, first = false }) {
  if (!last) {
    if (!first) return '';
    return kind === 'weighted' || kind === 'assisted' ? 'First time with this one. Pick a weight you can control.' : 'First time with this one. See how it goes.';
  }
  const was = `Last time ${setText(kind, last, unit)}.`;
  if (!hasReps(kind) || !aim || aim.reps === null || aim.reps === undefined) return was;
  const load = compareLoad(kind, aim.loadKg ?? 0, last.loadKg ?? 0);
  if (load > 0) return `${was} You're ready for ${kind === 'assisted' ? 'less help' : 'more weight'}.`;
  if (load < 0) return was;
  const more = aim.reps - last.reps;
  if (more === 1) return `${was} Go for one more.`;
  if (more > 1) return `${was} Go for ${aim.reps}.`;
  return more === 0 ? `${was} Match it.` : was;
}

/**
 * How a set compares with the same set last time.
 * @returns {{ text: string, tone: 'up'|'same'|'down' } | null}
 */
export function versusLast(kind, set, last, unit = 'kg') {
  if (!last) return null;
  if (kind === 'time' || kind === 'distance') {
    const f = kind === 'time' ? 'durationS' : 'distanceM';
    const d = (set[f] ?? 0) - (last[f] ?? 0);
    if (Math.abs(d) < 0.5) return { text: 'Same as last time', tone: 'same' };
    const size = kind === 'time' ? `${round(Math.abs(d) / 60)} min` : `${round(Math.abs(d))} m`;
    return d > 0 ? { text: `${size} more than last time`, tone: 'up' } : { text: `${size} less than last time. No stress`, tone: 'down' };
  }
  const load = compareLoad(kind, set.loadKg ?? 0, last.loadKg ?? 0);
  const reps = (set.reps ?? 0) - (last.reps ?? 0);
  if (load !== 0) {
    const gap = gapText(set.loadKg ?? 0, last.loadKg ?? 0, unit);
    if (kind === 'assisted') return load > 0 ? { text: `${gap} less help than last time`, tone: 'up' } : { text: `${gap} more help than last time`, tone: 'down' };
    return load > 0 ? { text: `${gap} heavier than last time`, tone: 'up' } : { text: `${gap} lighter than last time`, tone: 'down' };
  }
  if (reps > 0) return { text: `${repsWord(reps)} more than last time`, tone: 'up' };
  if (reps < 0) return { text: `${repsWord(-reps)} short of last time. No stress`, tone: 'down' };
  return { text: 'Same as last time', tone: 'same' };
}

/**
 * The next set, after saying how the last one felt.
 * @param {'easy'|'good'|'tough'} feel
 * @param {{ kind: string, unit?: string, target?: object, done: {loadKg: number|null, reps: number}, aim: {loadKg: number|null, reps: number|null}, last?: object|null }} o
 * @returns {{ loadKg: number, reps: number, text: string }}
 */
export function afterFeel(feel, { kind, unit = 'kg', target = null, done, aim, last = null }) {
  const load = done.loadKg ?? 0;
  const range = target?.kind === 'reps' ? target : null;
  const at = (kg) => (kind === 'weighted' ? fmtWU(kg, unit) : kind === 'assisted' ? `${fmtWU(kg, unit)} of help` : kg > 0 ? `${fmtWU(kg, unit)} added` : '');
  if (feel === 'easy') {
    if (kind === 'bodyweight' && load === 0) { const reps = done.reps + 2; return { loadKg: 0, reps, text: `Nice. See if you can get ${reps}.` }; }
    const next = stepWeight(load, unit, kind === 'assisted' ? -1 : 1);
    if (!same(next, load)) {
      const reps = range?.min ?? Math.max(1, done.reps - 2);
      return { loadKg: next, reps, text: kind === 'assisted' ? `Nice. Drop to ${at(next)} and go for ${reps}.` : `Nice. Go up to ${at(next)} and aim for ${reps}.` };
    }
    return { loadKg: load, reps: done.reps + 1, text: `Nice. Go for ${done.reps + 1}.` };
  }
  if (feel === 'tough') {
    if (range && done.reps < range.min && (kind === 'assisted' || load > 0)) {
      const next = stepWeight(load, unit, kind === 'assisted' ? 1 : -1);
      return { loadKg: next, reps: range.min, text: kind === 'assisted' ? `That's fine. Take ${at(next)} and get ${range.min} clean ones.` : `That's fine. Drop to ${at(next)} and get ${range.min} clean ones.` };
    }
    const reps = Math.max(1, Math.min(done.reps, last && same(last.loadKg, load) ? last.reps : done.reps - 1));
    return { loadKg: load, reps, text: `Fair enough. Stay here, ${reps} is plenty.` };
  }
  const reps = aim && same(aim.loadKg, load) && aim.reps ? aim.reps : Math.min(done.reps, range?.max ?? done.reps);
  const where = at(load);
  return { loadKg: load, reps, text: `Good. ${where ? `Stay at ${where}` : 'Same again'} and go for ${reps}.` };
}

/** Splits "Monday – Upper (upper chest + lats)" into a big word and a quiet line. */
export function dayTitle(name) {
  const full = String(name ?? '').trim();
  let rest = full.replace(/^(?:mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?|sun)(?:day)?\s*[–—:\-|·]\s*/i, '').trim();
  if (!rest) rest = full;
  const m = rest.match(/^([^()]{2,}?)\s*\(([^()]+)\)\s*(.*)$/);
  if (!m) return { title: rest, sub: '' };
  const tail = m[3].replace(/^[+&,]\s*/, '').trim();
  return { title: m[1].trim(), sub: `${m[2].trim()}${tail ? ` + ${tail}` : ''}`.replace(/^./, (c) => c.toUpperCase()) };
}
