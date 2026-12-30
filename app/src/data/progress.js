// Progress data: every finished workout in the shape the analytics engine reads, the muscles each
// lift works, and "Same as…" links that let two exercises share one history.
import { fmtW, fmtWU, toShown } from '../domain/units.js';
import { db, getMeta, setMeta } from './db.js';
import { LIBRARY, MUSCLES } from './library.js';
import { countedSets, summarize, isComparable } from '../domain/sets.js';
import { weekStartOf, addDays } from '../domain/dates.js';

// ---------- "Same as…" links ----------
// Stored as one synced setting: { [historyKey]: historyKey it is the same as }.
export const LINKS_KEY = 'exerciseLinks';

export async function getLinks() {
  const v = await getMeta(LINKS_KEY);
  return v && typeof v === 'object' ? v : {};
}

/** The key an exercise's history is filed under after following "Same as…" links. */
export function resolveKey(key, links) {
  let k = key;
  for (let i = 0; i < 10 && links[k] && links[k] !== k; i += 1) k = links[k];
  return k;
}

/** Every key whose history counts as this exercise's. */
export function groupKeys(key, links) {
  const target = resolveKey(key, links);
  const out = new Set([target]);
  for (const k of Object.keys(links)) if (resolveKey(k, links) === target) out.add(k);
  return [...out];
}

/** Returns new links where `from` (and everything already linked to it) counts as `to`. */
export function withLink(links, from, to) {
  const target = resolveKey(to, links);
  const source = resolveKey(from, links);
  if (target === source) return links;
  const next = { ...links };
  for (const [k, v] of Object.entries(next)) if (resolveKey(v, links) === source) next[k] = target;
  next[source] = target;
  delete next[target];
  return next;
}

/** Returns new links with `key` on its own again (anything linked through it stays with the group). */
export function withoutLink(links, key) {
  const next = { ...links };
  const target = resolveKey(key, links);
  for (const [k, v] of Object.entries(next)) if (k !== key && v === key) next[k] = target;
  delete next[key];
  return next;
}

export async function linkExercises(from, to) { await setMeta(LINKS_KEY, withLink(await getLinks(), from, to)); }
export async function unlinkExercise(key) { await setMeta(LINKS_KEY, withoutLink(await getLinks(), key)); }

// ---------- muscles ----------
const LIB_BY_KEY = new Map(LIBRARY.map((ex) => [ex.key, ex]));

/** The library lift or your own exercise behind a history key, if any. */
export function liftFor(key, custom = []) {
  if (!key?.startsWith('k:')) return null;
  const k = key.slice(2);
  return LIB_BY_KEY.get(k) ?? custom.find((c) => c.key === k) ?? null;
}

/** [{ muscle, role }] for an exercise key; unknown lifts work no muscles we can name. */
export function musclesFor(key, custom = []) {
  const ex = liftFor(key, custom);
  if (!ex) return [];
  return [
    ...(ex.primary ?? []).filter((m) => MUSCLES[m]).map((muscle) => ({ muscle, role: 'primary' })),
    ...(ex.secondary ?? []).filter((m) => MUSCLES[m]).map((muscle) => ({ muscle, role: 'secondary' })),
  ];
}

/** Sets in a short line: "76.25 kg × 8, 8, 7" when the weight stays the same, else "60 × 10, 65 × 8". */
export function setsLine(e, unit = 'kg') {
  const sets = countedSets(e);
  const kind = e.kind ?? 'weighted';
  if (sets.length === 0) return '';
  if (kind === 'time') return sets.map((x) => (x.durationS < 120 ? `${x.durationS} s` : `${Math.round(x.durationS / 6) / 10} min`)).join(', ');
  if (kind === 'distance') return sets.map((x) => `${x.distanceM} m`).join(', ');
  const loads = new Set(sets.map((x) => x.loadKg ?? 0));
  if (loads.size === 1) {
    const load = sets[0].loadKg ?? 0;
    const reps = sets.map((x) => x.reps).join(', ');
    if (kind === 'bodyweight' && load === 0) return `${reps} reps`;
    return `${fmtWU(load, unit)} × ${reps}`;
  }
  return sets.map((x) => `${fmtW(x.loadKg, unit)} × ${x.reps}`).join(', ');
}

// ---------- workouts ----------
/**
 * Every finished workout, oldest first:
 * { id, date, status, startedAt, endedAt, dayName, lightDay, minutes,
 *   exercises: [{ exerciseId (history key after links), name, kind, libKey, sets }] }
 */
export async function loadTraining() {
  const [sessions, links] = await Promise.all([db.sessions.where('status').equals('completed').toArray(), getLinks()]);
  if (sessions.length === 0) return [];
  const ids = sessions.map((s) => s.id);
  const [exRows, setRows] = await Promise.all([
    db.sessionExercises.where('sessionId').anyOf(ids).toArray(),
    db.sets.where('sessionId').anyOf(ids).toArray(),
  ]);
  const setsBy = new Map();
  for (const s of setRows) {
    const list = setsBy.get(s.sessionExerciseId) ?? [];
    list.push(s);
    setsBy.set(s.sessionExerciseId, list);
  }
  const exBy = new Map();
  for (const e of exRows) {
    const list = exBy.get(e.sessionId) ?? [];
    list.push({
      exerciseId: resolveKey(e.historyKey, links),
      rawKey: e.historyKey,
      name: e.name,
      kind: e.kind ?? 'weighted',
      libKey: e.libKey ?? null,
      position: e.position,
      sessionExerciseId: e.id,
      sets: (setsBy.get(e.id) ?? []).sort((a, b) => a.position - b.position),
    });
    exBy.set(e.sessionId, list);
  }
  return sessions
    .map((s) => ({
      id: s.id,
      date: s.localDate,
      status: s.status,
      startedAt: s.startedAt,
      endedAt: s.endedAt,
      dayName: s.dayName,
      lightDay: !!s.lightDay,
      minutes: minutesBetween(s.startedAt, s.endedAt),
      exercises: (exBy.get(s.id) ?? []).sort((a, b) => a.position - b.position),
    }))
    .sort((a, b) => (a.startedAt < b.startedAt ? -1 : 1));
}

