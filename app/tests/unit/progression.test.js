import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseTarget } from '../../src/domain/parse.js';
import { countedSets, summarize } from '../../src/domain/sets.js';
import { detectRecords } from '../../src/domain/records.js';
import { sessionVerdict, whatToBeat, previousComparable } from '../../src/domain/progression.js';
import { detectPlateau } from '../../src/domain/plateau.js';
import { round1 } from '../../src/domain/e1rm.js';

const T = parseTarget('8-10');
const ws = (loadKg, reps, extra = {}) => ({ kind: 'working', loadKg, reps, completed: true, ...extra });
const ex = (date, sets, extra = {}) => ({ date, kind: 'weighted', target: T, lightDay: false, sets, ...extra });

test('only completed working sets count', () => {
  const e = ex('2026-12-01', [
    { kind: 'warmup', loadKg: 40, reps: 10, completed: true },
    ws(60, 10),
    ws(60, 9, { completed: false }), // typed but never ticked
    ws(60, 8),
  ]);
  assert.equal(countedSets(e).length, 2);
  assert.equal(summarize(e).volume, 60 * 10 + 60 * 8);
});

test('plan example: same weight, more reps = progressed', () => {
  const last = ex('2026-12-01', [ws(60, 10), ws(60, 9), ws(60, 8)]);
  const today = ex('2026-12-08', [ws(60, 10), ws(60, 10), ws(60, 9)]);
  assert.deepEqual(sessionVerdict(last, today), { verdict: 'progressed', reason: '+2 reps at 60 kg' });
});

test('plan example: lighter but more reps, e1RM +0.6% = held', () => {
  const last = ex('2026-12-01', [ws(60, 10), ws(60, 9), ws(60, 8)]);
  const today = ex('2026-12-08', [ws(57.5, 12), ws(57.5, 11), ws(57.5, 10)]);
  assert.deepEqual(sessionVerdict(last, today), { verdict: 'held', reason: 'e1RM ~80.5 vs ~80.0 kg (+0.6%)' });
});

test('heavier top set within the rep target = progressed; below it, not by weight alone', () => {
  const last = ex('2026-12-01', [ws(60, 10), ws(60, 10), ws(60, 10)]);
  const up = ex('2026-12-08', [ws(62.5, 8), ws(62.5, 8), ws(62.5, 7)]);
  assert.deepEqual(sessionVerdict(last, up), { verdict: 'progressed', reason: '+2.5 kg on top set' });

  const tooFew = ex('2026-12-08', [ws(65, 5), ws(60, 10), ws(60, 9)]);
  // Top set 65 × 5 is under the 8-rep floor; best e1RM stays ~80.0 (from 60 × 10) → held, not progressed
  assert.equal(sessionVerdict(last, tooFew).verdict, 'held');
});

test('a real drop needs the estimated max to fall more than 2%', () => {
  const last = ex('2026-12-01', [ws(60, 10), ws(60, 10), ws(60, 10)]);
  const worse = ex('2026-12-08', [ws(60, 7), ws(60, 6), ws(60, 6)]);
  const v = sessionVerdict(last, worse);
  assert.equal(v.verdict, 'dropped');
  assert.equal(v.reason, 'e1RM ~74.0 vs ~80.0 kg (−7.5%)');

  const slightly = ex('2026-12-08', [ws(60, 10), ws(60, 10), ws(60, 9)]);
  // one rep fewer, but best set unchanged → held
  assert.equal(sessionVerdict(last, slightly).verdict, 'held');
});

test('light days and first sessions have no verdict', () => {
  const last = ex('2026-12-01', [ws(60, 10)]);
  assert.equal(sessionVerdict(null, last).verdict, null);
  assert.equal(sessionVerdict(last, ex('2026-12-03', [ws(40, 10)], { lightDay: true })).verdict, null);
  const list = [last, ex('2026-12-03', [ws(40, 10)], { lightDay: true }), ex('2026-12-05', [ws(60, 10)])];
  assert.equal(previousComparable(list, 2), last);
});

