// Syncs the phone's records with the person's account. The phone always saves first;
// this runs in the background when signed in and online. See syncCore.js for the rules.
import { db, getMeta, setMeta } from './db.js';
import { cloud, cloudReady, currentUser } from './cloud.js';
import {
  SYNCED, SYNCED_SETTINGS, WEIGHT_PREFIX, isSyncedSetting, planPush, planPull, toCloud, chunks, stateKey,
} from './syncCore.js';

const PAGE = 1000;
const BATCH = 200;
const OVERLAP_MS = 60_000; // re-read the last minute, in case a slow save landed out of order
let timer = null;

// ---------- status, for the screen ----------

let status = { state: 'idle', at: null, message: '' };
const listeners = new Set();
function setStatus(next) {
  status = { ...status, ...next };
  for (const fn of listeners) fn(status);
}
export const syncStatus = () => status;
export function onSyncStatus(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// ---------- reading and writing the phone's records ----------

async function readLocal() {
  const out = [];
  for (const { table, pk } of SYNCED) {
    for (const row of await db.table(table).toArray()) out.push({ kind: table, id: String(row[pk]), row });
  }
  for (const key of SYNCED_SETTINGS) {
    const value = await getMeta(key);
    if (value !== undefined && value !== null) out.push({ kind: 'settings', id: key, row: { key, value } });
  }
  for (const row of await db.meta.where('key').startsWith(WEIGHT_PREFIX).toArray()) out.push({ kind: 'settings', id: row.key, row: { key: row.key, value: row.value } });
  return out;
}

async function readKnown() {
  const rows = await db.syncState.toArray();
  return new Map(rows.map((r) => [r.key, r.hash]));
}

let applying = false; // our own writes from a pull shouldn't schedule another sync

async function applyPull(puts, removes, resend = []) {
  applying = true;
  try {
    const tables = [...SYNCED.map((t) => db.table(t.table)), db.syncState, db.meta];
    await db.transaction('rw', tables, async () => {
      for (const p of puts) {
        if (p.kind === 'settings') await db.meta.put({ key: p.id, value: p.row.value });
        else await db.table(p.kind).put(p.row);
        await db.syncState.put({ key: stateKey(p.kind, p.id), hash: p.hash });
      }
      for (const r of removes) {
        if (r.kind === 'settings') await db.meta.delete(r.id);
        else await db.table(r.kind).delete(r.id);
        await db.syncState.delete(stateKey(r.kind, r.id));
      }
      // Forgetting the fingerprint makes the next push send ours again.
      for (const r of resend) await db.syncState.delete(stateKey(r.kind, r.id));
    });
  } finally {
    applying = false;
  }
}

// ---------- one sync ----------

let running = null;
let paused = false;

/**
 * Stops syncing and waits for a sync in progress to finish. Used around signing out and
 * deleting an account, so nothing is sent half-way through. Returns a function that resumes.
 */
export async function pauseSync() {
  paused = true;
  clearTimeout(timer);
  if (running) await running.catch(() => {});
  return () => { paused = false; };
}

/**
 * Sends the phone's changes, then fetches changes from other devices.
 * Safe to call often: only one runs at a time.
 * @returns {Promise<{sent:number, received:number} | null>} null when not signed in or blocked
 */
export function syncNow() {
  if (paused) return Promise.resolve(null);
  running ??= runSync().finally(() => { running = null; });
  return running;
}

async function runSync() {
  if (!cloudReady()) return null;
  if (!navigator.onLine) { setStatus({ state: 'offline' }); return null; }
  const user = await currentUser();
  if (!user) { setStatus({ state: 'signed-out' }); return null; }
  const owner = await getMeta('syncUser');
  if (owner && owner !== user.id) {
    setStatus({ state: 'other-account', message: 'This phone holds another account’s data.' });
    return null;
  }
  if (!owner) await setMeta('syncUser', user.id);

  setStatus({ state: 'syncing', message: '' });
  try {
    const sb = await cloud();
    let sent = 0;

    // 1. Push what changed here.
    const { upserts, deletes } = planPush(await readLocal(), await readKnown());
    for (const batch of chunks(upserts, BATCH)) {
      const { error } = await sb.from('records').upsert(toCloud(user.id, batch), { onConflict: 'user_id,kind,id' });
      if (error) throw error;
      await db.syncState.bulkPut(batch.map((u) => ({ key: stateKey(u.kind, u.id), hash: u.hash })));
      sent += batch.length;
    }
    for (const batch of chunks(deletes, BATCH)) {
      const { error } = await sb.from('records').upsert(toCloud(user.id, batch, true), { onConflict: 'user_id,kind,id' });
      if (error) throw error;
      await db.syncState.bulkDelete(batch.map((d) => stateKey(d.kind, d.id)));
      sent += batch.length;
    }

    // 2. Pull what changed elsewhere.
    const cursor = await getMeta('syncCursor');
    const since = cursor ? new Date(Date.parse(cursor) - OVERLAP_MS).toISOString() : '1970-01-01T00:00:00Z';
    let received = 0;
    let again = false;
    let newest = cursor ?? null;
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await sb
        .from('records')
        .select('kind,id,data,deleted,updated_at')
        .gt('updated_at', since)
        .order('updated_at', { ascending: true })
        .order('kind', { ascending: true })
        .order('id', { ascending: true })
        .range(from, from + PAGE - 1);
      if (error) throw error;
      if (!data.length) break;
      const localNow = new Map((await readLocal()).map((r) => [stateKey(r.kind, r.id), r.row]));
      const { puts, removes, resend } = planPull(data, (k, id) => localNow.get(stateKey(k, id)), await readKnown());
      await applyPull(puts, removes, resend);
      again ||= resend.length > 0;
      received += puts.length + removes.length;
      newest = data.at(-1).updated_at;
      if (data.length < PAGE) break;
    }
    if (newest) await setMeta('syncCursor', newest);

    setStatus({ state: 'idle', at: new Date().toISOString(), message: '' });
    if (again) scheduleSync();
    return { sent, received };
  } catch (e) {
    console.error('[liftlog] sync failed', e);
    setStatus({ state: navigator.onLine ? 'error' : 'offline', message: navigator.onLine ? 'Sync didn’t finish. It will try again.' : '' });
    return null;
  }
}