/** Workout length in minutes; a workout left open for hours counts as 3 hours at most. */
export function minutesBetween(start, end) {
  if (!start || !end) return 0;
  const m = (Date.parse(end) - Date.parse(start)) / 60000;
  return Number.isFinite(m) && m > 0 ? Math.min(Math.round(m), 180) : 0;
}

/**
 * Each lift you've logged, most recently done first:
 * { key, name, kind, workouts, lastDate, exposures: [{ date, sessionId, lightDay, kind, sets }] }
 */
export function liftsFrom(training, custom = []) {
  const by = new Map();
  for (const s of training) {
    for (const ex of s.exercises) {
      if (countedSets(ex).length === 0) continue;
      const lift = by.get(ex.exerciseId) ?? { key: ex.exerciseId, name: ex.name, kind: ex.kind, exposures: [], names: new Set() };
      // The lift's own name (newest) wins over names merged into it with "Same as…".
      if (ex.rawKey === ex.exerciseId || !lift.own) lift.name = ex.name;
      if (ex.rawKey === ex.exerciseId) lift.own = true;
      lift.kind = ex.kind;
      lift.names.add(ex.name);
      lift.exposures.push({ date: s.date, sessionId: s.id, startedAt: s.startedAt, lightDay: s.lightDay, kind: ex.kind, sets: ex.sets });
      by.set(ex.exerciseId, lift);
    }
  }
  return [...by.values()]
    // Combined into a library lift you haven't logged by that name: show the library name.
    .map(({ own, ...l }) => ({ ...l, name: own ? l.name : liftFor(l.key, custom)?.name ?? l.name, names: [...l.names], workouts: l.exposures.length, lastDate: l.exposures.at(-1).date }))
    .sort((a, b) => (a.lastDate < b.lastDate ? 1 : a.lastDate > b.lastDate ? -1 : b.workouts - a.workouts));
}

/**
 * The number a lift's chart follows, per workout. Weighted: estimated max (Epley, up to 12 reps),
 * or the heaviest set when no set qualifies. Bodyweight with no added weight: best reps.
 * Assisted: least assistance. Time: longest set (minutes). Distance: longest set (metres).
 * @returns {{ metric: string, unit: string, lowerIsBetter: boolean, points: {date, value, sessionId, label}[] }}
 */
export function trendOf(lift, { metric, unit = 'kg' } = {}) {
  const kind = lift.kind ?? 'weighted';
  const exposures = lift.exposures.filter(isComparable);
  const top = (e) => summarize(e)?.top;
  const setsText = (e) => setsLine(e, unit);
  let m = metric;
  if (!m) {
    if (kind === 'time') m = 'duration';
    else if (kind === 'distance') m = 'distance';
    else if (kind === 'assisted') m = 'heaviest';
    else if (kind === 'bodyweight' && exposures.every((e) => (top(e)?.loadKg ?? 0) === 0)) m = 'reps';
    else m = exposures.some((e) => summarize(e).bestE1rm !== null) ? 'e1rm' : 'heaviest';
  }
  // Short holds read better in seconds ("45 s"), longer work in minutes.
  const inSeconds = m === 'duration' && exposures.every((e) => (summarize(e).bestDuration ?? 0) <= 180);
  const value = (e) => {
    const s = summarize(e);
    if (m === 'duration') return s.bestDuration !== null ? (inSeconds ? s.bestDuration : Math.round(s.bestDuration / 6) / 10) : null;
    if (m === 'distance') return s.bestDistance;
    if (m === 'reps') return Math.max(...countedSets(e).map((x) => x.reps));
    if (m === 'e1rm') return toShown(s.bestE1rm, unit);
    return toShown(s.top.loadKg ?? 0, unit);
  };
  const points = exposures
    .map((e) => ({ date: e.date, value: value(e), sessionId: e.sessionId, label: setsText(e) }))
    .filter((p) => p.value !== null && Number.isFinite(p.value));
  const meta = {
    e1rm: ['Estimated max', unit], heaviest: [kind === 'assisted' ? 'Assistance' : 'Heaviest set', unit],
    reps: ['Best set', 'reps'], duration: ['Longest set', inSeconds ? 's' : 'min'], distance: ['Longest set', 'm'],
  }[m];
  return { metric: m, unit: meta[1], title: meta[0], lowerIsBetter: kind === 'assisted', points };
}

/** Weeks in a row with at least one workout, counting back from this week (or last, if this week is still empty). */
export function weekStreak(training, today, weekStart = 1) {
  const weeks = new Set(training.map((s) => weekStartOf(s.date, weekStart)));
  let wk = weekStartOf(today, weekStart);
  if (!weeks.has(wk)) wk = addDays(wk, -7);
  let current = 0;
  while (weeks.has(wk)) { current += 1; wk = addDays(wk, -7); }
  const sorted = [...weeks].sort();
  let best = 0;
  let run = 0;
  for (let i = 0; i < sorted.length; i += 1) {
    run = i > 0 && addDays(sorted[i - 1], 7) === sorted[i] ? run + 1 : 1;
    best = Math.max(best, run);
  }
  return { current, best };
}
