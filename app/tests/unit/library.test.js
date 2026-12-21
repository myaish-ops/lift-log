import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { LIBRARY, MUSCLES, matchExercise, searchExercises, normName, LIBRARY_VERSION } from '../../src/data/library.js';
import { readPlanRows } from '../../src/domain/planRows.js';
import { setPlan, stepsFromCell, stepHint, supersetFromName, formatSteps } from '../../src/domain/pyramid.js';

const plan2027 = JSON.parse(fs.readFileSync(new URL('../fixtures/plan-2027.json', import.meta.url)));

test('the library has about 150 lifts, unique keys, and known muscles only', () => {
  assert.ok(LIBRARY.length >= 140, `only ${LIBRARY.length}`);
  assert.equal(new Set(LIBRARY.map((e) => e.key)).size, LIBRARY.length);
  for (const e of LIBRARY) {
    for (const m of [...e.primary, ...e.secondary]) assert.ok(MUSCLES[m], `${e.name}: unknown muscle ${m}`);
    assert.ok(['weighted', 'bodyweight', 'assisted', 'distance', 'time'].includes(e.kind), e.name);
  }
});

test('no two exercises share a name or another name', () => {
  const seen = new Map();
  for (const e of LIBRARY) {
    for (const n of [e.name, ...e.aliases]) {
      const k = normName(n);
      assert.ok(!seen.has(k) || seen.get(k) === e.key, `"${n}" is used by ${seen.get(k)} and ${e.key}`);
      seen.set(k, e.key);
    }
  }
});

test('names match however they are written', () => {
  assert.equal(matchExercise('Pull-ups').key, 'pull-up');
  assert.equal(matchExercise('pull up').key, 'pull-up');
  assert.equal(matchExercise('RDL').name, 'Romanian deadlift');
  assert.equal(matchExercise('Hack squat (feet middle)').name, 'Hack squat');
  assert.equal(matchExercise('Farmers walk').name, 'Farmer carries');
  assert.equal(matchExercise('Bench presses').name, 'Barbell bench press');
  assert.equal(matchExercise('Underwater basket weaving'), null);
});

test('your own exercises win over the library', () => {
  const mine = [{ key: 'own-1', name: 'Pull-ups', custom: true, aliases: [] }];
  assert.equal(matchExercise('pull ups', mine).key, 'own-1');
});

test('every exercise in the 2027 programme is in the library', () => {
  const { days } = readPlanRows(plan2027);
  for (const d of days) for (const e of d.exercises) assert.ok(matchExercise(e.name), e.name);
});

test('search finds by any word, best matches first', () => {
  const r = searchExercises('lat pull');
  assert.equal(r[0].name, 'Lat pulldown');
  assert.ok(searchExercises('curl').length >= 8);
  assert.ok(searchExercises('incline press').some((e) => e.name === 'Incline dumbbell press'));
});

test('pyramids come from the notes, with suggested loads', () => {
  const p = setPlan('4x6-10', 'Pyramid 10→8→8→6, add weight each set (e.g. 65→70→72.5→75 kg) · Rest 3 min');
  assert.deepEqual(p.reps.map((r) => r.min), [10, 8, 8, 6]);
  assert.deepEqual(p.loads, [65, 70, 72.5, 75]);
  const q = setPlan('4x6-10', 'Pyramid 12→10→8→6-8 · Rest 3 min');
  assert.deepEqual(q.reps.at(-1), { min: 6, max: 8 });
  assert.equal(q.loads, null);
  assert.equal(formatSteps(q.reps), '12 → 10 → 8 → 6–8');
});

test('pyramids in the sets cell; a plain range is never a pyramid', () => {
  assert.equal(stepsFromCell('8-10'), null);
  assert.equal(stepsFromCell('3x8'), null);
  assert.equal(stepsFromCell('12-10-8-6').length, 4);
  assert.equal(stepsFromCell('10, 8, 8, 6').length, 4);
  assert.equal(stepsFromCell('10/8/6').length, 3);
  assert.equal(setPlan('3x8-10', 'Rest 2 min'), null);
  assert.equal(setPlan('3x8', 'Pyramid 10→8, 3 min rest').sets, 2);
});

