import test from 'node:test';
import assert from 'node:assert/strict';
import { withLink, withoutLink, resolveKey, groupKeys, weekStreak, setsLine, trendOf, liftsFrom, minutesBetween, musclesFor } from '../../src/data/progress.js';

test('"Same as…" links chain, merge and undo cleanly', () => {
  let L = withLink({}, 'n:chestfly', 'k:cable-fly');
  assert.equal(resolveKey('n:chestfly', L), 'k:cable-fly');
  L = withLink(L, 'n:flye', 'n:chestfly'); // linking to a linked lift goes to its target
  assert.equal(L['n:flye'], 'k:cable-fly');
  L = withLink(L, 'k:cable-fly', 'k:dumbbell-fly'); // the whole group moves
  assert.deepEqual(new Set(groupKeys('n:flye', L)), new Set(['k:dumbbell-fly', 'k:cable-fly', 'n:chestfly', 'n:flye']));
  assert.equal(withLink(L, 'k:dumbbell-fly', 'n:flye'), L, 'linking a lift to its own group changes nothing');
  const sep = withoutLink(L, 'n:chestfly');
  assert.equal(resolveKey('n:chestfly', sep), 'n:chestfly');
  assert.equal(resolveKey('n:flye', sep), 'k:dumbbell-fly');
  assert.equal(resolveKey('a', { a: 'b', b: 'a' }).length, 1, 'a loop never hangs');
});

test('week streak counts back from this week, or last week while this one is empty', () => {
  const s = (date) => ({ date });
  const t = [s('2026-11-23'), s('2026-12-01'), s('2026-12-08'), s('2026-12-15'), s('2026-10-05'), s('2026-10-12')];
  assert.deepEqual(weekStreak(t, '2026-12-18'), { current: 4, best: 4 });
  assert.deepEqual(weekStreak(t, '2026-12-23'), { current: 4, best: 4 }, 'a new empty week does not break it yet');
  assert.deepEqual(weekStreak(t, '2026-12-30'), { current: 0, best: 4 });
  assert.deepEqual(weekStreak([], '2026-12-18'), { current: 0, best: 0 });
});

const w = (loadKg, reps) => ({ kind: 'working', completed: true, loadKg, reps });
test('sets read short', () => {
  assert.equal(setsLine({ kind: 'weighted', sets: [w(60, 8), w(60, 8), w(60, 7)] }), '60 kg × 8, 8, 7');
  assert.equal(setsLine({ kind: 'weighted', sets: [w(60, 10), w(65, 8)] }), '60 × 10, 65 × 8');
  assert.equal(setsLine({ kind: 'bodyweight', sets: [w(0, 10), w(0, 8)] }), '10, 8 reps');
  assert.equal(setsLine({ kind: 'time', sets: [{ kind: 'working', completed: true, durationS: 45 }, { kind: 'working', completed: true, durationS: 150 }] }), '45 s, 2.5 min');
  assert.equal(setsLine({ kind: 'weighted', sets: [{ ...w(60, 8), completed: false }] }), '');
});

const session = (date, ex) => ({ id: date, date, startedAt: `${date}T10:00:00Z`, lightDay: false, exercises: ex.map((e) => ({ ...e, rawKey: e.exerciseId })) });
test('lifts and their chart measure', () => {
  const training = [
    session('2026-12-01', [{ exerciseId: 'k:barbell-bench-press', name: 'Bench', kind: 'weighted', sets: [w(60, 8)] }, { exerciseId: 'k:plank', name: 'Plank', kind: 'time', sets: [{ kind: 'working', completed: true, durationS: 60 }] }]),
    session('2026-12-08', [{ exerciseId: 'k:barbell-bench-press', name: 'Bench press', kind: 'weighted', sets: [w(62.5, 8), w(80, 1)] }]),
  ];
  const lifts = liftsFrom(training);
  assert.equal(lifts[0].name, 'Bench press');
  assert.deepEqual(lifts[0].names, ['Bench', 'Bench press']);
  const tr = trendOf(lifts[0]);
  assert.equal(tr.metric, 'e1rm');
  assert.equal(tr.points.length, 2);
  assert.ok(tr.points[1].value > tr.points[0].value);
  assert.deepEqual(trendOf(lifts[0], { metric: 'heaviest' }).points.map((p) => p.value), [60, 80]);
  const plank = trendOf(lifts.find((l) => l.key === 'k:plank'));
  assert.equal(plank.unit, 's');
  assert.equal(plank.points[0].value, 60);
});

test('workout length and muscles', () => {
  assert.equal(minutesBetween('2026-12-01T10:00:00Z', '2026-12-01T11:05:00Z'), 65);
  assert.equal(minutesBetween('2026-12-01T10:00:00Z', '2026-12-02T10:00:00Z'), 180, 'a workout left open counts 3 hours at most');
  assert.equal(minutesBetween('2026-12-01T10:00:00Z', null), 0);
  assert.ok(musclesFor('k:barbell-bench-press').some((m) => m.muscle === 'chest' && m.role === 'primary'));
  assert.deepEqual(musclesFor('n:myweirdmove'), []);
  assert.ok(musclesFor('k:own-1', [{ key: 'own-1', primary: ['quads'], secondary: [] }]).length === 1);
});
