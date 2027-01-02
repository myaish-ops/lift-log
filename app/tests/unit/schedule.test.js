import test from 'node:test';
import assert from 'node:assert/strict';
import { todaysDay, repeatedDay, weekdayOf, weekdayPlan } from '../../src/domain/schedule.js';

const NAMES = ['Monday – Upper', 'Tuesday – Lower', 'Wednesday – Pull', 'Thursday – Push', 'Friday – Legs'];
const days = NAMES.map((name, position) => ({ name, position }));
// 2026-12-28 is a Monday
const s = (localDate, i, planId = 'p') => ({ planId, dayName: NAMES[i], dayPosition: i, localDate });
const on = (today, done = [], extra = {}) => todaysDay({ planId: 'p', days, planFrom: '2026-12-01', sessions: [...done].reverse(), today, ...extra });

test('weekday names', () => {
  for (const [n, w] of [['Monday – Upper', 1], ['Tue: legs', 2], ['tues', 2], ['Weds', null], ['Wed', 3], ['Thurs - push', 4], ['Day 5 (Friday)', 5], ['SAT', 6], ['Sunday', 0], ['Push', null], ['Satellite', null], ['Monday & Thursday', null], ['', null], ['Monster legs', null]]) assert.equal(weekdayOf(n), w, n);
  assert.equal(weekdayPlan([{ name: 'Monday' }, { name: 'Push' }]), null);
  assert.equal(weekdayPlan([{ name: 'Monday A' }, { name: 'Monday B' }]), null);
});

test('a plan without weekdays carries on in order and never asks', () => {
  const ppl = ['Push', 'Pull', 'Legs'].map((name, position) => ({ name, position }));
  const r = todaysDay({ planId: 'p', days: ppl, planFrom: '2026-12-01', sessions: [{ planId: 'p', dayName: 'Push', dayPosition: 0, localDate: '2026-12-20' }], today: '2026-12-30' });
  assert.equal(r.position, 1); assert.equal(r.ask, null);
});

test('missed Monday: Tuesday asks, once', () => {
  let r = on('2026-12-29');
  assert.equal(r.ask, 'missed'); assert.equal(r.missed[0].position, 0); assert.equal(r.position, 1);
  r = on('2026-12-29', [], { answers: { planId: 'p', later: '2026-12-29' } });
  assert.equal(r.ask, null); assert.equal(r.position, 1); assert.ok(r.isToday);
  r = on('2026-12-30', [s('2026-12-29', 1)], { answers: { planId: 'p', later: '2026-12-29' } });
  assert.equal(r.ask, null, 'not asked again on Wednesday'); assert.equal(r.position, 2);
});

test('put off, then offered on Saturday and Sunday, and gone on Monday', () => {
  const week = [s('2026-12-29', 1), s('2026-12-30', 2), s('2026-12-31', 3), s('2027-01-01', 4)];
  const answers = { planId: 'p', later: '2026-12-29' };
  for (const d of ['2027-01-02', '2027-01-03']) { const r = on(d, week, { answers }); assert.equal(r.ask, 'open'); assert.equal(r.missed[0].position, 0); }
  assert.equal(on('2027-01-02', week, { answers: { planId: 'p', dropped: '2027-01-02' } }).ask, null);
  const sat = on('2027-01-02', [...week, s('2027-01-02', 0)], { answers });
  assert.equal(sat.ask, null); assert.equal(sat.position, 0, 'after catching up, next is Monday');
  const mon = on('2027-01-04', week, { answers }); assert.equal(mon.ask, null); assert.equal(mon.position, 0); assert.ok(mon.isToday);
  assert.equal(on('2027-01-04', [...week, s('2027-01-02', 0)]).position, 0, 'a Saturday catch-up does not use up next Monday');
});

test('doing the missed one now: the skipped day is asked about next', () => {
  const r = on('2026-12-30', [s('2026-12-29', 0)]);
  assert.equal(r.ask, 'missed'); assert.equal(r.missed[0].position, 1);
  const later = on('2026-12-29', [s('2026-12-29', 0)]);
  assert.equal(later.ask, null); assert.equal(later.position, 1); assert.ok(later.doneToday);
});

test('several missed: earliest first', () => {
  const r = on('2026-12-31'); assert.deepEqual(r.missed.map((m) => m.position), [0, 1, 2]);
  const sat = on('2027-01-02', [s('2026-12-31', 3), s('2027-01-01', 4)], { answers: { planId: 'p', later: '2026-12-31' } });
  assert.equal(sat.missed[0].position, 0);
  const sun = on('2027-01-03', [s('2026-12-31', 3), s('2027-01-01', 4), s('2027-01-02', 0)]);
  assert.equal(sun.ask, 'open'); assert.equal(sun.missed[0].position, 1);
});

test('no false alarms', () => {
  assert.equal(on('2026-12-31', [], { planFrom: '2026-12-31' }).ask, null, 'a plan made today has nothing missed');
  assert.equal(on('2026-12-31', [], { planFrom: '2026-12-31' }).position, 3);
  assert.equal(on('2026-12-29', [s('2026-12-28', 0, 'other')]).ask, null, 'trained with another plan that day');
  assert.equal(on('2026-12-28', [s('2026-12-27', 0), s('2026-12-21', 0)]).position, 1, "Monday's done early on Sunday");
  assert.equal(on('2027-01-02', [0, 1, 2, 3, 4].map((i) => s(`2026-12-${28 + i}`.replace('32', '31'), i))).ask, null);
  assert.equal(on('2026-12-29', [], { answers: { planId: 'other', later: '2026-12-29' } }).ask, 'missed');
});

test('done ahead: Tuesday trained on Monday', () => {
  const r = on('2026-12-29', [s('2026-12-28', 0), s('2026-12-28', 1)]);
  assert.equal(r.position, 2); assert.equal(r.ask, null); assert.ok(r.freeDay);
});

test('a week that starts on Sunday', () => {
  assert.equal(on('2027-01-02', [], { weekStart: 0 }).ask, 'open');
  assert.equal(on('2027-01-03', [], { weekStart: 0 }).ask, null);
});

test('the same day twice in a week: early counts for next week, extra does not', () => {
  const full = NAMES.map((_, i) => s(`2026-12-${28 + i}`.replace('2026-12-32', '2027-01-01'), i)); // Monday to Friday
  const sat = '2027-01-02';
  const ask = (position, done = full) => repeatedDay({ planId: 'p', days, sessions: done, date: sat, position });
  assert.equal(ask(0), 1); assert.equal(ask(4), 5);
  assert.equal(ask(0, full.slice(1)), null, 'not done yet this week: nothing to ask');
  assert.equal(ask(0, [{ ...s('2026-12-28', 0), planId: 'other' }]), null);
  const monday = (extra) => on('2027-01-04', [...full, { ...s(sat, 0), ...(extra ? { extra: true } : {}) }]);
  let r = monday(false); assert.equal(r.isToday, false, 'done early: Monday is free');
  r = monday(true); assert.equal(r.isToday, true, 'an extra: Monday is still Monday'); assert.equal(r.position, 0); assert.equal(r.ask, null);
  r = on(sat, [...full, { ...s(sat, 2), extra: true }]); assert.equal(r.position, 0, 'after an extra, next is still Monday');
  assert.equal(repeatedDay({ planId: 'p', days: [{ name: 'Push' }], sessions: full, date: sat, position: 0 }), null, 'plans without weekdays never ask');
});