test('the 2027 plan reads its three pyramids', () => {
  const { days, issues } = readPlanRows(plan2027);
  assert.equal(issues.length, 0);
  const pyramids = days.flatMap((d) => d.exercises).filter((e) => e.steps);
  assert.deepEqual(pyramids.map((e) => e.name), ['Barbell squat', 'Incline barbell press', 'Conventional deadlift']);
  assert.ok(pyramids.every((e) => e.sets === 4 && e.stepLoads.length === 4));
});

test('a pyramid set asks for one more rep, then more weight', () => {
  const step = { min: 8, max: 8 };
  assert.deepEqual(stepHint(step, { loadKg: 70, reps: 7 }), { loadKg: 70, reps: 8, up: false });
  assert.deepEqual(stepHint(step, { loadKg: 70, reps: 8 }), { loadKg: 72.5, reps: 8, up: true });
  assert.deepEqual(stepHint({ min: 6, max: 8 }, { loadKg: 30, reps: 8 }, { kind: 'assisted' }), { loadKg: 27.5, reps: 6, up: true });
  assert.equal(stepHint(step, null), null);
});

test('superset labels on names', () => {
  assert.deepEqual(supersetFromName('A1. Bench press'), { group: 'A', order: 1, name: 'Bench press' });
  assert.deepEqual(supersetFromName('b2) Row'), { group: 'B', order: 2, name: 'Row' });
  assert.equal(supersetFromName('A frame row'), null);
  assert.equal(supersetFromName('Bench press'), null);
  const { days } = readPlanRows([['Exercise'], ['Day 1'], ['A1. Curl', '3x10'], ['A2. Pushdown', '3x12']]);
  assert.deepEqual(days[0].exercises.map((e) => [e.name, e.group]), [['Curl', 'A'], ['Pushdown', 'A']]);
});

// Dec 2026: history follows the lift, and small spelling slips still match.
import { historyKey, compactName } from '../../src/data/library.js';

test('spelling, spacing and plurals still find the lift', () => {
  const cases = {
    'Benchpress': 'Barbell bench press', 'Bench pres': 'Barbell bench press', 'Benhc press': 'Barbell bench press',
    'Romanain deadlift': 'Romanian deadlift', 'Lat pulldwon': 'Lat pulldown', 'Incline dumbell press': 'Incline dumbbell press',
    'Push-ups': 'Push-up', 'Pushups': 'Push-up', 'Hip thurst': 'Hip thrust', 'Lateral rasie': 'Dumbbell lateral raise',
  };
  for (const [typed, lift] of Object.entries(cases)) assert.equal(matchExercise(typed)?.name, lift, typed);
});

test('short or far-off names are not forced onto a lift', () => {
  assert.equal(matchExercise('Row'), null);
  assert.equal(matchExercise('Chest fly'), null);
  assert.equal(matchExercise('My weird move'), null);
});

test('one history for a lift however it is written', () => {
  const k = historyKey({ name: 'Barbell bench press' });
  for (const n of ['Bench Press', 'bench-press.', 'Benchpress', 'BENCH PRESS', 'Bench pres']) assert.equal(historyKey({ name: n }), k, n);
  assert.equal(historyKey({ name: 'Hammies', libKey: 'lying-leg-curl' }), historyKey({ name: 'Hamstring curls' }));
});

test('your own exercises share history across spellings too', () => {
  assert.equal(historyKey({ name: 'Landmine twist-ish' }), historyKey({ name: 'landmine twistish' }));
  assert.equal(historyKey({ name: 'Sled pushes' }), historyKey({ name: 'Sled push' }));
  assert.equal(compactName('Push-ups'), compactName('push up'));
  assert.notEqual(historyKey({ name: 'Sled push' }), historyKey({ name: 'Sled pull' }));
});

test('names people type for decline press and single-arm pushdowns', () => {
  assert.equal(matchExercise('Decline Press')?.key, 'decline-barbell-press');
  assert.equal(matchExercise('Single Arm Tricep Pushdown')?.key, 'triceps-pushdown');
  assert.equal(matchExercise('one-arm triceps pushdown')?.key, 'triceps-pushdown');
  assert.equal(historyKey({ name: 'Decline Press' }), historyKey({ name: 'Decline bench press' }));
});

test('the library version changes only when the library does', () => {
  assert.match(LIBRARY_VERSION, /^[0-9a-z]+$/);
});
