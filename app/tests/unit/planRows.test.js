import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSetsReps } from '../../src/domain/parse.js';
import { readPlanRows } from '../../src/domain/planRows.js';

test('sets and reps written together', () => {
  const r = (s) => parseSetsReps(s);
  assert.deepEqual(r('3x8-10'), { sets: 3, target: { kind: 'reps', min: 8, max: 10, perSide: false } });
  assert.deepEqual(r('3 × 10'), { sets: 3, target: { kind: 'reps', min: 10, max: 10, perSide: false } });
  assert.deepEqual(r('4*6'), { sets: 4, target: { kind: 'reps', min: 6, max: 6, perSide: false } });
  assert.deepEqual(r('3 sets of 12'), { sets: 3, target: { kind: 'reps', min: 12, max: 12, perSide: false } });
  assert.deepEqual(r('3X8–12'), { sets: 3, target: { kind: 'reps', min: 8, max: 12, perSide: false } });
  assert.deepEqual(r('3 x AMRAP'), { sets: 3, target: { kind: 'amrap' } });
  assert.deepEqual(r('2x10 each leg'), { sets: 2, target: { kind: 'reps', min: 10, max: 10, perSide: true } });
  assert.deepEqual(r('2x30-40 m'), { sets: 2, target: { kind: 'distance', min: 30, max: 40 } });
  assert.deepEqual(r('3x45 s'), { sets: 3, target: { kind: 'time', min: 45, max: 45 } });
  assert.deepEqual(r('8-10'), { sets: null, target: { kind: 'reps', min: 8, max: 10, perSide: false } });
  assert.deepEqual(r(10), { sets: null, target: { kind: 'reps', min: 10, max: 10, perSide: false } });
  assert.equal(r(''), null);
  assert.equal(r('30x10').sets, null); // over 20 sets is not read as a set count
});

test('the template layout: header, day rows, exercise rows', () => {
  const rows = [
    ['My plan'],
    ['Write a day name, then its exercises underneath.'],
    ['Exercise', 'Sets × reps', 'Notes'],
    ['Upper body', null, null],
    ['Incline dumbbell press', '3x8-10', 'Low incline'],
    ['Pull-ups', '3 x AMRAP', null],
    [null, null, null],
    ['Legs', null, null],
    ['Squat', '5x5', 'Rest 3 min'],
    ['Walking lunges', '2x10 each leg', ''],
    ['Day 3', null, null], // empty placeholder day is dropped
  ];
  const { days, issues } = readPlanRows(rows);
  assert.deepEqual(issues, []);
  assert.deepEqual(days.map((d) => d.name), ['Upper body', 'Legs']);
  assert.deepEqual(days[0].exercises.map((e) => [e.row, e.name, e.sets]), [[5, 'Incline dumbbell press', 3], [6, 'Pull-ups', 3]]);
  assert.equal(days[1].exercises[0].notes, 'Rest 3 min');
  assert.equal(days[1].exercises[1].target.perSide, true);
});

test('unclear rows become questions, broken rows become errors', () => {
  const { days, issues } = readPlanRows([
    ['Exercise', 'Sets × reps', 'Notes'],
    ['Bench press', '3x10', null], // no day above it
    ['Face pulls', '15', null], // no set count
    ['Plank', null, 'hold it'], // no sets or reps at all
    ['Curls', '3x good reps', null], // target not readable
    [null, '3x10', null], // no name
  ]);
  assert.equal(days.length, 1);
  assert.equal(days[0].name, 'Day 1');
  assert.deepEqual(issues.map((i) => [i.row, i.level]), [
    [2, 'question'], [3, 'question'], [4, 'question'], [5, 'question'], [6, 'error'],
  ]);
  assert.match(issues[1].message, /How many sets of Face pulls/);
});

test('an empty sheet says what to do', () => {
  const { days, issues } = readPlanRows([['Exercise', 'Sets × reps', 'Notes'], ['Day 1'], ['Day 2']]);
  assert.equal(days.length, 0);
  assert.equal(issues[0].level, 'error');
});

test('the shipped Excel template: blank sheet asks for exercises, example sheet reads cleanly', async () => {
  const { readFile } = await import('node:fs/promises');
  const sheets = JSON.parse(await readFile(new URL('../fixtures/template-sheets.json', import.meta.url), 'utf8'));
  const blank = readPlanRows(sheets['My plan']);
  assert.equal(blank.days.length, 0);
  const example = readPlanRows(sheets.Example);
  assert.deepEqual(example.issues, []);
  assert.deepEqual(example.days.map((d) => [d.name, d.exercises.length]), [['Upper body', 5], ['Lower body', 4]]);
});

test('minutes are read as a time target in seconds', () => {
  assert.deepEqual(parseSetsReps('1x15-20 min'), { sets: 1, target: { kind: 'time', min: 900, max: 1200 } });
  assert.deepEqual(parseSetsReps('2 x 1 minute'), { sets: 2, target: { kind: 'time', min: 60, max: 60 } });
});

test('a real plan: the 2027 programme reads with no questions', async () => {
  const { readFile } = await import('node:fs/promises');
  const rows = JSON.parse(await readFile(new URL('../fixtures/plan-2027.json', import.meta.url), 'utf8'));
  const { days, issues } = readPlanRows(rows);
  assert.deepEqual(issues, []);
  assert.deepEqual(days.map((d) => d.exercises.length), [9, 8, 9, 10, 9]);
  const all = days.flatMap((d) => d.exercises);
  assert.equal(all.length, 45);
  assert.ok(all.every((e) => e.sets >= 1 && e.target && e.target.kind !== 'text'));
  const walk = all.find((e) => e.name === 'Incline treadmill walk');
  assert.deepEqual(walk.target, { kind: 'time', min: 900, max: 1200 });
  const squat = days[1].exercises[0];
  assert.equal(squat.name, 'Barbell squat');
  assert.match(squat.notes, /^Pyramid 10→8→8→6/);
});
