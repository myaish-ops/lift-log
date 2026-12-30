import test from 'node:test';
import assert from 'node:assert/strict';
import { rowsFromCsv } from '../../src/data/planDraft.js';
import { readHistory, readDate, kindFromSets } from '../../src/domain/historyImport.js';
import { matchImported } from '../../src/data/historyImport.js';
import { STARTERS, starterDraft } from '../../src/data/starters.js';
import { draftProblems } from '../../src/data/planDraft.js';

const read = (csv, o = {}) => readHistory(rowsFromCsv(csv), { today: '2026-12-31', ...o });
const STRONG = `Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps,Distance,Seconds,Notes,Workout Notes,RPE
2025-03-28 17:29:00,"Push, heavy",1h 5m,"Bench Press (Barbell)",W,40.0,10.0,0,0.0,"","",
2025-03-28 17:29:00,"Push, heavy",1h 5m,"Bench Press (Barbell)",1,80.0,8.0,0,0.0,"felt ""good""","",8
2025-03-28 17:29:00,"Push, heavy",1h 5m,"Bench Press (Barbell)",Rest Timer,0,0,0,120.0,"","",
2025-03-28 17:29:00,"Push, heavy",1h 5m,"Plank",1,0,0,0,60.0,"","",
2025-03-30 09:00:00,Pull,55m,"Pull Up",1,0,9,0,0,"","",`;
const HEVY = `"title","start_time","end_time","description","exercise_title","superset_id","exercise_notes","set_index","set_type","weight_lbs","reps","distance_miles","duration_seconds","rpe"
"Legs","28 Mar 2025, 17:29","28 Mar 2025, 18:41","","Squat (Barbell)",,"",0,"warmup",135,5,,,
"Legs","28 Mar 2025, 17:29","28 Mar 2025, 18:41","","Squat (Barbell)",,"",1,"normal",225,5,,,8
"Legs","28 Mar 2025, 17:29","28 Mar 2025, 18:41","","Treadmill",,"",0,"normal",,,1,600,`;

test('Strong files: workouts, warm-ups, timed sets, and the unit is asked', () => {
  const r = read(STRONG);
  assert.equal(r.source, 'strong');
  assert.equal(r.needsUnit, true);
  assert.equal(r.workouts.length, 2);
  const [push, pull] = r.workouts;
  assert.deepEqual([push.name, push.date, push.time, push.minutes], ['Push, heavy', '2025-03-28', [17, 29], 65]);
  assert.deepEqual(push.exercises[0].sets.map((s) => [s.kind, s.load, s.reps]), [['warmup', 40, 10], ['working', 80, 8]]);
  assert.equal(push.exercises[1].sets[0].durationS, 60);
  assert.equal(pull.exercises[0].sets[0].load, null);
  assert.equal(r.skipped, 0, 'rest timer rows are not workouts and not errors');
  const semi = read(STRONG.split('\n').slice(0, 3).map((l, i) => (i ? l.replaceAll('"Push, heavy"', 'Push').replaceAll(',', ';') : 'Workout;x'.length && 'Date;Workout Name;Duration (sec);Exercise Name;Set Order;Weight (kg);Reps;Distance (meters);Seconds;Notes;Workout Notes;RPE')).join('\n'));
  assert.equal(semi.needsUnit, false);
  assert.equal(semi.workouts[0].exercises[0].sets[1].load, 80);
});

test('Hevy files: pounds and miles from the headings, length from start and end', () => {
  const r = read(HEVY);
  assert.equal(r.source, 'hevy');
  assert.equal(r.needsUnit, false);
  const [w] = r.workouts;
  assert.equal(w.minutes, 72);
  assert.deepEqual(w.exercises[0].sets.map((s) => [s.kind, s.load, s.unit]), [['warmup', 135, 'lb'], ['working', 225, 'lb']]);
  assert.deepEqual([w.exercises[1].sets[0].distanceM, w.exercises[1].sets[0].durationS], [1609, 600]);
});

