// Writes a Lift Log backup with ~10 weeks of realistic training, ending today, for the progress tests.
// Usage: node tests/e2e/make_backup.mjs out.json
import fs from 'node:fs';
import { buildBackup } from '../../src/data/backupCore.js';

const out = process.argv[2] ?? 'progress-backup.json';
const today = new Date();
const iso = (d) => new Date(d.getTime() + 5.5 * 3600000).toISOString().slice(0, 10); // Colombo's date
const day = (offset) => { const d = new Date(today); d.setDate(d.getDate() - offset); return d; };

// Workouts on Mon/Wed/Fri-ish going back 10 weeks, skipping one week (a break) 5 weeks ago.
const dates = [];
for (let off = 70; off >= 0; off -= 1) {
  const d = day(off);
  const dow = d.getDay();
  if (![1, 3, 5].includes(dow)) continue;
  if (off >= 35 && off < 42) continue;
  dates.push(d);
}

const lifts = {
  A: [
    { name: 'Barbell bench press', libKey: 'barbell-bench-press', kind: 'weighted', start: 60, step: 1.25, reps: 8, sets: 3 },
    { name: 'Lat pulldown', libKey: 'lat-pulldown', kind: 'weighted', start: 50, step: 1.25, reps: 10, sets: 3 },
    { name: 'Chest fly', libKey: null, kind: 'weighted', start: 12, step: 0.5, reps: 12, sets: 3 },
    { name: 'Plank', libKey: 'plank', kind: 'time', start: 45, step: 5, sets: 2 },
  ],
  B: [
    { name: 'Barbell squat', libKey: 'barbell-squat', kind: 'weighted', start: 80, step: 2.5, reps: 6, sets: 4 },
    { name: 'Pull-ups', libKey: 'pull-up', kind: 'bodyweight', start: 6, step: 0.34, sets: 3 },
    { name: 'Dumbbell lateral raise', libKey: 'dumbbell-lateral-raise', kind: 'weighted', start: 8, step: 0.25, reps: 15, sets: 3 },
    { name: 'Cable fly', libKey: 'cable-fly', kind: 'weighted', start: 15, step: 0.5, reps: 12, sets: 2 },
  ],
};

const tables = { sessions: [], sessionExercises: [], sets: [] };
let n = 0;
const id = (p) => `${p}-${(n += 1).toString(36)}`;
dates.forEach((d, i) => {
  const kind = i % 2 === 0 ? 'A' : 'B';
  const sid = id('s');
  const start = new Date(d); start.setHours(18, 0, 0, 0);
  if (start > today) start.setTime(today.getTime() - 75 * 60000); // never a workout in the future
  const end = new Date(start.getTime() + (55 + (i % 4) * 5) * 60000);
  tables.sessions.push({
    id: sid, planId: null, planVersionId: null, planDayId: null, dayPosition: 0, planName: 'Test plan',
    dayName: kind === 'A' ? 'Upper A' : 'Lower B', localDate: iso(start), timeZone: 'Asia/Colombo',
    startedAt: start.toISOString(), endedAt: end.toISOString(), status: 'completed', lightDay: false, notes: '',
  });
  lifts[kind].forEach((l, pos) => {
    const seId = id('e');
    const k = Math.floor(i / 2);
    tables.sessionExercises.push({ id: seId, sessionId: sid, position: pos, name: l.name, exerciseKey: l.name.toLowerCase(), libKey: l.libKey, kind: l.kind, target: null, group: null });
    for (let s = 0; s < l.sets; s += 1) {
      const set = { id: id('x'), sessionId: sid, sessionExerciseId: seId, position: s, kind: 'working', completed: true, loadKg: null, reps: null, durationS: null, distanceM: null };
      if (l.kind === 'weighted') { set.loadKg = Math.round((l.start + l.step * k) * 4) / 4; set.reps = l.reps - (s === l.sets - 1 ? 1 : 0); }
      if (l.kind === 'bodyweight') { set.loadKg = 0; set.reps = Math.round(l.start + l.step * k) - s; }
      if (l.kind === 'time') set.durationS = l.start + l.step * k;
      tables.sessionExercises.at(-1); tables.sets.push(set);
    }
  });
});
fs.writeFileSync(out, JSON.stringify(buildBackup(tables, { weekStart: 1 })));
console.log(`${out}: ${tables.sessions.length} workouts, ${tables.sets.length} sets, ${iso(dates[0])} to ${iso(dates.at(-1))}`);
