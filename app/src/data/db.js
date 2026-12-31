// The on-device database (IndexedDB via Dexie). Everything is saved here first,
// so logging works with no signal. Cloud sync arrives in Stage 4.
import Dexie from 'dexie';
import { matchExercise, historyKey, LIBRARY_VERSION } from './library.js';
import { setPlan } from '../domain/pyramid.js';
import { BARS } from '../domain/plates.js';
import { DB_NAME } from '../lib/demo.js';

export const db = new Dexie(DB_NAME);

db.version(1).stores({
  plans: 'id',
  planVersions: 'id, planId',
  planDays: 'id, versionId',
  planExercises: 'id, dayId',
  sessions: 'id, status, localDate, planDayId, startedAt',
  sessionExercises: 'id, sessionId, exerciseKey',
  sets: 'id, sessionExerciseId, sessionId',
  meta: 'key',
});

// Stage 3: your own exercises, and library links, pyramids and supersets on plan and session exercises.
db.version(2).stores({
  exercises: 'key',
}).upgrade(async (tx) => {
  // No awaits on anything but Dexie in here: IndexedDB closes an idle upgrade transaction.
  const fill = (row) => {
    const out = { libKey: row.libKey ?? matchExercise(row.name)?.key ?? null, group: row.group ?? null };
    if (row.steps === undefined) {
      const p = setPlan(null, row.notes);
      out.steps = p ? p.reps : null;
      out.stepLoads = p ? p.loads : null;
    }
    return out;
  };
  await tx.table('planExercises').toCollection().modify((row) => { Object.assign(row, fill(row)); });
  await tx.table('sessionExercises').toCollection().modify((row) => { Object.assign(row, fill(row)); });
});

// Stage 4: what was last synced for each record (a fingerprint), so only changes are sent.
db.version(3).stores({
  syncState: 'key',
});

// Dec 2026: history follows the lift, not the exact name typed ("Bench Press" in one plan and
// "Barbell bench press" in the next share one history; so do "Push-ups" and "pushups").
db.version(4).stores({
  sessionExercises: 'id, sessionId, exerciseKey, historyKey',
}).upgrade(async (tx) => {
  await tx.table('sessionExercises').toCollection().modify((row) => { row.historyKey = historyKey(row); });
});

// Every write keeps the key right, including workouts that arrive from another phone.
db.sessionExercises.hook('creating', (_pk, obj) => { obj.historyKey = historyKey(obj); });
db.sessionExercises.hook('updating', (mods, _pk, obj) => {
  if (!('name' in mods) && !('libKey' in mods) && obj.historyKey) return undefined;
  const key = historyKey({ ...obj, ...mods });
  return key === obj.historyKey ? undefined : { historyKey: key };
});

/**
 * When the app learns new lift names, workouts saved earlier are matched again once, so a lift that
 * was "unknown" joins its library history. Only keys that change are written.
 * @returns {Promise<number>} how many exercises changed
 */
export async function refreshHistoryKeys() {
  if ((await getMeta('libraryVersion')) === LIBRARY_VERSION) return 0;
  let changed = 0;
  await db.transaction('rw', db.sessionExercises, db.meta, async () => {
    await db.sessionExercises.toCollection().modify((row) => {
      const key = historyKey(row);
      if (key !== row.historyKey) { row.historyKey = key; changed += 1; }
    });
    await db.meta.put({ key: 'libraryVersion', value: LIBRARY_VERSION });
  });
  return changed;
}

export function newId() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function getMeta(key) {
  return (await db.meta.get(key))?.value;
}

export function setMeta(key, value) {
  return db.meta.put({ key, value });
}

/** Asks the browser to keep this site's data. Safari also keeps it when the app is on the Home Screen. */
export async function askToPersist() {
  try {
    if (navigator.storage?.persisted && !(await navigator.storage.persisted())) {
      await navigator.storage.persist();
    }
  } catch {
    // Not supported: nothing to do.
  }
}

export const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

/** The plates ticked in Settings, per unit (undefined where never changed). */
export const gymPlates = async () => ({ kg: await getMeta('platesKg'), lb: await getMeta('platesLb') });

/** What the person said each bar weighs, by type; undefined where they haven't been asked yet. */
export async function barWeights() {
  const out = {};
  for (const [type, bar] of Object.entries(BARS)) out[type] = (await getMeta(bar.setting)) ?? undefined;
  return out;
}
