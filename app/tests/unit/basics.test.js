import { test } from 'node:test';
import assert from 'node:assert/strict';
import { localDateOf, weekStartOf, addDays, daysBetween, dayOfWeek, monthOf, assertDate } from '../../src/domain/dates.js';
import { parseNumber, parseTarget, parseRest } from '../../src/domain/parse.js';
import { epley, round1 } from '../../src/domain/e1rm.js';

test('a 00:30 session in Colombo lands on that local date (old app saved the day before)', () => {
  // 2026-12-19 00:30 in Colombo = 2026-12-18 19:00 UTC
  assert.equal(localDateOf('2026-12-18T19:00:00Z', 'Asia/Colombo'), '2026-12-19');
  assert.equal(localDateOf('2026-12-18T19:00:00Z', 'UTC'), '2026-12-18');
  assert.equal(localDateOf('2026-12-19T04:00:00Z', 'America/New_York'), '2026-12-18');
});

test('weeks start on the chosen day', () => {
  // 2026-12-19 is a Saturday
  assert.equal(dayOfWeek('2026-12-19'), 6);
  assert.equal(weekStartOf('2026-12-19', 1), '2026-12-14'); // Monday
  assert.equal(weekStartOf('2026-12-19', 0), '2026-12-13'); // Sunday
  assert.equal(weekStartOf('2026-12-14', 1), '2026-12-14'); // Monday is its own week start
  assert.equal(weekStartOf('2026-12-13', 1), '2026-12-07'); // Sunday belongs to the week before
  assert.equal(weekStartOf('2026-12-19', 6), '2026-12-19'); // Saturday start
  assert.throws(() => weekStartOf('2026-12-19', 7));
});

test('date arithmetic crosses months and years', () => {
  assert.equal(addDays('2026-12-30', 3), '2027-01-02');
  assert.equal(addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(daysBetween('2026-12-01', '2026-12-22'), 21);
  assert.equal(monthOf('2026-12-19'), '2026-12');
  assert.throws(() => assertDate('2026-02-30'));
  assert.throws(() => assertDate('19/12/2026'));
});

test('numbers accept a comma or a dot (old app read "12,5" as 0)', () => {
  assert.equal(parseNumber('12,5'), 12.5);
  assert.equal(parseNumber('12.5'), 12.5);
  assert.equal(parseNumber(' 60 '), 60);
  assert.equal(parseNumber(''), null);
  assert.equal(parseNumber('abc'), null);
  assert.equal(parseNumber('1.2.3'), null);
  assert.equal(parseNumber(NaN), null);
});

test('rep targets from plans and Excel', () => {
  assert.deepEqual(parseTarget('10'), { kind: 'reps', min: 10, max: 10, perSide: false });
  assert.deepEqual(parseTarget(10), { kind: 'reps', min: 10, max: 10, perSide: false });
  assert.deepEqual(parseTarget('8-10'), { kind: 'reps', min: 8, max: 10, perSide: false });
  assert.deepEqual(parseTarget('8–10'), { kind: 'reps', min: 8, max: 10, perSide: false });
  assert.deepEqual(parseTarget('8 — 10 reps'), { kind: 'reps', min: 8, max: 10, perSide: false });
  assert.deepEqual(parseTarget('8 to 10'), { kind: 'reps', min: 8, max: 10, perSide: false });
  assert.deepEqual(parseTarget('10-8'), { kind: 'reps', min: 8, max: 10, perSide: false });
  assert.deepEqual(parseTarget('AMRAP'), { kind: 'amrap' });
  assert.deepEqual(parseTarget('10 each leg'), { kind: 'reps', min: 10, max: 10, perSide: true });
  assert.deepEqual(parseTarget('8-12 per side'), { kind: 'reps', min: 8, max: 12, perSide: true });
  assert.deepEqual(parseTarget('30-40 m'), { kind: 'distance', min: 30, max: 40 });
  assert.deepEqual(parseTarget('30–40m'), { kind: 'distance', min: 30, max: 40 });
  assert.deepEqual(parseTarget('45 s'), { kind: 'time', min: 45, max: 45 });
  assert.deepEqual(parseTarget('30-60 sec'), { kind: 'time', min: 30, max: 60 });
  assert.deepEqual(parseTarget('Good reps'), { kind: 'text', text: 'Good reps' });
  assert.equal(parseTarget('   '), null);
  assert.equal(parseTarget(undefined), null);
});

test('rest times', () => {
  assert.equal(parseRest('2:00'), 120);
  assert.equal(parseRest('1:30'), 90);
  assert.equal(parseRest('90'), 90);
  assert.equal(parseRest('90s'), 90);
  assert.equal(parseRest('90 sec'), 90);
  assert.equal(parseRest(75), 75);
  assert.equal(parseRest('1:5'), null);
  assert.equal(parseRest('soon'), null);
  assert.equal(parseRest(''), null);
});

test('Epley estimated max: the plan\u2019s worked examples', () => {
  assert.equal(round1(epley(100, 5)), 116.7);
  assert.equal(round1(epley(60, 10)), 80.0);
  assert.equal(round1(epley(62.5, 8)), 79.2);
  assert.equal(round1(epley(57.5, 12)), 80.5);
  assert.equal(epley(140, 1), 140);
  assert.equal(epley(60, 13), null); // over 12 reps: no estimate
  assert.equal(epley(60, 0), null);
  assert.equal(epley(0, 5), null);
});
