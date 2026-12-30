// Small pure helpers the logger needs. No database, no UI.
import { compareLoad } from './sets.js';

/** A stable key for an exercise name until the exercise library arrives (Stage 3). */
export function exerciseKey(name) {
  return String(name ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const BODYWEIGHT = /\b(pull[ -]?ups?|chin[ -]?ups?|dips?|push[ -]?ups?|hanging|ab wheel|plank|knee raises?|leg raises?|inverted rows?)\b/i;

/**
 * How an exercise is logged. A best guess from the target and the name; the library replaces it later.
 * @returns {'weighted'|'bodyweight'|'assisted'|'distance'|'time'}
 */
export function inferKind(name, target) {
  if (target?.kind === 'time') return 'time';
  if (target?.kind === 'distance') return 'distance';
  if (/\bassisted\b/i.test(name ?? '')) return 'assisted';
  if (BODYWEIGHT.test(name ?? '')) return 'bodyweight';
  return 'weighted';
}

/**
 * Rest time written in a note: 'Rest 2.5–3 min', 'Rest 90 s', 'Rest 60–90 s'.
 * Uses the lower number. Returns seconds, or the fallback.
 */
export function restFromNotes(notes, fallback = 120) {
  const m = String(notes ?? '').match(/rest\s+(\d+(?:[.,]\d+)?)\s*(?:[–—-]\s*\d+(?:[.,]\d+)?)?\s*(min|mins|minutes|s|sec|secs|seconds)\b/i);
  if (!m) return fallback;
  const n = Number(m[1].replace(',', '.'));
  return Math.round(/^m/i.test(m[2]) ? n * 60 : n);
}

/**
 * Which plan day comes next in rotation: the one after the most recent completed session's day.
 * @param {number} dayCount
 * @param {number|null} lastPosition position of the day last completed, or null
 */
export function nextDayPosition(dayCount, lastPosition) {
  if (!dayCount) return null;
  if (lastPosition === null || lastPosition === undefined || lastPosition < 0) return 0;
  return (lastPosition + 1) % dayCount;
}

const dash = '–';
const fmt = (n) => String(Math.round(n * 100) / 100);

/** '3 × 8–10', '2 × 10 each side', '1 × 15–20 min', '2 × 30–40 m', '3 × AMRAP'. */
export function formatTarget(sets, target) {
  const s = sets ? `${sets} × ` : '';
  if (!target) return s.trim();
  const span = (a, b, unit = '') => `${fmt(a)}${a === b ? '' : dash + fmt(b)}${unit}`;
  switch (target.kind) {
    case 'reps':
      return `${s}${span(target.min, target.max)}${target.perSide ? ' each side' : ''}`;
    case 'amrap':
      return `${s}AMRAP`;
    case 'distance':
      return `${s}${span(target.min, target.max, ' m')}`;
    case 'time':
      return target.min >= 60 && target.min % 60 === 0 && target.max % 60 === 0
        ? `${s}${span(target.min / 60, target.max / 60, ' min')}`
        : `${s}${span(target.min, target.max, ' s')}`;
    default:
      return `${s}${target.text ?? ''}`;
  }
}

/** True when a just-completed set beats the matching set last time. */
export function beatsLastTime(kind, set, last) {
  if (!set || !last) return false;
  if (kind === 'distance') return (set.distanceM ?? 0) > (last.distanceM ?? 0);
  if (kind === 'time') return (set.durationS ?? 0) > (last.durationS ?? 0);
  const cmp = compareLoad(kind, set.loadKg, last.loadKg);
  if (cmp > 0 && (set.reps ?? 0) >= 1) return true;
  return cmp === 0 && (set.reps ?? 0) > (last.reps ?? 0);
}

/** Runs of exercises sharing a superset letter, kept in order; everything else stands alone. */
export function groupSupersets(exercises) {
  const out = [];
  for (const ex of exercises) {
    const prev = out.at(-1);
    if (ex.group && prev?.group === ex.group) prev.items.push(ex);
    else out.push({ key: ex.id, group: ex.group ?? null, items: [ex] });
  }
  // A lone letter isn't a superset.
  for (const b of out) if (b.group && b.items.length < 2) b.group = null;
  return out;
}

/** The exercises in their new order after moving one (with its superset) up, down or to the end. */
export function reorder(exercises, id, where) {
  const blocks = groupSupersets(exercises);
  const i = blocks.findIndex((b) => b.items.some((x) => x.id === id));
  const j = where === 'last' ? blocks.length - 1 : i + (where === 'up' ? -1 : 1);
  if (i < 0 || j < 0 || j >= blocks.length || i === j) return exercises;
  const [b] = blocks.splice(i, 1);
  blocks.splice(j, 0, b);
  return blocks.flatMap((x) => x.items);
}

/** A target that describes what was just done, for adding an extra exercise to the plan. */
export function targetFromSets(kind, sets) {
  const pick = (f) => sets.map((s) => s[f]).filter((n) => n > 0);
  const [field, type] = kind === 'time' ? ['durationS', 'time'] : kind === 'distance' ? ['distanceM', 'distance'] : ['reps', 'reps'];
  const v = pick(field);
  if (!v.length) return type === 'reps' ? { kind: 'reps', min: 8, max: 12, perSide: false } : type === 'time' ? { kind: 'time', min: 60, max: 60 } : { kind: 'distance', min: 100, max: 100 };
  const t = { kind: type, min: Math.min(...v), max: Math.max(...v) };
  return type === 'reps' ? { ...t, perSide: false } : t;
}
