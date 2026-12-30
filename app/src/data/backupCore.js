// Backups and spreadsheets, as pure functions. backup.js does the reading and writing.
import { SYNCED, isSyncedSetting } from './syncCore.js';

export const BACKUP_FORMAT = 'lift-log-backup';
export const BACKUP_VERSION = 1;

/** Everything on the phone as one object, ready to save as a .json file. */
export function buildBackup(tables, settings, now = new Date()) {
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: now.toISOString(),
    settings: Object.fromEntries(Object.keys(settings).filter((k) => isSyncedSetting(k) && settings[k] !== undefined && settings[k] !== null).map((k) => [k, settings[k]])),
    tables: Object.fromEntries(SYNCED.map(({ table }) => [table, tables[table] ?? []])),
  };
}

const LIMIT_ROWS = 500_000;

/**
 * Checks a backup file before anything is written.
 * @returns {{ok:true, counts:Record<string,number>, workouts:number, plans:number} | {ok:false, error:string}}
 */
export function checkBackup(obj) {
  if (!obj || typeof obj !== 'object') return { ok: false, error: "That file isn't a Lift Log backup." };
  if (obj.format !== BACKUP_FORMAT) return { ok: false, error: "That file isn't a Lift Log backup." };
  if (typeof obj.version !== 'number' || obj.version > BACKUP_VERSION) {
    return { ok: false, error: 'That backup is from a newer version of Lift Log. Update the app and try again.' };
  }
  if (!obj.tables || typeof obj.tables !== 'object') return { ok: false, error: 'That backup is damaged: it has no data.' };
  const counts = {};
  let total = 0;
  for (const { table, pk } of SYNCED) {
    const rows = obj.tables[table] ?? [];
    if (!Array.isArray(rows)) return { ok: false, error: `That backup is damaged (${table}).` };
    for (const r of rows) {
      if (!r || typeof r !== 'object' || Array.isArray(r) || (typeof r[pk] !== 'string' && typeof r[pk] !== 'number')) {
        return { ok: false, error: `That backup is damaged (${table}).` };
      }
    }
    counts[table] = rows.length;
    total += rows.length;
  }
  if (total > LIMIT_ROWS) return { ok: false, error: 'That backup is too large to restore.' };
  return { ok: true, counts, workouts: (obj.tables.sessions ?? []).filter((s) => s.status === 'completed').length, plans: counts.plans };
}

const csvCell = (v) => {
  if (v === null || v === undefined) return '';
  const s = String(v);
  // Cells starting with = + - @ are written as text, so a spreadsheet never runs them as formulas.
  const safe = /^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

/**
 * Every logged set of every finished workout, one row each, oldest first.
 * Columns suit Excel and Google Sheets.
 */
export function setsCsv(sessions, sessionExercises, sets) {
  const head = ['Date', 'Plan', 'Day', 'Exercise', 'Set type', 'Set', 'Weight (kg)', 'Reps', 'Minutes', 'Metres', 'Done', 'Light day'];
  const byId = new Map(sessions.map((s) => [s.id, s]));
  const exById = new Map(sessionExercises.map((e) => [e.id, e]));
  const rows = [];
  for (const set of sets) {
    const session = byId.get(set.sessionId);
    const ex = exById.get(set.sessionExerciseId);
    if (!session || !ex || session.status !== 'completed') continue;
    rows.push({ session, ex, set });
  }
  rows.sort((a, b) => (a.session.startedAt < b.session.startedAt ? -1 : a.session.startedAt > b.session.startedAt ? 1 : 0)
    || a.ex.position - b.ex.position || a.set.position - b.set.position);
  const counters = new Map();
  const lines = [head.map(csvCell).join(',')];
  for (const { session, ex, set } of rows) {
    const key = `${ex.id}:${set.kind}`;
    counters.set(key, (counters.get(key) ?? 0) + 1);
    lines.push([
      session.localDate,
      session.planName,
      session.dayName,
      ex.name,
      { working: 'Working', warmup: 'Warm-up', drop: 'Drop' }[set.kind] ?? set.kind,
      counters.get(key),
      set.loadKg === null || set.loadKg === undefined ? null : Math.round(set.loadKg * 100) / 100,
      set.reps,
      set.durationS === null || set.durationS === undefined ? null : Math.round((set.durationS / 60) * 100) / 100,
      set.distanceM,
      set.completed ? 'Yes' : 'No',
      session.lightDay ? 'Yes' : '',
    ].map(csvCell).join(','));
  }
  return `${lines.join('\r\n')}\r\n`;
}
