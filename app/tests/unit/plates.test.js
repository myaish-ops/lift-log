import test from 'node:test';
import assert from 'node:assert/strict';
import { platesFor, usesPlates, defaultBar } from '../../src/domain/plates.js';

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

test('which lifts use plates', () => {
  assert.equal(usesPlates({ key: 'barbell-bench-press', equipment: 'barbell' }), true);
  assert.equal(usesPlates({ key: 'ez-bar-curl', equipment: 'ez-bar' }), true);
  assert.equal(usesPlates({ key: 't-bar-row', equipment: 'barbell' }), false);
  assert.equal(usesPlates({ key: 'dumbbell-curl', equipment: 'dumbbell' }), false);
  assert.equal(usesPlates(null), false);
  assert.equal(defaultBar({ equipment: 'ez-bar' }, 20), 10);
  assert.equal(defaultBar({ equipment: 'barbell' }, 15), 15);
});
