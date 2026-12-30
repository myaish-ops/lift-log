import test from 'node:test';
import assert from 'node:assert/strict';
import { headlineOf, milestonesCrossed, weekLine, feelHint } from '../../src/domain/afterWorkout.js';
import { stalledLift } from '../../src/domain/stalled.js';
import { parseWeight, entriesFrom } from '../../src/data/bodyWeight.js';
import { planPush, planPull, fingerprint, stateKey } from '../../src/data/syncCore.js';
import { buildBackup } from '../../src/data/backupCore.js';

const c = (progressed, held, dropped) => ({ progressed, held, dropped });
const s = { setsDone: 10 };

test('headlines fit the session', () => {
  assert.equal(headlineOf(c(0, 0, 0), [], { setsDone: 0 }), 'No sets logged this time.');
  assert.match(headlineOf(c(0, 0, 0), [], { ...s, firstEver: true }), /starting point/);
  assert.equal(headlineOf(c(1, 0, 0), [{ name: 'Bench' }], s), 'New record on Bench!');
  assert.equal(headlineOf(c(1, 0, 0), [{ name: 'Bench' }, { name: 'Bench' }], s), '2 new records on Bench!');
  assert.equal(headlineOf(c(2, 0, 0), [{ name: 'Bench' }, { name: 'Row' }], s), '2 new records, on 2 lifts!');
  assert.match(headlineOf(c(0, 0, 3), [], { ...s, lightDay: true }), /Light day/);
  assert.equal(headlineOf(c(3, 1, 1), [], s), '3 lifts beat last time.');
  assert.equal(headlineOf(c(1, 1, 0), [], s), '1 lift beat last time.');
  assert.match(headlineOf(c(0, 4, 0), [], s), /Matched/);
  assert.match(headlineOf(c(0, 1, 3), [], s), /tougher day/);
  assert.equal(headlineOf(c(0, 3, 1), [], s), 'Mostly held steady.');
});

test('milestones show once, when crossed', () => {
  assert.deepEqual(milestonesCrossed({ workouts: 49, sets: 990, kg: 99000 }, { workouts: 50, sets: 1005, kg: 100500 }), ['50th workout', '1,000 sets logged', '100 tonnes lifted in total']);
  assert.deepEqual(milestonesCrossed({ workouts: 50, sets: 1005, kg: 100500 }, { workouts: 51, sets: 1020, kg: 103000 }), []);
});

test('the week line counts this week and the run of weeks', () => {
  const dates = ['2026-12-14', '2026-12-21', '2026-12-23', '2026-12-28', '2026-12-30'];
  assert.equal(weekLine(dates, '2026-12-30', 5, 1).text, 'Workout 2 of 5 this week · 3 weeks in a row');
  assert.equal(weekLine(['2026-12-30'], '2026-12-30', 0, 1).text, 'Workout 1 this week');
  assert.equal(weekLine(['2026-12-28', '2026-12-29', '2026-12-30'], '2026-12-30', 2, 1).text, 'Workout 3 this week, one more than planned');
});

test('how it felt gives a hint only after two in a row', () => {
  assert.equal(feelHint(['easy']), '');
  assert.match(feelHint([null, 'easy', 'easy']), /more weight/);
  assert.match(feelHint(['easy', 'tough', undefined, 'tough']), /lighter day/);
  assert.equal(feelHint(['easy', 'tough']), '');
});

const day = (date, loadKg, reps, extra = {}) => ({
  date, sessionId: date, kind: 'weighted', target: null, lightDay: false, ...extra,
  sets: [1, 2, 3].map((i) => ({ id: `${date}-${i}`, kind: 'working', completed: true, loadKg, reps, position: i })),
});

test('a lift is stalled after 3 weeks and 3 workouts with no new best', () => {
  const flat = { kind: 'weighted', exposures: [day('2026-11-20', 75, 8), day('2026-12-01', 80, 8), day('2026-12-08', 80, 8), day('2026-12-15', 80, 8), day('2026-12-22', 80, 8)] };
  const r = stalledLift(flat, '2026-12-23');
  assert.equal(r.weeks, 3);
  assert.equal(r.workouts, 3);
  assert.equal(r.since, '2026-12-01');
  assert.match(r.tip, /72\.5 kg.*80 kg/);
  assert.equal(stalledLift({ ...flat, exposures: flat.exposures.slice(0, 4) }, '2026-12-16'), null, 'two weeks is too soon');
  assert.equal(stalledLift({ ...flat, exposures: [...flat.exposures.slice(0, 4), day('2026-12-22', 80, 9)] }, '2026-12-23'), null, 'one more rep is progress');
  assert.equal(stalledLift(flat, '2027-02-01'), null, 'not trained lately');
  assert.equal(stalledLift({ ...flat, kind: 'time' }, '2026-12-23'), null, 'cardio never stalls');
});

test('body weight is read safely', () => {
  assert.equal(parseWeight('72,4'), 72.4);
  assert.equal(parseWeight(' 72.44 '), 72.4);
  for (const bad of ['', 'abc', '5', '900', '7.2.4', '-70']) assert.equal(parseWeight(bad), null, bad);
  assert.deepEqual(entriesFrom([{ key: 'bw:2026-12-30', value: { kg: 72 } }, { key: 'bw:2026-12-01', value: { kg: 73 } }, { key: 'bw:2026-12-15', value: { kg: null } }]), [{ date: '2026-12-01', kg: 73 }, { date: '2026-12-30', kg: 72 }]);
});

test('an older app version cannot wipe body weight, and this one leaves newer settings alone', () => {
  const row = { key: 'bw:2026-12-30', value: { kg: 72 } };
  const known = new Map([[stateKey('settings', row.key), fingerprint(row)]]);
  const pull = planPull([{ kind: 'settings', id: row.key, deleted: true, data: null }], () => row, known);
  assert.deepEqual(pull.removes, []);
  assert.deepEqual(pull.resend, [{ kind: 'settings', id: row.key }]);
  const { deletes } = planPush([], new Map([['settings:somethingNew', 'x'], ['settings:accent', 'y']]));
  assert.deepEqual(deletes, [{ kind: 'settings', id: 'accent' }]);
});

test('backups include body weight', () => {
  const b = buildBackup({}, { accent: 'blue', 'bw:2026-12-30': { kg: 72 }, rest: 1 });
  assert.deepEqual(b.settings, { accent: 'blue', 'bw:2026-12-30': { kg: 72 } });
});
