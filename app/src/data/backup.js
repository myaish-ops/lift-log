// Saving and restoring backups, and the sets spreadsheet. Works with or without an account.
import { db, getMeta, setMeta } from './db.js';
import { SYNCED, SYNCED_SETTINGS } from './syncCore.js';
import { buildBackup, checkBackup, setsCsv } from './backupCore.js';

const today = () => new Date().toISOString().slice(0, 10);

function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export async function downloadBackup() {
  const tables = {};
  for (const { table } of SYNCED) tables[table] = await db.table(table).toArray();
  const settings = {};
  for (const k of SYNCED_SETTINGS) settings[k] = await getMeta(k);
  download(`Lift Log backup ${today()}.json`, JSON.stringify(buildBackup(tables, settings)), 'application/json');
}

export async function downloadSetsCsv() {
  const csv = setsCsv(await db.sessions.toArray(), await db.sessionExercises.toArray(), await db.sets.toArray());
  // The byte-order mark makes Excel read accented names correctly.
  download(`Lift Log sets ${today()}.csv`, `\uFEFF${csv}`, 'text/csv');
}

/** Reads a chosen file and checks it. Nothing is written yet. */
export async function readBackupFile(file) {
  if (file.size > 50 * 1024 * 1024) return { ok: false, error: 'That file is too large to be a Lift Log backup.' };
  let obj;
  try { obj = JSON.parse(await file.text()); } catch { return { ok: false, error: "That file isn't a Lift Log backup." }; }
  const check = checkBackup(obj);
  return check.ok ? { ...check, backup: obj } : check;
}

/**
 * Adds a checked backup to the phone. Records with the same id are replaced by the backup's;
 * nothing else is removed. With an account, the restored records then sync.
 */
export async function restoreBackup(backup) {
  const tables = SYNCED.map((t) => db.table(t.table));
  await db.transaction('rw', [...tables, db.meta], async () => {
    for (const { table } of SYNCED) {
      const rows = backup.tables[table] ?? [];
      if (rows.length) await db.table(table).bulkPut(rows);
    }
    for (const k of SYNCED_SETTINGS) {
      if (backup.settings?.[k] !== undefined && (await getMeta(k)) == null) await setMeta(k, backup.settings[k]);
    }
  });
}
