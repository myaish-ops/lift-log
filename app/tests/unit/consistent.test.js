import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { whatToBeat } from '../../src/domain/progression.js';
import { stepHint } from '../../src/domain/pyramid.js';

const T = { kind: 'reps', min: 6, max: 12, perSide: false };
const day = (sets) => ({ date: '2026-12-24', kind: 'weighted', target: T, lightDay: false, sets: sets.map(([loadKg, reps], i) => ({ id: i, kind: 'working', completed: true, loadKg, reps })) });
const steps = [[10, 12], [8, 10], [6, 8], [6, 6]].map(([min, max]) => ({ min, max }));
const press = day([[60, 10], [60, 8], [65, 6], [65, 4]]);

test('a pyramid gets the same advice on Today as on each set in the workout', () => {
  const h = whatToBeat(press, T, { kind: 'weighted', steps, sets: 4 });
  assert.equal(h.text, 'Same weights, one more rep on each set');
  h.sets.forEach((s, i) => { const a = stepHint(steps[i], press.sets[i]); assert.deepEqual(s, { loadKg: a.loadKg, reps: a.reps }); });
  const top = whatToBeat(day([[60, 10], [60, 8], [65, 6], [65, 6]]), T, { steps, sets: 4 });
  assert.equal(top.text, 'More weight on set 4, one more rep on the rest');
  assert.equal(whatToBeat(day([[60, 12], [60, 10], [65, 8], [65, 6]]), T, { steps }).text, 'More weight on each set');
});

test('an extra set last time is not something to beat', () => {
  const last = day([[15, 15], [15, 15], [20, 12]]);
  const t = { kind: 'reps', min: 12, max: 15, perSide: false };
  assert.equal(whatToBeat(last, t, { sets: 2 }).text, 'Try 17.5 kg for 12+');
  assert.equal(whatToBeat(last, t, { sets: 3 }).text, 'Same weights, one more rep on set 3');
});

test('wording follows the weights: one weight, or several', () => {
  assert.equal(whatToBeat(day([[60, 10], [60, 8]]), T).text, 'Same weight, one more rep on each set');
  assert.equal(whatToBeat(day([[60, 12], [60, 8], [60, 7]]), T).text, 'Same weight, one more rep on sets 2 and 3');
});

test('more weight only once every planned set reached the top', () => {
  const t = { kind: 'reps', min: 8, max: 10, perSide: false };
  assert.equal(whatToBeat(day([[22, 10]]), t, { sets: 3 }).text, 'Same weight for all 3 sets');
  assert.equal(whatToBeat(day([[22, 10], [22, 10], [22, 10]]), t, { sets: 3 }).text, 'Try 24.5 kg for 8+');
});

// On an iPhone, vh is the screen without Safari's bars: a sheet of 88vh ran off the top, close button and all.
test('no plain vh heights in the styles', () => {
  const css = readFileSync(new URL('../../src/styles/base.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.deepEqual(css.match(/[\d.]+vh\b/g) ?? [], []);
});
