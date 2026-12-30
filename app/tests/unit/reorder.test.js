import test from 'node:test';
import assert from 'node:assert/strict';
import { reorder, targetFromSets, groupSupersets } from '../../src/domain/workout.js';

const list = [['a'], ['b', 'A'], ['c', 'A'], ['d']].map(([id, group]) => ({ id, group: group ?? null }));
const ids = (l) => l.map((x) => x.id).join('');

test('moving exercises keeps supersets together', () => {
  assert.equal(ids(reorder(list, 'a', 'down')), 'bcad');
  assert.equal(ids(reorder(list, 'c', 'up')), 'bcad');
  assert.equal(ids(reorder(list, 'b', 'last')), 'adbc');
  assert.equal(ids(reorder(list, 'a', 'up')), 'abcd');
  assert.equal(ids(reorder(list, 'd', 'last')), 'abcd');
  assert.equal(groupSupersets([{ id: 'x', group: 'A' }])[0].group, null);
});

test('an extra exercise joins the plan with what was done', () => {
  assert.deepEqual(targetFromSets('weighted', [{ reps: 10 }, { reps: 8 }]), { kind: 'reps', min: 8, max: 10, perSide: false });
  assert.deepEqual(targetFromSets('time', [{ durationS: 45 }]), { kind: 'time', min: 45, max: 45 });
  assert.equal(targetFromSets('weighted', []).min, 8);
});
