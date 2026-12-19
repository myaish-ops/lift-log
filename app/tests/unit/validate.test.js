import test from 'node:test';
import assert from 'node:assert/strict';
import { checkField, missingMessage } from '../../src/domain/validate.js';

test('empty boxes are fine and save nothing', () => {
  assert.deepEqual(checkField('loadKg', ''), { ok: true, value: null });
  assert.deepEqual(checkField('reps', '   '), { ok: true, value: null });
});

test('ordinary numbers pass, with comma decimals', () => {
  assert.deepEqual(checkField('loadKg', '22,5'), { ok: true, value: 22.5 });
  assert.deepEqual(checkField('reps', '8'), { ok: true, value: 8 });
  assert.deepEqual(checkField('loadKg', '0'), { ok: true, value: 0 });
});

test('minutes become seconds', () => {
  assert.deepEqual(checkField('durationS', '1,5'), { ok: true, value: 90 });
});

test('words and negatives are errors that do not save', () => {
  assert.deepEqual(checkField('loadKg', 'abc'), { ok: false, error: 'Weight must be a number' });
  assert.deepEqual(checkField('loadKg', '-5'), { ok: false, error: "Weight can't be negative" });
  assert.deepEqual(checkField('reps', '8.5'), { ok: false, error: 'Reps must be a whole number' });
  assert.deepEqual(checkField('reps', '0'), { ok: false, error: 'Reps must be at least 1' });
  assert.deepEqual(checkField('durationS', '0'), { ok: false, error: 'Minutes must be more than 0' });
  assert.deepEqual(checkField('distanceM', '1.2.3'), { ok: false, error: 'Metres must be a number' });
});

test('unusually big numbers save but ask for a double-check', () => {
  const r = checkField('loadKg', '600');
  assert.equal(r.ok, true);
  assert.equal(r.value, 600);
  assert.match(r.warning, /double-check/);
  assert.equal(checkField('loadKg', '500').warning, undefined);
});

test('missing-value messages name the right thing', () => {
  assert.equal(missingMessage('reps'), 'Enter reps first');
  assert.equal(missingMessage('durationS'), 'Enter minutes first');
  assert.equal(missingMessage('distanceM'), 'Enter metres first');
});