/** How many changes are waiting to be sent (for the sign-out check). */
export async function pendingChanges() {
  const { upserts, deletes } = planPush(await readLocal(), await readKnown());
  return upserts.length + deletes.length;
}

// ---------- when to sync ----------

export function scheduleSync(delayMs = 4000) {
  if (applying || paused || !cloudReady()) return;
  clearTimeout(timer);
  timer = setTimeout(() => { syncNow(); }, delayMs);
}

let started = false;
/** Starts background syncing: after changes, when the app comes back, and when the signal returns. */
export function startSync() {
  if (started || !cloudReady()) return;
  started = true;
  for (const { table } of SYNCED) {
    const t = db.table(table);
    t.hook('creating', () => { scheduleSync(); });
    t.hook('updating', () => { scheduleSync(); });
    t.hook('deleting', () => { scheduleSync(); });
  }
  db.meta.hook('creating', (_pk, obj) => { if (isSyncedSetting(obj?.key)) scheduleSync(); });
  db.meta.hook('updating', (_mods, pk) => { if (isSyncedSetting(pk)) scheduleSync(); });
  window.addEventListener('online', () => scheduleSync(500));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') scheduleSync(500); });
  scheduleSync(1500);
}

// ---------- leaving an account ----------

/** Removes every synced record and sync note from this phone. Workouts in the account stay in the cloud. */
export async function clearPhoneData() {
  applying = true;
  try {
    const tables = [...SYNCED.map((t) => db.table(t.table)), db.syncState, db.meta];
    await db.transaction('rw', tables, async () => {
      for (const t of tables) if (t !== db.meta) await t.clear();
      for (const key of [...SYNCED_SETTINGS, 'syncCursor', 'syncUser', 'rest']) await db.meta.delete(key);
      await db.meta.where('key').startsWith('draft:').delete();
      await db.meta.where('key').startsWith(WEIGHT_PREFIX).delete();
    });
  } finally {
    applying = false;
  }
}

/** Starts this phone fresh for the signed-in account (after "remove the other account's data"). */
export async function adoptPhoneForCurrentUser() {
  await clearPhoneData();
  const user = await currentUser();
  if (user) await setMeta('syncUser', user.id);
  return syncNow();
}