test('bodyweight and assisted exercises', () => {
  const bw = (date, sets) => ({ date, kind: 'bodyweight', target: parseTarget('8-12'), sets });
  assert.deepEqual(
    sessionVerdict(bw('d1', [ws(0, 8), ws(0, 7)]), bw('d2', [ws(0, 9), ws(0, 8)])),
    { verdict: 'progressed', reason: '+2 reps' },
  );
  assert.deepEqual(sessionVerdict(bw('d1', [ws(0, 9)]), bw('d2', [ws(0, 7)])), { verdict: 'dropped', reason: '−2 reps' });
  assert.equal(sessionVerdict(bw('d1', [ws(10, 8)]), bw('d2', [ws(10, 9)])).reason, '+1 rep at +10 kg');

  const as = (date, sets) => ({ date, kind: 'assisted', target: parseTarget('8-12'), sets });
  assert.deepEqual(
    sessionVerdict(as('d1', [ws(30, 10)]), as('d2', [ws(25, 9)])),
    { verdict: 'progressed', reason: '−5 kg assistance' },
  );
});

test('distance exercises compare distance first', () => {
  const carry = (date, d, kg) => ({ date, kind: 'distance', target: parseTarget('30-40 m'),
    sets: [{ kind: 'working', loadKg: kg, distanceM: d, completed: true }] });
  assert.equal(sessionVerdict(carry('a', 30, 24), carry('b', 40, 24)).reason, '+10 m');
  assert.equal(sessionVerdict(carry('a', 40, 24), carry('b', 40, 26)).reason, '+2 kg on top set');
  assert.equal(sessionVerdict(carry('a', 40, 24), carry('b', 35, 26)).verdict, 'dropped');
});

test('personal records: measured vs estimated, baseline never counts', () => {
  const s1 = ex('2026-12-01', [ws(60, 10), ws(60, 9)]);
  assert.deepEqual(detectRecords([], s1), []);

  const s2 = ex('2026-12-08', [ws(62.5, 8), ws(60, 10)]);
  const hits = detectRecords([s1], s2);
  const byType = Object.fromEntries(hits.map((h) => [h.type, h]));
  assert.equal(byType.heaviest.value, 62.5);
  assert.equal(byType.heaviest.measured, true);
  assert.equal(byType['reps-at-load'], undefined); // 60 × 10 equals, not beats, the old best
  assert.equal(byType.e1rm, undefined); // ~79.2 < ~80.0
  assert.equal(byType.volume, undefined); // 500 + 600 = 1100 < 600 + 540 = 1140
});

test('volume record compares session totals for the exercise', () => {
  const s1 = ex('2026-12-01', [ws(60, 10), ws(60, 9)]); // 1140
  const s2 = ex('2026-12-08', [ws(62.5, 8), ws(60, 10)]); // 1100
  const s3 = ex('2026-12-15', [ws(60, 10), ws(60, 10)]); // 1200
  assert.equal(detectRecords([s1], s2).find((h) => h.type === 'volume'), undefined);
  const hits = detectRecords([s1, s2], s3);
  assert.deepEqual(hits.find((h) => h.type === 'volume'), { type: 'volume', measured: true, value: 1200, previous: 1140 });
  assert.equal(hits.find((h) => h.type === 'reps-at-load'), undefined); // 10 at 60 kg only equals the best
});

test('estimated max record is flagged as an estimate', () => {
  const s1 = ex('2026-12-01', [ws(100, 5)]);
  const s2 = ex('2026-12-08', [ws(100, 6)]);
  const e1 = detectRecords([s1], s2).find((h) => h.type === 'e1rm');
  assert.equal(e1.measured, false);
  assert.equal(round1(e1.value), 120);
  assert.equal(round1(e1.previous), 116.7);
  const reps = detectRecords([s1], s2).find((h) => h.type === 'reps-at-load');
  assert.deepEqual(reps, { type: 'reps-at-load', measured: true, value: 6, previous: 5, loadKg: 100 });
});

