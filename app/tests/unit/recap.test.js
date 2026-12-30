import test from 'node:test';
import assert from 'node:assert/strict';
import { monthRecap, recapRoles } from '../../src/domain/recap.js';
import { liftsFrom } from '../../src/data/progress.js';
import { prevMonth, monthName } from '../../src/domain/dates.js';

const target = { kind: 'reps', min: 8, max: 10, perSide: false };
const ex = (key, name, loadKg, reps, kind = 'weighted') => ({ exerciseId: key, rawKey: key, name, kind, target, sets: [1, 2, 3].map((id) => ({ id, kind: 'working', completed: true, loadKg, reps })) });
const day = (date, exercises, lightDay = false) => ({ id: date, date, status: 'completed', startedAt: `${date}T10:00:00Z`, lightDay, minutes: 60, dayName: 'A', exercises });
const muscles = (k) => ({ 'k:bench': [{ muscle: 'chest', role: 'primary' }, { muscle: 'triceps', role: 'secondary' }], 'k:pushup': [{ muscle: 'chest', role: 'primary' }] }[k] ?? []);
const run = (t, m) => monthRecap(t, liftsFrom(t), m, muscles);

test('totals, records and the most improved lift for the month', () => {
  const t = [
    day('2026-11-20', [ex('k:bench', 'Bench', 60, 8)]),
    day('2026-12-01', [ex('k:bench', 'Bench', 60, 8), ex('k:pushup', 'Push-up', 0, 10, 'bodyweight')]),
    day('2026-12-31', [ex('k:bench', 'Bench', 66, 8), ex('k:pushup', 'Push-up', 0, 20, 'bodyweight')]),
    day('2027-01-01', [ex('k:bench', 'Bench', 100, 8)]),
  ];
  const r = run(t, '2026-12');
  assert.equal(r.workouts, 2);
  assert.equal(r.sets, 12);
  assert.equal(r.kg, 60 * 24 + 66 * 24, 'push-ups add no weight');
  assert.equal(r.minutes, 120);
  assert.equal(r.before.workouts, 1);
  assert.equal(r.improved.name, 'Bench', 'a weighted lift comes before push-ups');
  assert.equal(Math.round(r.improved.share * 100), 10);
  assert.ok(r.records > 0);
  assert.deepEqual(r.muscles, [{ muscle: 'chest', sets: 12 }, { muscle: 'triceps', sets: 3 }]);
  assert.equal(run(t, '2026-11').improved, null, 'one workout has nothing to compare with');
  assert.equal(run(t, '2026-11').records, 0);
  assert.equal(run(t, '2026-10').workouts, 0);
});

test('light days count as workouts but never as the improvement', () => {
  const r = run([day('2026-12-01', [ex('k:bench', 'Bench', 60, 8)]), day('2026-12-08', [ex('k:bench', 'Bench', 80, 8)], true)].map((s) => s), '2026-12');
  assert.equal(r.workouts, 2);
  assert.equal(r.improved, null);
});

test('month helpers and figure roles', () => {
  assert.equal(prevMonth('2027-01'), '2026-12');
  assert.equal(monthName('2026-12'), 'December');
  assert.deepEqual(recapRoles(['a', 'b', 'c', 'd'].map((muscle) => ({ muscle, sets: 1 }))), { a: 'primary', b: 'primary', c: 'primary', d: 'secondary' });
});
