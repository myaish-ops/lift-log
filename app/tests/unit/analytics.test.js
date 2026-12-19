import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  muscleSetsByWeek, totalsByPeriod, compareWithRecent, consistency, averageSessionsPerWeek, weeksBetween,
} from '../../src/domain/analytics.js';

const ws = (loadKg, reps, extra = {}) => ({ kind: 'working', loadKg, reps, completed: true, ...extra });
const session = (date, exercises, status = 'completed') => ({ date, status, exercises });
const exp = (exerciseId, sets, kind = 'weighted') => ({ exerciseId, kind, sets });

const muscles = {
  'incline-db-press': [
    { muscle: 'chest', role: 'primary' },
    { muscle: 'front-delts', role: 'secondary' },
    { muscle: 'triceps', role: 'secondary' },
  ],
  'rope-pushdown': [{ muscle: 'triceps', role: 'primary' }],
};

test('plan example: muscle sets with secondary muscles at half', () => {
  const weeks = muscleSetsByWeek([
    session('2026-12-14', [
      exp('incline-db-press', [ws(24, 10), ws(24, 9), ws(24, 8)]),
      exp('rope-pushdown', [ws(30, 12), ws(30, 11)]),
    ]),
  ], muscles);
  const w = weeks.get('2026-12-14');
  assert.equal(w.get('chest'), 3);
  assert.equal(w.get('front-delts'), 1.5);
  assert.equal(w.get('triceps'), 3.5);
});

test('unticked sets, warm-ups and unfinished sessions do not count', () => {
  const weeks = muscleSetsByWeek([
    session('2026-12-14', [exp('rope-pushdown', [
      ws(30, 12), ws(30, 11, { completed: false }), { kind: 'warmup', loadKg: 15, reps: 15, completed: true },
    ])]),
    session('2026-12-15', [exp('rope-pushdown', [ws(30, 12)])], 'in_progress'),
  ], muscles);
  assert.equal(weeks.get('2026-12-14').get('triceps'), 1);
});

test('weekly and monthly totals respect the week start', () => {
  const sessions = [
    session('2026-12-13', [exp('rope-pushdown', [ws(30, 10)])]), // Sunday
    session('2026-12-14', [exp('rope-pushdown', [ws(30, 10), ws(30, 10)])]), // Monday
    session('2026-12-14', [exp('incline-db-press', [ws(24, 10)])]), // second session, same day
  ];
  const monday = totalsByPeriod(sessions, { weekStart: 1 });
  assert.equal(monday.get('2026-12-07').workouts, 1);
  assert.equal(monday.get('2026-12-14').workouts, 2);
  assert.equal(monday.get('2026-12-14').trainingDays, 1);
  assert.equal(monday.get('2026-12-14').workingSets, 3);
  assert.equal(monday.get('2026-12-14').volumeByExercise.get('rope-pushdown'), 600);

  const sunday = totalsByPeriod(sessions, { weekStart: 0 });
  assert.equal(sunday.get('2026-12-13').workouts, 3);

  const months = totalsByPeriod(sessions, { period: 'month' });
  assert.equal(months.get('2026-12').workingSets, 4);
});

test('volume is never added across exercise kinds that have no load', () => {
  const t = totalsByPeriod([session('2026-12-14', [
    exp('pull-ups', [ws(0, 10)], 'bodyweight'),
    exp('farmer-carry', [{ kind: 'working', loadKg: 24, distanceM: 40, completed: true }], 'distance'),
  ])]);
  const w = t.get('2026-12-14');
  assert.equal(w.workingSets, 2);
  assert.equal(w.volumeByExercise.size, 0);
});

test('comparison with the recent average', () => {
  assert.deepEqual(compareWithRecent(20, [10, 20, 10, 20]), { average: 15, change: 20 / 15 - 1 });
  assert.deepEqual(compareWithRecent(5, [0, 0]), { average: 0, change: null });
  assert.deepEqual(compareWithRecent(5, []), { average: 0, change: null });
});

test('consistency counts weeks that met the plan', () => {
  const sessions = [
    session('2026-11-30', []), session('2026-12-01', []), session('2026-12-03', []), // 3 days
    session('2026-12-08', []), // 1 day
    // week of 2026-12-14: nothing
  ];
  const c = consistency(sessions, { plannedDaysPerWeek: 3, from: '2026-11-30', to: '2026-12-20' });
  assert.equal(c.weeks, 3);
  assert.equal(c.metWeeks, 1);
  assert.equal(c.share, 1 / 3);
  assert.deepEqual(c.perWeek.map((w) => w.days), [3, 1, 0]);
  assert.equal(averageSessionsPerWeek(sessions, { from: '2026-11-30', to: '2026-12-20' }), 4 / 3);
  assert.deepEqual(weeksBetween('2026-12-28', '2027-01-11'), ['2026-12-28', '2027-01-04', '2027-01-11']);
});