test('any sheet: day/month order is worked out or asked, sets are expanded, bad rows counted', () => {
  const sheet = (a, b) => `Date,Exercise,Sets,Reps,Weight (kg)\n${a},Squat,3,5,100\n${b},Squat,3,5,102.5`;
  assert.equal(read(sheet('03/04/2026', '05/04/2026')).needsOrder, true);
  assert.equal(read(sheet('03/04/2026', '05/04/2026'), { order: 'mdy' }).workouts[0].date, '2026-03-04');
  const known = read(sheet('03/04/2026', '25/04/2026'));
  assert.equal(known.needsOrder, false);
  assert.deepEqual(known.workouts.map((w) => w.date), ['2026-04-03', '2026-04-25']);
  assert.equal(known.workouts[0].exercises[0].sets.length, 3);
  const messy = read('Date,Exercise,Reps,Weight\nnonsense,Squat,5,100\n2027-05-01,Squat,5,100\n2026-02-30,Squat,5,100\n2026-02-01,Squat,,100\n2026-02-01,Squat,5,"102,5"');
  assert.equal(messy.skipped, 4);
  assert.equal(messy.workouts[0].exercises[0].sets[0].load, 102.5);
  assert.equal(read('a,b\n1,2').ok, false);
  assert.equal(read('Date,Exercise,Reps\n').ok, false);
});

test('dates people and apps write', () => {
  const d = (t, o) => { const r = readDate(t, o); return r && [r.date, r.time]; };
  assert.deepEqual(d('Mar 28, 2025, 5:29 PM'), ['2025-03-28', [17, 29]]);
  assert.deepEqual(d('28 March 2025 12:05 am'), ['2025-03-28', [0, 5]]);
  assert.deepEqual(d('3/28/25', 'mdy'), ['2025-03-28', null]);
  assert.deepEqual(d(new Date(Date.UTC(2025, 2, 28))), ['2025-03-28', null]);
  assert.equal(d('31/02/2025'), null);
});

test('exercise names land on the right lift, and never on the wrong equipment', () => {
  const key = (n) => matchImported(n).lib?.key ?? null;
  assert.equal(key('Bench Press (Barbell)'), 'barbell-bench-press');
  assert.equal(key('Bench Press (Dumbbell)'), 'flat-dumbbell-bench-press');
  assert.equal(key('Squat (Barbell)'), 'barbell-squat');
  assert.equal(key('Lat Pulldown (Cable)'), 'lat-pulldown');
  assert.equal(key('Lateral Raise (Dumbbell)'), 'dumbbell-lateral-raise');
  assert.equal(key('Pull Up (Assisted)'), 'assisted-pull-up');
  assert.equal(key('Deadlift (Barbell)'), 'conventional-deadlift');
  assert.equal(key('Bench Press (Smith Machine)'), 'smith-machine-bench-press');
  assert.equal(key('Seated Leg Curl (Machine)'), 'seated-leg-curl');
  assert.equal(key('Preacher Curl (Barbell)'), 'preacher-curl');
  assert.equal(key('Incline Bench Press (Dumbbell)'), 'incline-dumbbell-press');
  assert.equal(key('Seated Cable Row - V Grip (Cable)'), 'seated-cable-row');
  assert.equal(key('Chest Fly (Machine)'), 'pec-deck');
  const band = matchImported('Lateral Raise (Band)');
  assert.equal(band.lib, null);
  assert.ok(band.like.primary.includes('side_delts'), 'but its muscles still count');
});

test('how a lift is logged comes from its sets', () => {
  const s = (o) => ({ reps: null, load: null, durationS: null, distanceM: null, ...o });
  assert.equal(kindFromSets([s({ reps: 8, load: 60 })]), 'weighted');
  assert.equal(kindFromSets([s({ reps: 8 })]), 'bodyweight');
  assert.equal(kindFromSets([s({ durationS: 60 })], '', 'time'), 'time');
  assert.equal(kindFromSets([s({ distanceM: 400, durationS: 60 })]), 'distance');
});

test('starter plans are complete and train every big muscle', () => {
  for (const st of STARTERS) {
    const d = starterDraft(st.id);
    assert.deepEqual(draftProblems(d), [], st.name);
    for (const e of d.days.flatMap((x) => x.exercises)) { assert.ok(e.target && e.target.kind !== 'text', `${st.id} ${e.name}`); }
    assert.equal(d.days.length, Number(st.name[0]));
  }
  assert.equal(starterDraft('nope'), null);
});
