import test from 'node:test';
import assert from 'node:assert/strict';
import { aimFor, coachLine, versusLast, afterFeel, dayTitle } from '../../src/domain/focus.js';
import { cheersFor, pickCheer } from '../../src/domain/cheers.js';

const T = { kind: 'reps', min: 8, max: 10, perSide: false };
const s = (loadKg, reps) => ({ loadKg, reps });

test('what to aim for', () => {
  assert.deepEqual(aimFor({ kind: 'weighted', target: T, last: s(45, 9), hint: s(45, 10) }), s(45, 10));
  assert.deepEqual(aimFor({ kind: 'weighted', target: T, last: s(45, 9), hint: s(45, 10), prev: s(47.5, 8), prevAim: s(45, 10) }), s(47.5, 8), 'went heavier: stay there');
  assert.deepEqual(aimFor({ kind: 'weighted', target: T }), { loadKg: null, reps: 8 });
  assert.deepEqual(aimFor({ kind: 'weighted', target: T, prev: s(40, 9) }), s(40, 8), 'new lift: the weight just used');
  assert.deepEqual(aimFor({ kind: 'weighted', step: { min: 6, max: 8 }, last: s(60, 8) }), s(62.5, 6));
  assert.deepEqual(aimFor({ kind: 'weighted', step: { min: 6, max: 8 }, planKg: 60 }), s(60, 6));
  assert.equal(aimFor({ kind: 'time', target: { kind: 'time', min: 900, max: 1200 } }).durationS, 900);
  assert.equal(aimFor({ kind: 'time', last: { durationS: 900 } }).durationS, 900);
});

test('the line above the boxes', () => {
  assert.equal(coachLine({ kind: 'weighted', last: s(45, 9), aim: s(45, 10) }), 'Last time 45 kg × 9. Go for one more.');
  assert.equal(coachLine({ kind: 'weighted', last: s(45, 10), aim: s(47.5, 8) }), "Last time 45 kg × 10. You're ready for more weight.");
  assert.equal(coachLine({ kind: 'weighted', aim: s(null, 8), first: true }), 'First time with this one. Pick a weight you can control.');
  assert.equal(coachLine({ kind: 'bodyweight', last: s(0, 1), aim: s(0, 2) }), 'Last time 1 rep. Go for one more.');
  assert.equal(coachLine({ kind: 'time', last: { durationS: 900 }, aim: { durationS: 900 } }), 'Last time 15 min.');
});

test('how a set went', () => {
  assert.equal(versusLast('weighted', s(45, 10), s(45, 9)).text, '1 rep more than last time');
  assert.equal(versusLast('weighted', s(47.5, 8), s(45, 9)).text, '2.5 kg heavier than last time');
  assert.equal(versusLast('weighted', s(61.235, 8), s(58.967, 8), 'lb').text, '5 lb heavier than last time');
  assert.deepEqual(versusLast('assisted', s(20, 8), s(25, 8)), { text: '5 kg less help than last time', tone: 'up' });
  assert.equal(versusLast('weighted', s(45, 7), s(45, 9)).tone, 'down');
  assert.equal(versusLast('weighted', s(45, 7), null), null);
});

test('easy, good, tough', () => {
  const o = { kind: 'weighted', target: T, done: s(45, 10), aim: s(45, 10), last: s(45, 9) };
  assert.deepEqual(afterFeel('easy', o), { loadKg: 47.5, reps: 8, text: 'Nice. Go up to 47.5 kg and aim for 8.' });
  assert.deepEqual(afterFeel('good', o), { loadKg: 45, reps: 10, text: 'Good. Stay at 45 kg and go for 10.' });
  assert.deepEqual(afterFeel('tough', o), { loadKg: 45, reps: 9, text: 'Fair enough. Stay here, 9 is plenty.' });
  assert.deepEqual(afterFeel('tough', { ...o, done: s(45, 6) }), { loadKg: 42.5, reps: 8, text: "That's fine. Drop to 42.5 kg and get 8 clean ones." });
  assert.equal(afterFeel('easy', { ...o, kind: 'assisted', done: s(20, 10) }).loadKg, 17.5);
  assert.deepEqual(afterFeel('easy', { kind: 'bodyweight', target: T, done: s(0, 10), aim: s(0, 10) }), { loadKg: 0, reps: 12, text: 'Nice. See if you can get 12.' });
  assert.equal(afterFeel('easy', { ...o, unit: 'lb', done: s(61.235, 10) }).text, 'Nice. Go up to 140 lb and aim for 8.');
  assert.ok(afterFeel('tough', { kind: 'weighted', done: s(20, 1), aim: s(20, 1) }).reps >= 1);
});

