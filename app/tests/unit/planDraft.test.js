import test from 'node:test';
import assert from 'node:assert/strict';
import { draftFromText, rowsFromText, readCell, cellText, draftProblems, linkExercise } from '../../src/data/planDraft.js';

const typed = `Monday - Upper
Incline DB press 3x8-10 rest 2 min
Pull ups 3 x AMRAP
- Lateral raises 4x12-15, slow
Squat 10,8,8,6 add weight each set
Bench press
Plank 3x45 s

Day 2:
1. Leg press 4 sets of 10
Walking lunges 3x10 each leg
Treadmill 1x20 min`;

test('typed text becomes days and exercises', () => {
  const { draft, issues } = draftFromText(typed);
  assert.deepEqual(draft.days.map((d) => d.name), ['Monday - Upper', 'Day 2']);
  const names = draft.days[0].exercises.map((e) => e.name);
  assert.deepEqual(names, ['Incline DB press', 'Pull ups', 'Lateral raises', 'Squat', 'Bench press', 'Plank']);
  const [incline, pulls, laterals, squat, bench, plank] = draft.days[0].exercises;
  assert.equal(incline.libKey, 'incline-dumbbell-press');
  assert.equal(incline.notes, 'rest 2 min');
  assert.deepEqual(pulls.target, { kind: 'amrap' });
  assert.equal(pulls.kind, 'bodyweight');
  assert.equal(laterals.notes, 'slow');
  assert.deepEqual(laterals.target, { kind: 'reps', min: 12, max: 15, perSide: false });
  assert.equal(squat.steps.length, 4);
  assert.equal(bench.sets, null);
  assert.equal(plank.kind, 'time');
  // The one thing to ask about: Bench press has no sets.
  assert.deepEqual(issues.map((i) => i.message), ['Bench press: add sets and reps, like 3x10.']);
});

test('per-side and time targets in text', () => {
  const { draft } = draftFromText(typed);
  const [press, lunges, treadmill] = draft.days[1].exercises;
  assert.equal(press.sets, 4);
  assert.equal(lunges.target.perSide, true);
  assert.deepEqual(treadmill.target, { kind: 'time', min: 1200, max: 1200 });
  assert.equal(treadmill.kind, 'time');
});

test('a line it cannot place is asked about, never silently dropped', () => {
  const { issues } = draftFromText('Push\nBench press 3x8\nSomething weird heavy');
  assert.ok(issues.some((i) => /Something weird heavy/.test(i.message)));
});

test('exercises before any heading go into a first day with a question', () => {
  const { draft, issues } = draftFromText('Bench press 3x8\nRow 3x10');
  assert.equal(draft.days.length, 1);
  assert.equal(issues.length, 1);
});

test('rows keep their notes and drop list bullets and numbers', () => {
  const rows = rowsFromText('• Row 3x8 · squeeze\n2) Curl 3x12');
  assert.deepEqual(rows.slice(1).map((r) => r.slice(0, 3)), [['Row', '3x8', 'squeeze'], ['Curl', '3x12', null]]);
});

test('the editor box reads and writes the same text', () => {
  for (const t of ['3x8-10', '4x30 s', '1x15-20 min', '3x10 each side', '3xAMRAP']) {
    const r = readCell(t);
    assert.ok(r.ok, t);
    assert.ok(readCell(cellText(r)).ok, `${t} → ${cellText(r)}`);
  }
  const p = readCell('10, 8, 8, 6');
  assert.equal(p.sets, 4);
  assert.equal(cellText(p), '10, 8, 8, 6');
  assert.equal(readCell('').ok, false);
  assert.match(readCell('8-10').error, /How many sets/);
  assert.match(readCell('heavy').error, /3x8-10/);
});

test('a time target wins over the library kind', () => {
  assert.equal(linkExercise('Farmer carries', { kind: 'time', min: 60, max: 60 }).kind, 'time');
  assert.equal(linkExercise('Farmer carries', null).kind, 'distance');
});

test('problems that stop saving', () => {
  assert.deepEqual(draftProblems({ name: '', days: [] }), ['Give the plan a name.', 'Add at least one day.']);
  const d = { name: 'Mine', days: [{ name: 'A', exercises: [{ name: 'Row', sets: null, target: null }] }] };
  assert.deepEqual(draftProblems(d), ['Row needs sets and reps.']);
});

import { pickPlanSheet, rowsFromCsv, draftFromRows } from '../../src/data/planDraft.js';

test('the plan sheet is found in a workbook', () => {
  const ex = { sheet: 'Example', data: [['Exercise']] };
  const mine = { sheet: 'My plan', data: [['x']] };
  const other = { sheet: 'Week 1', data: [['Title'], ['Exercise', 'Sets']] };
  assert.equal(pickPlanSheet([ex, mine]).sheet, 'My plan');
  assert.equal(pickPlanSheet([ex, { sheet: 'Notes', data: [] }, other]).sheet, 'Week 1');
  assert.equal(pickPlanSheet([]), null);
});

