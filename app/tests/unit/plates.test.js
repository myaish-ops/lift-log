import test from 'node:test';
import assert from 'node:assert/strict';
import { platesFor, barTypeOf, parseBar, BARS } from '../../src/domain/plates.js';

test('plates per side', () => {
  assert.deepEqual(platesFor(100, 20), { perSide: [25, 15], shortBy: 0 });
  assert.deepEqual(platesFor(72.5, 20), { perSide: [25, 1.25], shortBy: 0 });
  assert.deepEqual(platesFor(60, 20), { perSide: [20], shortBy: 0 });
  assert.deepEqual(platesFor(20, 20), { perSide: [], shortBy: 0 }, 'just the bar');
  assert.deepEqual(platesFor(141.25, 20), { perSide: [25, 25, 10], shortBy: 1.25 }, 'what the plates cannot make up is reported');
  assert.deepEqual(platesFor(15, 20), { underBar: true });
  assert.equal(platesFor(0, 20), null);
  assert.deepEqual(platesFor(42.5, 15), { perSide: [10, 2.5, 1.25], shortBy: 0 });
});

test('which bar a lift uses', () => {
  assert.equal(barTypeOf({ key: 'barbell-bench-press', equipment: 'barbell' }), 'barbell');
  assert.equal(barTypeOf({ key: 'ez-bar-curl', equipment: 'ez-bar' }), 'ez');
  assert.equal(barTypeOf({ key: 'smith-machine-squat', equipment: 'smith' }), 'smith');
  assert.equal(barTypeOf({ key: 'trap-bar-deadlift', equipment: 'other' }), 'trap');
  assert.equal(barTypeOf({ key: 't-bar-row', equipment: 'barbell' }), null);
  assert.equal(barTypeOf({ key: 'dumbbell-curl', equipment: 'dumbbell' }), null);
  assert.equal(barTypeOf(null), null);
});

test('bar weights are read safely, and each has a standard among its choices', () => {
  assert.equal(parseBar('7,5'), 7.5);
  assert.equal(parseBar('0'), 0, 'counting plates only');
  for (const bad of ['', 'abc', '61', '100', '-5']) assert.equal(parseBar(bad), null, bad);
  for (const b of Object.values(BARS)) assert.ok(b.common.includes(b.standard), b.name);
  assert.deepEqual(platesFor(40, 0), { perSide: [20], shortBy: 0 }, 'a bar counted as 0 leaves just the plates');
});
