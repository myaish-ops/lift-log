import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBackup, checkBackup, setsCsv, BACKUP_FORMAT } from '../../src/data/backupCore.js';

const sessions = [
  { id: 's2', status: 'completed', startedAt: '2026-12-20T10:00:00Z', localDate: '2026-12-20', planName: 'P', dayName: 'Lower', lightDay: true },
  { id: 's1', status: 'completed', startedAt: '2026-12-19T10:00:00Z', localDate: '2026-12-19', planName: 'P', dayName: 'Upper, "heavy"', lightDay: false },
  { id: 's3', status: 'in_progress', startedAt: '2026-12-21T10:00:00Z', localDate: '2026-12-21', planName: 'P', dayName: 'Pull' },
];
const sessionExercises = [
  { id: 'e1', sessionId: 's1', position: 0, name: 'Bench press' },
  { id: 'e2', sessionId: 's2', position: 0, name: '=SUM(A1)' },
  { id: 'e3', sessionId: 's2', position: 1, name: 'Plank' },
  { id: 'e4', sessionId: 's3', position: 0, name: 'Row' },
];
const sets = [
  { id: 'a', sessionId: 's1', sessionExerciseId: 'e1', position: -1, kind: 'warmup', loadKg: 20, reps: 10, completed: true },
  { id: 'b', sessionId: 's1', sessionExerciseId: 'e1', position: 0, kind: 'working', loadKg: 60, reps: 8, completed: true },
  { id: 'c', sessionId: 's1', sessionExerciseId: 'e1', position: 1, kind: 'working', loadKg: 62.5, reps: 6, completed: false },
  { id: 'd', sessionId: 's2', sessionExerciseId: 'e2', position: 0, kind: 'working', loadKg: 100, reps: 5, completed: true },
  { id: 'e', sessionId: 's2', sessionExerciseId: 'e3', position: 0, kind: 'working', loadKg: null, durationS: 90, completed: true },
  { id: 'f', sessionId: 's3', sessionExerciseId: 'e4', position: 0, kind: 'working', loadKg: 50, reps: 10, completed: true },
];

test('the sets spreadsheet: finished workouts only, oldest first, safe cells', () => {
  const lines = setsCsv(sessions, sessionExercises, sets).trim().split('\r\n');
  assert.equal(lines[0], 'Date,Plan,Day,Exercise,Set type,Set,Weight (kg),Reps,Minutes,Metres,Done,Light day');
  assert.equal(lines.length, 1 + 5); // the unfinished workout is left out
  assert.equal(lines[1], '2026-12-19,P,"Upper, ""heavy""",Bench press,Warm-up,1,20,10,,,Yes,');
  assert.equal(lines[2], '2026-12-19,P,"Upper, ""heavy""",Bench press,Working,1,60,8,,,Yes,');
  assert.equal(lines[3], '2026-12-19,P,"Upper, ""heavy""",Bench press,Working,2,62.5,6,,,No,');
  assert.equal(lines[4], "2026-12-20,P,Lower,'=SUM(A1),Working,1,100,5,,,Yes,Yes");
  assert.equal(lines[5], '2026-12-20,P,Lower,Plank,Working,1,,,1.5,,Yes,Yes');
});

test('a backup round-trips through the check', () => {
  const b = buildBackup({ plans: [{ id: 'p1' }], sessions, sets, exercises: [{ key: 'own-1', name: 'Mine' }] }, { weekStart: 0, activePlanId: 'p1' }, new Date('2026-12-20T00:00:00Z'));
  assert.equal(b.format, BACKUP_FORMAT);
  assert.deepEqual(b.settings, { activePlanId: 'p1', weekStart: 0 });
  assert.deepEqual(b.tables.planDays, []);
  const c = checkBackup(JSON.parse(JSON.stringify(b)));
  assert.equal(c.ok, true);
  assert.equal(c.workouts, 2);
  assert.equal(c.plans, 1);
  assert.equal(c.counts.sets, 6);
});

test('bad files are refused before anything is written', () => {
  assert.equal(checkBackup(null).ok, false);
  assert.match(checkBackup({ format: 'other' }).error, /isn't a Lift Log backup/);
  assert.match(checkBackup({ format: BACKUP_FORMAT, version: 99, tables: {} }).error, /newer version/);
  assert.match(checkBackup({ format: BACKUP_FORMAT, version: 1, tables: { sets: 'x' } }).error, /damaged/);
  assert.match(checkBackup({ format: BACKUP_FORMAT, version: 1, tables: { sets: [{ noId: 1 }] } }).error, /damaged \(sets\)/);
  assert.match(checkBackup({ format: BACKUP_FORMAT, version: 1, tables: { exercises: [{ id: 'x' }] } }).error, /damaged \(exercises\)/);
});
