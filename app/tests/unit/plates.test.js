import test from 'node:test';
import assert from 'node:assert/strict';
import { warmupSets } from '../../src/domain/warmup.js';
import { toKg } from '../../src/domain/units.js';
import { platesFor, barTypeOf, parseBar, barShown, platesOwned, PLATES_LB, BARS } from '../../src/domain/plates.js';

test('plates per side', () => {
  assert.deepEqual(platesFor(100, 20), { perSide: [25, 15], shortBy: 0 });
  assert.deepEqual(platesFor(72.5, 20), { perSide: [25, 1.25], shortBy: 0 });
  assert.deepEqual(platesFor(60, 20), { perSide: [20], shortBy: 0 });
  assert.deepEqual(platesFor(20, 20), { perSide: [], shortBy: 0 }, 'just the bar');
  assert.deepEqual(platesFor(141.25, 20), { perSide: [25, 25, 10], shortBy: 1.25, below: 140, above: 142.5 }, 'what the plates cannot make up is reported');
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

test('only the plates the gym has, and the nearest weights without them', () => {
  const noSmall = [25, 20, 15, 10, 5, 2.5];
  assert.deepEqual(platesFor(72.5, 20, noSmall), { perSide: [25], shortBy: 2.5, below: 70, above: 75 });
  assert.deepEqual(platesFor(100, 20, [25, 20]), { perSide: [20, 20], shortBy: 0 }, 'not fooled by taking the biggest first');
  assert.deepEqual(platesFor(30, 20, [20]), { perSide: [], shortBy: 10, below: 20, above: 60 });
  assert.deepEqual(platesOwned([2.5, 25, 99], 'kg'), [25, 2.5]);
  assert.deepEqual(platesOwned(undefined, 'lb'), PLATES_LB);
  assert.deepEqual(platesOwned([], 'kg').length, 7, 'an empty list means not set');
});

test('pound plates and bars', () => {
  assert.deepEqual(platesFor(225, 45, PLATES_LB), { perSide: [45, 45], shortBy: 0 });
  assert.deepEqual(platesFor(185, 45, PLATES_LB), { perSide: [45, 25], shortBy: 0 });
  assert.equal(barShown(20, 'lb'), 45);
  assert.equal(barShown(toKg(45, 'lb'), 'kg'), 20);
  assert.equal(barShown(10, 'lb'), 22);
  assert.equal(parseBar('45', 'lb'), toKg(45, 'lb'));
  assert.equal(parseBar('150', 'lb'), null);
});

test('warm-ups climb to the working weight with plates that exist', () => {
  assert.deepEqual(warmupSets(80, { bar: 20 }), [{ load: 20, reps: 10 }, { load: 40, reps: 5 }, { load: 60, reps: 3 }]);
  assert.deepEqual(warmupSets(225, { unit: 'lb', bar: 45, plates: PLATES_LB }), [{ load: 45, reps: 10 }, { load: 115, reps: 5 }, { load: 170, reps: 3 }, { load: 205, reps: 1 }]);
  assert.deepEqual(warmupSets(25, { bar: 20 }), [], 'too light to need any');
  assert.deepEqual(warmupSets(30, { bar: null }), [{ load: 15, reps: 8 }, { load: 22.5, reps: 4 }]);
  assert.deepEqual(warmupSets(10, { bar: null }), []);
  for (const w of warmupSets(100, { bar: 20, plates: [20, 10] })) assert.equal(platesFor(w.load, 20, [20, 10]).shortBy, 0, `${w.load} can be loaded`);
  for (let work = 25; work < 300; work += 2.5) {
    const s = warmupSets(work, { bar: 20 });
    assert.ok(s.every((x, i) => x.load < work && (i === 0 || x.load > s[i - 1].load)), `climbs for ${work}`);
  }
});