test('what to beat: plan examples', () => {
  const allTop = ex('2026-12-01', [ws(60, 10), ws(60, 10), ws(60, 10)]);
  const hint = whatToBeat(allTop, T, { stepKg: 2.5 });
  assert.equal(hint.text, 'Try 62.5 kg for 8+');
  assert.deepEqual(hint.sets, [{ loadKg: 62.5, reps: 8 }, { loadKg: 62.5, reps: 8 }, { loadKg: 62.5, reps: 8 }]);

  const short = ex('2026-12-01', [ws(60, 10), ws(60, 9), ws(60, 8)]);
  const h2 = whatToBeat(short, T, { stepKg: 2.5 });
  assert.equal(h2.text, 'Same weight, one more rep on sets 2 and 3');
  assert.deepEqual(h2.sets.map((s) => s.reps), [10, 10, 9]);

  const one = ex('2026-12-01', [ws(60, 10), ws(60, 10), ws(60, 9)]);
  assert.equal(whatToBeat(one, T).text, 'Same weight, one more rep on set 3');

  const dumbbell = whatToBeat(allTop, T, { stepKg: 2 });
  assert.equal(dumbbell.text, 'Try 62 kg for 8+');

  assert.equal(whatToBeat(allTop, parseTarget('AMRAP')).text, 'Match or beat last time');
  assert.equal(whatToBeat(allTop, parseTarget('Good reps')).text, 'Match or beat last time');
  assert.equal(whatToBeat(null, T), null);
});

test('plateau: 3 flat sessions over 21+ days are flagged', () => {
  const list = [
    ex('2026-11-01', [ws(60, 8)]),
    ex('2026-11-08', [ws(60, 10)]), // progressed
    ex('2026-11-15', [ws(60, 10)]),
    ex('2026-11-25', [ws(60, 10)]),
    ex('2026-12-06', [ws(60, 9)]),
  ];
  const r = detectPlateau(list);
  assert.equal(r.plateau, true);
  assert.deepEqual(r.sessions.map((s) => s.date), ['2026-11-15', '2026-11-25', '2026-12-06']);
});

test('plateau: one bad workout never triggers it', () => {
  const list = [
    ex('2026-11-01', [ws(60, 8)]),
    ex('2026-11-08', [ws(60, 9)]),
    ex('2026-11-15', [ws(60, 10)]),
    ex('2026-11-29', [ws(60, 6)]), // bad day
  ];
  assert.equal(detectPlateau(list).plateau, false);
});

test('plateau: flat for under 21 days is not flagged', () => {
  const list = [
    ex('2026-11-01', [ws(60, 8)]),
    ex('2026-11-04', [ws(60, 10)]),
    ex('2026-11-08', [ws(60, 10)]),
    ex('2026-11-12', [ws(60, 10)]),
    ex('2026-11-16', [ws(60, 10)]),
  ];
  assert.equal(detectPlateau(list).plateau, false);
});

test('plateau: a new rep target restarts the count, and a record clears it', () => {
  const T2 = parseTarget('6-8');
  const flatThenNewTarget = [
    ex('2026-11-01', [ws(60, 8)]),
    ex('2026-11-08', [ws(60, 10)]),
    ex('2026-11-15', [ws(60, 10)]),
    ex('2026-11-25', [ws(60, 10)]),
    ex('2026-12-06', [ws(60, 10)], { target: T2 }),
  ];
  assert.equal(detectPlateau(flatThenNewTarget).plateau, false);

  const flatThenRecord = [
    ex('2026-11-01', [ws(60, 8)]),
    ex('2026-11-08', [ws(60, 10)]),
    ex('2026-11-15', [ws(60, 10)]),
    ex('2026-11-25', [ws(60, 10)]),
    ex('2026-12-06', [ws(60, 10)]),
    ex('2026-12-13', [ws(62.5, 9)]),
  ];
  assert.equal(detectPlateau(flatThenRecord.slice(0, 5)).plateau, true);
  assert.equal(detectPlateau(flatThenRecord).plateau, false);
});

test('plateau ignores light days', () => {
  const list = [
    ex('2026-11-01', [ws(60, 8)]),
    ex('2026-11-08', [ws(60, 10)]),
    ex('2026-11-15', [ws(60, 10)]),
    ex('2026-11-20', [ws(40, 10)], { lightDay: true }),
    ex('2026-11-25', [ws(60, 10)]),
  ];
  // flat window 11-08? no: 11-08 progressed. Window = 11-15, 11-25 → only 2 sessions
  assert.equal(detectPlateau(list).plateau, false);
});