test('CSV with quotes, commas and semicolons', () => {
  const rows = rowsFromCsv('Exercise,Sets × reps,Notes\r\nPush\r\n"Bench, flat",3x8,"say ""slow"""\n');
  assert.deepEqual(rows, [['Exercise', 'Sets × reps', 'Notes'], ['Push'], ['Bench, flat', '3x8', 'say "slow"']]);
  assert.deepEqual(rowsFromCsv('Exercise;Sets;Notes\nLegs\nSquat;3x5;')[2], ['Squat', '3x5', null]);
  const { draft, issues } = draftFromRows(rows);
  assert.equal(issues.length, 0);
  assert.equal(draft.days[0].exercises[0].name, 'Bench, flat');
});

import { rowsFromAi } from '../../src/data/planDraft.js';

test("the AI reader's answer goes through the same checks as a spreadsheet", () => {
  const ai = {
    plan_name: 'Upper/lower',
    days: [
      { name: 'Upper', exercises: [
        { name: 'Bench press', sets_reps: '4x6-8', notes: 'Rest 2 min', superset: '' },
        { name: 'Cable curl', sets_reps: '3x12', notes: '', superset: 'a' },
        { name: 'Rope pushdown', sets_reps: '3x12', notes: '', superset: 'A' },
        { name: 'Face pull', sets_reps: '', notes: '', superset: '' },
      ] },
      { name: '', exercises: [{ name: 'Squat', sets_reps: '12,10,8,6-8', notes: '' }] },
    ],
    questions: ['Is "RDL" a Romanian deadlift?'],
  };
  const { draft, issues } = draftFromRows(rowsFromAi(ai));
  assert.deepEqual(draft.days.map((d) => d.name), ['Upper', 'Day']);
  const [bench, curl, push, face] = draft.days[0].exercises;
  assert.equal(bench.notes, 'Rest 2 min');
  assert.deepEqual([curl.group, push.group, bench.group], ['A', 'A', null]);
  assert.equal(curl.name, 'Cable curl');
  assert.equal(face.sets, null);
  assert.deepEqual(issues.map((i) => i.message), ['Face pull: add sets and reps, like 3x10.']);
  assert.equal(draft.days[1].exercises[0].steps.length, 4);
  assert.equal(rowsFromAi(null).length, 1);
});

import { draftWarnings } from '../../src/data/planDraft.js';

test('supersets in typed plans: block, plus sign, one line, and A1/A2', () => {
  const t = `Arms day
Superset:
Cable curl 3x12
Rope pushdown 3x12

Lateral raise 3x15
Hammer curl 3x10 + Overhead extension 3x12
Superset B: Face pull 3x15 / Reverse fly 3x15
A1. Dips 3x8
A2. Chin-ups 3x6
Plank 3x45 s
Leg day
A1. Squat 5x5
A2. Leg curl 3x10
Superset: Calf raise 3x15, Crunch 3x20`;
  const { draft, issues } = draftFromText(t);
  assert.deepEqual(issues, []);
  const g = (d) => draft.days[d].exercises.map((e) => `${e.group ?? '-'} ${e.name}`);
  assert.deepEqual(g(0), ['A Cable curl', 'A Rope pushdown', '- Lateral raise', 'B Hammer curl', 'B Overhead extension',
    'C Face pull', 'C Reverse fly', 'D Dips', 'D Chin-ups', '- Plank']);
  assert.deepEqual(g(1), ['A Squat', 'A Leg curl', 'B Calf raise', 'B Crunch']);
  assert.deepEqual(draftWarnings(draft), []);
});

test('a superset block ends at a blank line, and "Superset" is never a day', () => {
  const { draft } = draftFromText('Push\nSuperset:\nBench press 3x8\nFly 3x12\n\nDips 3x10');
  assert.deepEqual(draft.days.map((d) => d.name), ['Push']);
  assert.deepEqual(draft.days[0].exercises.map((e) => e.group), ['A', 'A', null]);
});

test('superset checks: a lone letter and a split pair', () => {
  const ex = (name, group) => ({ name, group, sets: 3, target: { kind: 'reps', min: 8, max: 8 } });
  const d = { name: 'P', days: [{ name: 'Day', exercises: [ex('A1', 'A'), ex('X', null), ex('A2', 'A'), ex('B1', 'B')] }] };
  const w = draftWarnings(d);
  assert.equal(w.length, 2);
  assert.match(w[0], /superset A exercises aren't next to each other/);
  assert.match(w[1], /superset B has only one exercise/);
});
