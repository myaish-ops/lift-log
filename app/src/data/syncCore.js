// The decisions behind syncing, as pure functions (no database, no network), so they can be tested.
//
// How sync works:
//  - Every record lives on the phone first. For each one we remember a fingerprint (hash)
//    of the version last sent to or received from the cloud.
//  - Push: a record whose fingerprint changed is sent; a remembered record that's gone is sent as deleted.
//  - Pull: records changed in the cloud since the last pull are applied, unless the phone changed
//    that record since the last sync (then the phone's version is sent next time and wins).

/** Tables that sync, with the field that names each record. "settings" comes from a few meta keys. */
export const SYNCED = [
  { table: 'plans', pk: 'id' },
  { table: 'planVersions', pk: 'id' },
  { table: 'planDays', pk: 'id' },
  { table: 'planExercises', pk: 'id' },
  { table: 'sessions', pk: 'id' },
  { table: 'sessionExercises', pk: 'id' },
  { table: 'sets', pk: 'id' },
  { table: 'exercises', pk: 'key' },
];
export const SYNCED_SETTINGS = ['activePlanId', 'weekStart', 'exerciseLinks', 'accent', 'look', 'barKg', 'ezBarKg', 'trapBarKg', 'smithBarKg', 'shareName', 'unit', 'exerciseUnits', 'platesKg', 'platesLb', 'exerciseNotes', 'exerciseRest', 'workoutView'];
/** Body weight: one setting per day ("bw:2026-12-30"), so two phones can each add days without clashing. */
export const WEIGHT_PREFIX = 'bw:';
export const isSyncedSetting = (key) => SYNCED_SETTINGS.includes(key) || String(key).startsWith(WEIGHT_PREFIX);
/**
 * Settings the app never deletes (a removed weight is saved as empty instead). If the cloud says one
 * was deleted, an older version of the app did it, because it didn't know the setting: keep ours.
 */
const NEVER_DELETED = new Set(['look', 'shareName', 'ezBarKg', 'trapBarKg', 'smithBarKg', 'unit', 'exerciseUnits', 'platesKg', 'platesLb', 'exerciseNotes', 'exerciseRest', 'workoutView']);
export const neverDeleted = (kind, id) => kind === 'settings' && (NEVER_DELETED.has(id) || String(id).startsWith(WEIGHT_PREFIX));

/** A fast 53-bit string hash (cyrb53), as a short string. */
export function hashText(str) {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i += 1) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/** JSON with keys in a fixed order, so the same record always gives the same fingerprint. */
export function stableJson(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value ?? null);
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  const keys = Object.keys(value).filter((k) => value[k] !== undefined).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableJson(value[k])}`).join(',')}}`;
}

export const fingerprint = (row) => hashText(stableJson(row));
export const stateKey = (kind, id) => `${kind}:${id}`;

/**
 * What to send.
 * @param {{kind:string, id:string, row:object}[]} local every synced record on the phone
 * @param {Map<string,string>} known stateKey → fingerprint last synced
 * @returns {{ upserts: {kind,id,row,hash}[], deletes: {kind,id}[] }}
 */
export function planPush(local, known) {
  const upserts = [];
  const present = new Set();
  for (const r of local) {
    const key = stateKey(r.kind, r.id);
    present.add(key);
    const hash = fingerprint(r.row);
    if (known.get(key) !== hash) upserts.push({ ...r, hash });
  }
  const deletes = [];
  for (const key of known.keys()) {
    if (!present.has(key)) {
      const i = key.indexOf(':');
      const kind = key.slice(0, i);
      const id = key.slice(i + 1);
      // A setting this version doesn't know came from a newer one on another phone: leave it alone.
      if (kind === 'settings' && !isSyncedSetting(id)) continue;
      deletes.push({ kind, id });
    }
  }
  return { upserts, deletes };
}

/**
 * What to do with records that arrived from the cloud.
 * @param {{kind,id,data,deleted}[]} remote
 * @param {(kind:string, id:string) => object|undefined} localRow the phone's current record
 * @param {Map<string,string>} known stateKey → fingerprint last synced
 * @returns {{ puts: {kind,id,row,hash}[], removes: {kind,id}[], resend: {kind,id}[], kept: number }}
 */
export function planPull(remote, localRow, known) {
  const puts = [];
  const removes = [];
  const resend = [];
  let kept = 0;
  for (const r of remote) {
    const key = stateKey(r.kind, r.id);
    const mine = localRow(r.kind, r.id);
    const changedHere = mine !== undefined && known.get(key) !== fingerprint(mine);
    if (changedHere) { kept += 1; continue; } // the phone's newer version goes up next push
    if (r.deleted) {
      if (mine !== undefined && neverDeleted(r.kind, r.id)) { resend.push({ kind: r.kind, id: r.id }); kept += 1; continue; }
      if (mine !== undefined || known.has(key)) removes.push({ kind: r.kind, id: r.id });
    } else if (r.data && typeof r.data === 'object') {
      const hash = fingerprint(r.data);
      if (known.get(key) !== hash || mine === undefined) puts.push({ kind: r.kind, id: r.id, row: r.data, hash });
    }
  }
  return { puts, removes, resend, kept };
}

/** Rows for the cloud table. */
export const toCloud = (userId, items, deleted = false) => items.map((x) => ({
  user_id: userId,
  kind: x.kind,
  id: String(x.id),
  data: deleted ? null : x.row,
  deleted,
}));

/** Splits a list into chunks for batched requests. */
export function chunks(list, size) {
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}
