// Saves imported history on the phone, matched to the app's exercises, and can take it back out.
import { db, newId, timeZone } from './db.js';
import { LIBRARY, matchExercise, normName } from './library.js';
import { hashText } from './syncCore.js';
import { toKg } from '../domain/units.js';
import { kindFromSets } from '../domain/historyImport.js';

const EQUIP = [
  [/smith/i, 'smith', 'Smith machine'], [/barbell/i, 'barbell', 'Barbell'], [/dumbbell/i, 'dumbbell', 'Dumbbell'], [/cable/i, 'cable', 'Cable'],
  [/ez/i, 'ez-bar', 'EZ-bar'], [/kettlebell/i, 'kettlebell', 'Kettlebell'], [/band/i, 'band', 'Band'], [/machine|plate loaded|lever/i, 'machine', 'Machine'],
];

const BY_KEY = new Map(LIBRARY.map((ex) => [ex.key, ex]));
/** Names other apps use that don't look like ours. */
const KNOWN = {
  'chest fly (machine)': 'pec-deck', 'chest fly (dumbbell)': 'dumbbell-fly', 'chest fly (cable)': 'cable-fly', 'butterfly (machine)': 'pec-deck',
  'triceps dip': 'dip', 'chest dip': 'dip', 'triceps dip (assisted)': 'assisted-dip', 'chest dip (assisted)': 'assisted-dip',
  'triceps extension (dumbbell)': 'overhead-dumbbell-triceps-extension', 'triceps extension (cable)': 'overhead-rope-triceps-extension',
};

/**
 * "Bench Press (Barbell)" → Barbell bench press. The equipment has to agree: "Lateral Raise (Band)" must
 * not land in the dumbbell version's history. No match keeps the name as one of your own exercises, with
 * the muscles of the closest lift.
 * @returns {{ lib: object|null, like: object|null }}
 */
export function matchImported(name, custom = []) {
  const own = custom.find((x) => x.name.toLowerCase() === name.toLowerCase());
  if (own) return { lib: own, like: null };
  const known = KNOWN[name.toLowerCase()];
  if (known) return { lib: BY_KEY.get(known), like: null };
  const plain = name.replace(/\s+-\s+[^(]*\bgrip\b/i, ''); // "Seated Cable Row - V Grip (Cable)"
  const m = plain.match(/^(.*?)\s*\(([^)]*)\)\s*$/);
  if (!m) return { lib: matchExercise(plain, custom), like: null };
  const [, base, q] = m;
  if (/assisted/i.test(q)) { const lib = matchExercise(`Assisted ${base}`, custom); return lib?.kind === 'assisted' ? { lib, like: null } : { lib: null, like: matchExercise(base, custom) }; }
  const equip = EQUIP.find(([re]) => re.test(q));
  if (!equip) return { lib: matchExercise(base, custom), like: null };
  const [, kind, word] = equip;
  const fits = (ex) => ex && (ex.equipment === kind || (kind === 'machine' && ex.equipment === 'cable') || (kind === 'barbell' && ex.equipment === 'ez-bar'));
  const isNamed = (ex, t) => [ex.name, ...(ex.aliases ?? [])].some((n) => normName(n) === normName(t));
  // The equipment word can sit anywhere: "Incline Bench Press (Dumbbell)" is an incline dumbbell bench press.
  const words = base.split(/\s+/);
  const tries = [...words.map((_, i) => [...words.slice(0, i), word, ...words.slice(i)].join(' ')), `${base} ${word}`, base];
  for (const t of tries) { const lib = matchExercise(t, custom); if (fits(lib) && isNamed(lib, t)) return { lib, like: null }; }
  // A lift the app knows by exactly this name, but with other equipment, is a different exercise here.
  const same = matchExercise(base, custom);
  if (same && isNamed(same, base)) return { lib: null, like: same };
  for (const t of tries) { const lib = matchExercise(t, custom); if (fits(lib)) return { lib, like: null }; }
  return { lib: null, like: same ?? null };
}

/** The match for every exercise name in a file. */
export function matchAll(names, custom = []) {
  return new Map(names.map(({ name }) => [name, matchImported(name, custom)]));
}

const at = (w) => new Date(`${w.date}T${w.time ? w.time.map((n) => String(n).padStart(2, '0')).join(':') : '12:00'}:00`);
const near = (a, b) => Math.abs(Date.parse(a) - b) < 3 * 60_000;

