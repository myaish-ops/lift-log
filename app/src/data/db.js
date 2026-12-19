// The on-device database (IndexedDB via Dexie). Everything is saved here first,
// so logging works with no signal. Cloud sync arrives in Stage 4.
import Dexie from 'dexie';

export const db = new Dexie('liftlog');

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