test('day names', () => {
  assert.deepEqual(dayTitle('Monday – Upper (upper chest + lats)'), { title: 'Upper', sub: 'Upper chest + lats' });
  assert.deepEqual(dayTitle('Tuesday – Lower (quads) + abs'), { title: 'Lower', sub: 'Quads + abs' });
  assert.deepEqual(dayTitle('Push'), { title: 'Push', sub: '' });
  assert.deepEqual(dayTitle('Monday'), { title: 'Monday', sub: '' });
  assert.deepEqual(dayTitle('Day 1: Full body'), { title: 'Day 1: Full body', sub: '' });
});

const ex = (date, kg, reps) => ({ date, kind: 'weighted', target: T, lightDay: false, sets: [{ kind: 'working', completed: true, loadKg: kg, reps }] });
const row = { name: 'Row', key: 'k:row', kind: 'weighted', unit: 'kg', history: [ex('2026-11-02', 40, 8), ex('2026-12-21', 45, 9), ex('2026-12-28', 45, 10)] };

test('motivating lines are true, and never repeat within a month', () => {
  const dates = ['2026-12-14', '2026-12-21', '2026-12-28', '2026-12-29'];
  const lines = cheersFor({ today: '2027-01-04', dates, lifts: [row] });
  const texts = lines.map((l) => l.text).join('|');
  assert.match(texts, /6 days/); assert.match(texts, /40 kg.*45 kg/); assert.match(texts, /Fourth Monday in a row/); assert.match(texts, /This is workout number 5|Workout 5/);
  let memory = null; const seen = new Map(); let lastKind = null;
  for (let i = 0; i < 60; i += 1) {
    const today = new Date(Date.UTC(2027, 0, 4 + i)).toISOString().slice(0, 10);
    const r = pickCheer(lines, memory, today, 'd1');
    if (r.memory) memory = r.memory;
    assert.equal(pickCheer(lines, memory, today, 'd1').line?.id, r.line?.id, 'the same line all day');
    if (!r.line) continue;
    if (seen.has(r.line.id)) assert.ok(i - seen.get(r.line.id) >= 30, 'repeated too soon');
    seen.set(r.line.id, i); lastKind = r.line.kind;
  }
  assert.ok(seen.size === lines.length && lastKind);
  assert.equal(cheersFor({ today: '2027-01-04', dates: [], lifts: [] })[0].kind, 'first');
  assert.deepEqual(cheersFor({ today: '2027-01-04', dates: ['2027-01-03'], lifts: [] }), [], 'nothing real to say: nothing');
});

test('going heavier than last time lasts for every set after it, and going back does too', () => {
  const last = [{ loadKg: 77.5, reps: 8 }, { loadKg: 77.5, reps: 8 }, { loadKg: 77.5, reps: 7 }, { loadKg: 77.5, reps: 7 }];
  const target = { kind: 'reps', min: 8, max: 10 };
  const plan = (i) => aimFor({ kind: 'weighted', target, last: last[i] });
  const next = (i, prev) => aimFor({ kind: 'weighted', target, last: last[i], prev, prevAim: plan(i - 1) }).loadKg;
  assert.equal(next(1, { loadKg: 80, reps: 8 }), 80);
  assert.equal(next(2, { loadKg: 80, reps: 8 }), 80); // the set before followed the new weight: still not a reason to drop
  assert.equal(next(3, { loadKg: 80, reps: 8 }), 80);
  assert.equal(next(3, { loadKg: 77.5, reps: 8 }), 77.5);
});
