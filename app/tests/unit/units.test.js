import test from 'node:test';
import assert from 'node:assert/strict';
import { toShown, toKg, fmtWU, stepWeight, roundLoad } from '../../src/domain/units.js';
import { whatToBeat, sessionVerdict } from '../../src/domain/progression.js';
import { checkField } from '../../src/domain/validate.js';
import { stepHint, stepsFromNotes } from '../../src/domain/pyramid.js';
import { setsLine, trendOf } from '../../src/data/progress.js';
import { milestonesCrossed } from '../../src/domain/afterWorkout.js';

const lb = (n) => toKg(n, 'lb');

test('every pound weight a gym has reads back exactly as typed', () => {
  for (let n = 0; n <= 1200; n += 1.25) assert.equal(toShown(lb(n), 'lb'), n);
  assert.equal(toShown(62.5), 62.5);
  assert.equal(fmtWU(60, 'lb'), '132.3 lb');
});

test('steps land on round pounds', () => {
  const next = (n, d) => toShown(stepWeight(typeof n === 'number' ? lb(n) : n.kg, 'lb', d), 'lb');
  assert.equal(next(135, 1), 140);
  assert.equal(next(12.5, 1), 17.5);
  assert.equal(next({ kg: 60 }, 1), 135, '132.3 goes to 135, not 137.3');
  assert.equal(next(50, -1), 45);
  assert.equal(next(0, -1), 0);
  assert.equal(stepWeight(60, 'kg', 1), 62.5);
  assert.equal(toShown(roundLoad(lb(121.5), 'lb'), 'lb'), 120);
});

const target = { kind: 'reps', min: 8, max: 10, perSide: false };
const day = (date, load, reps) => ({ date, sessionId: date, kind: 'weighted', target, lightDay: false, sets: [1, 2].map((i) => ({ kind: 'working', completed: true, loadKg: load, reps, id: i })) });

test('hints, verdicts and lines speak pounds', () => {
  assert.equal(whatToBeat(day('a', lb(135), 10), target, { kind: 'weighted', unit: 'lb' }).text, 'Try 140 lb for 8+');
  assert.equal(whatToBeat(day('a', 60, 10), target, { kind: 'weighted' }).text, 'Try 62.5 kg for 8+');
  assert.equal(sessionVerdict(day('a', lb(135), 8), day('b', lb(140), 8), 'lb').reason, '+5 lb on top set');
  assert.equal(sessionVerdict(day('a', lb(135), 8), day('b', lb(135), 9), 'lb').reason, '+2 reps at 135 lb');
  assert.equal(setsLine(day('a', lb(135), 8), 'lb'), '135 lb × 8, 8');
  assert.deepEqual(stepHint({ min: 6, max: 8 }, { loadKg: lb(100), reps: 8 }, { unit: 'lb' }), { loadKg: lb(105), reps: 6, up: true });
  const tr = trendOf({ kind: 'weighted', exposures: [day('2026-01-01', lb(135), 8)] }, { metric: 'heaviest', unit: 'lb' });
  assert.deepEqual([tr.unit, tr.points[0].value], ['lb', 135]);
});

test('typed pounds are checked and stored as kg', () => {
  assert.equal(checkField('loadKg', '135', 'lb').value, lb(135));
  assert.equal(checkField('loadKg', '135').value, 135);
  assert.equal(checkField('loadKg', '600', 'lb').warning, undefined);
  assert.match(checkField('loadKg', '1200', 'lb').warning, /lb/);
  assert.equal(checkField('reps', '8', 'lb').value, 8);
});

test('pyramid loads in pounds, and milestones', () => {
  assert.deepEqual(stepsFromNotes('Pyramid 10→8→6 (e.g. 95→115→135 lb)').loads, [95, 115, 135].map(lb));
  assert.deepEqual(stepsFromNotes('Pyramid 10→8 (e.g. 60→65 kg)').loads, [60, 65]);
  assert.deepEqual(milestonesCrossed({ workouts: 1, sets: 1, kg: 11000 }, { workouts: 2, sets: 2, kg: 12000 }, 'lb'), ['25,000 lb lifted in total']);
});