/** Which workouts are already on the phone, from an earlier import or logged here. */
async function alreadyHere(workouts) {
  const byDate = new Map();
  for (const s of await db.sessions.where('status').equals('completed').toArray()) byDate.set(s.localDate, [...(byDate.get(s.localDate) ?? []), s]);
  return new Set(workouts.filter((w) => (byDate.get(w.date) ?? []).some((s) => s.id === idOf(w) || (w.time ? near(s.startedAt, at(w).getTime()) : s.dayName === w.name))).map((w) => w.key));
}
const idOf = (w) => `imp-${hashText(w.key)}`;

export const countNew = async (workouts) => workouts.length - (await alreadyHere(workouts)).size;

/**
 * Adds the workouts. Safe to run twice on the same file: a workout already here is left alone.
 * @param {object} history from readHistory
 * @param {Map<string, {lib, like}>} matches
 */
export async function saveHistory(history, matches) {
  const importId = newId();
  const have = await alreadyHere(history.workouts);
  const fresh = history.workouts.filter((w) => !have.has(w.key));
  const sessions = []; const exercises = []; const sets = [];
  const own = new Map(); // names kept as your own exercises
  const allSets = new Map();
  for (const w of fresh) for (const e of w.exercises) allSets.set(e.name, [...(allSets.get(e.name) ?? []), ...e.sets]);
  for (const [name, list] of allSets) {
    const { lib, like } = matches.get(name) ?? {};
    if (lib) continue;
    own.set(name, { key: `own-${newId()}`, name, kind: kindFromSets(list, name), equipment: 'other', primary: like?.primary ?? [], secondary: like?.secondary ?? [], aliases: [], custom: true });
  }
  const now = new Date().toISOString();
  for (const w of fresh) {
    const id = idOf(w);
    const start = at(w);
    sessions.push({
      id, planId: null, planVersionId: null, planDayId: null, dayPosition: null, planName: '', dayName: w.name,
      localDate: w.date, timeZone: timeZone(), startedAt: start.toISOString(), endedAt: w.minutes ? new Date(start.getTime() + w.minutes * 60_000).toISOString() : null,
      status: 'completed', lightDay: w.light, notes: '', importId, importedAt: now, importedFrom: history.source,
    });
    w.exercises.forEach((e, i) => {
      const seId = `${id}-${i}`;
      const ex = matches.get(e.name)?.lib ?? own.get(e.name);
      const kind = kindFromSets(e.sets, e.name, ex.kind);
      exercises.push({ id: seId, sessionId: id, position: i, slotId: null, exerciseKey: '', libKey: ex.key, name: ex.name, kind, targetSets: null, target: null, steps: null, stepLoads: null, group: null, notes: '', swappedFrom: null });
      e.sets.forEach((s, j) => sets.push({
        id: `${seId}-${j}`, sessionExerciseId: seId, sessionId: id, position: j, kind: s.kind,
        loadKg: s.load === null ? (kind === 'bodyweight' ? 0 : null) : toKg(s.load, s.unit), reps: s.reps, durationS: s.durationS, distanceM: s.distanceM, completed: true, completedAt: start.toISOString(),
      }));
    });
  }
  await db.transaction('rw', db.sessions, db.sessionExercises, db.sets, db.exercises, async () => {
    if (own.size) await db.exercises.bulkPut([...own.values()]);
    await db.sessions.bulkPut(sessions);
    await db.sessionExercises.bulkPut(exercises);
    await db.sets.bulkPut(sets);
  });
  return { importId, added: sessions.length, sets: sets.length, alreadyHere: have.size };
}

/** Past imports still on the phone, newest first. */
export async function listImports() {
  const by = new Map();
  await db.sessions.filter((s) => !!s.importId).each((s) => {
    const x = by.get(s.importId) ?? { id: s.importId, at: s.importedAt, from: s.importedFrom, workouts: 0, first: s.localDate, last: s.localDate };
    x.workouts += 1;
    if (s.localDate < x.first) x.first = s.localDate;
    if (s.localDate > x.last) x.last = s.localDate;
    by.set(s.importId, x);
  });
  return [...by.values()].sort((a, b) => (a.at < b.at ? 1 : -1));
}

/** Takes one import back out. Workouts logged in the app are never touched. */
export async function removeImport(importId) {
  await db.transaction('rw', db.sessions, db.sessionExercises, db.sets, async () => {
    const ids = (await db.sessions.filter((s) => s.importId === importId).toArray()).map((s) => s.id);
    await db.sets.where('sessionId').anyOf(ids).delete();
    await db.sessionExercises.where('sessionId').anyOf(ids).delete();
    await db.sessions.bulkDelete(ids);
  });
}

export const SOURCES = { strong: 'Strong', hevy: 'Hevy', sheet: 'a spreadsheet' };
