import test from 'node:test';
import assert from 'node:assert/strict';
import { planPush, planPull, fingerprint, stableJson, stateKey, toCloud, chunks, hashText } from '../../src/data/syncCore.js';

const row = (id, extra = {}) => ({ id, name: `Row ${id}`, ...extra });

test('fingerprints ignore key order but not values', () => {
  assert.equal(fingerprint({ a: 1, b: [1, { c: 2, d: 3 }] }), fingerprint({ b: [1, { d: 3, c: 2 }], a: 1 }));
  assert.notEqual(fingerprint({ a: 1 }), fingerprint({ a: 2 }));
  assert.equal(stableJson({ a: undefined, b: null }), '{"b":null}');
  assert.equal(typeof hashText('x'), 'string');
});

test('first sync sends everything', () => {
  const local = [{ kind: 'sets', id: '1', row: row('1') }, { kind: 'sets', id: '2', row: row('2') }];
  const { upserts, deletes } = planPush(local, new Map());
  assert.equal(upserts.length, 2);
  assert.equal(deletes.length, 0);
});

test('only changed records are sent, and removed ones are sent as deleted', () => {
  const a = row('1');
  const b = row('2');
  const known = new Map([[stateKey('sets', '1'), fingerprint(a)], [stateKey('sets', '2'), fingerprint(b)], [stateKey('sets', '3'), 'old']]);
  const local = [{ kind: 'sets', id: '1', row: a }, { kind: 'sets', id: '2', row: { ...b, reps: 9 } }];
  const { upserts, deletes } = planPush(local, known);
  assert.deepEqual(upserts.map((u) => u.id), ['2']);
  assert.deepEqual(deletes, [{ kind: 'sets', id: '3' }]);
});

test('ids with colons survive', () => {
  const known = new Map([[stateKey('exercises', 'own:1'), 'x']]);
  assert.deepEqual(planPush([], known).deletes, [{ kind: 'exercises', id: 'own:1' }]);
});

test('records from another device are applied', () => {
  const remote = [{ kind: 'sessions', id: 's1', data: row('s1'), deleted: false }];
  const { puts, removes, kept } = planPull(remote, () => undefined, new Map());
  assert.equal(puts.length, 1);
  assert.equal(removes.length + kept, 0);
});

test('a record deleted elsewhere is removed here, if unchanged here', () => {
  const mine = row('s1');
  const known = new Map([[stateKey('sessions', 's1'), fingerprint(mine)]]);
  const { removes } = planPull([{ kind: 'sessions', id: 's1', deleted: true }], () => mine, known);
  assert.deepEqual(removes, [{ kind: 'sessions', id: 's1' }]);
});

test('a record changed on this phone since the last sync is kept, not overwritten', () => {
  const synced = row('s1');
  const edited = { ...synced, notes: 'mine' };
  const known = new Map([[stateKey('sessions', 's1'), fingerprint(synced)]]);
  const remote = [{ kind: 'sessions', id: 's1', data: { ...synced, notes: 'theirs' }, deleted: false }];
  const { puts, kept } = planPull(remote, () => edited, known);
  assert.equal(puts.length, 0);
  assert.equal(kept, 1);
});

test('our own pushed records coming back change nothing', () => {
  const mine = row('s1');
  const known = new Map([[stateKey('sessions', 's1'), fingerprint(mine)]]);
  const { puts, removes } = planPull([{ kind: 'sessions', id: 's1', data: { ...mine }, deleted: false }], () => mine, known);
  assert.equal(puts.length + removes.length, 0);
});

test('a deleted record never seen here is ignored', () => {
  const { removes } = planPull([{ kind: 'sets', id: 'x', deleted: true }], () => undefined, new Map());
  assert.equal(removes.length, 0);
});

test('cloud rows and chunks', () => {
  assert.deepEqual(toCloud('u', [{ kind: 'sets', id: 1, row: { a: 1 } }]), [{ user_id: 'u', kind: 'sets', id: '1', data: { a: 1 }, deleted: false }]);
  assert.deepEqual(toCloud('u', [{ kind: 'sets', id: '1' }], true)[0].data, null);
  assert.deepEqual(chunks([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
});
