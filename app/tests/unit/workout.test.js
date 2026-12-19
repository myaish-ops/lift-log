import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exerciseKey, inferKind, restFromNotes, nextDayPosition, formatTarget, beatsLastTime } from '../../src/domain/workout.js';
import { parseTarget } from '../../src/domain/parse.js';
import { countedSets } from '../../src/domain/sets.js';

test('exercise keys ignore case, punctuation and accents', () => {
  assert.equal(exerciseKey('Pull-ups'), 'pull ups');
  assert.equal(exerciseKey('  Lat pulldown (regular grip) '), 'lat pulldown regular grip');
  assert.equal(exerciseKey('Lying leg curl'), exerciseKey('lying  LEG curl'));
});

test('kind is guessed from the target and the name', () => {
  assert.equal(inferKind('Incline treadmill walk', parseTarget('900-1200 s')), 'time');
  assert.equal(inferKind('Farmer carries', parseTarget('30-40 m')), 'distance');
  assert.equal(inferKind('Pull-ups', parseTarget('6-10')), 'bodyweight');
  assert.equal(inferKind('Dips', parseTarget('8-12')), 'bodyweight');
  assert.equal(inferKind('Push-up plus', parseTarget('12-15')), 'bodyweight');
  assert.equal(inferKind('Assisted pull-up', parseTarget('8-10')), 'assisted');
  assert.equal(inferKind('Barbell squat', parseTarget('6-10')), 'weighted');
  assert.equal(inferKind('Dumbbell pullover', parseTarget('10-12')), 'weighted');
});

test('rest is read from the 2027 plan notes', () => {
  assert.equal(restFromNotes('Rest 2.5–3 min · stop 1–2 reps short of failure'), 150);
  assert.equal(restFromNotes('Rest 90 s'), 90);
  assert.equal(restFromNotes('Rest 60–90 s · last set to failure'), 60);
  assert.equal(restFromNotes('Pyramid 10→8→8→6 · Rest 3 min'), 180);
  assert.equal(restFromNotes('Rest 3–4 min'), 180);
  assert.equal(restFromNotes('hips back'), 120);
  assert.equal(restFromNotes(null, 90), 90);
});

test('rotation goes to the day after the last one done', () => {
  assert.equal(nextDayPosition(5, null), 0);
  assert.equal(nextDayPosition(5, 1), 2);
  assert.equal(nextDayPosition(5, 4), 0);
  assert.equal(nextDayPosition(0, 2), null);
});

test('targets are written for people', () => {
  assert.equal(formatTarget(3, parseTarget('8-10')), '3 × 8–10');
  assert.equal(formatTarget(2, parseTarget('10 each leg')), '2 × 10 each side');
  assert.equal(formatTarget(1, parseTarget('900-1200 s')), '1 × 15–20 min');
  assert.equal(formatTarget(3, parseTarget('45 s')), '3 × 45 s');
  assert.equal(formatTarget(2, parseTarget('30-40 m')), '2 × 30–40 m');
  assert.equal(formatTarget(3, parseTarget('AMRAP')), '3 × AMRAP');
});

test('beating last time', () => {
  assert.equal(beatsLastTime('weighted', { loadKg: 62.5, reps: 6 }, { loadKg: 60, reps: 8 }), true);
  assert.equal(beatsLastTime('weighted', { loadKg: 60, reps: 9 }, { loadKg: 60, reps: 8 }), true);
  assert.equal(beatsLastTime('weighted', { loadKg: 60, reps: 8 }, { loadKg: 60, reps: 8 }), false);
  assert.equal(beatsLastTime('assisted', { loadKg: 20, reps: 8 }, { loadKg: 25, reps: 8 }), true);
  assert.equal(beatsLastTime('time', { durationS: 1200 }, { durationS: 900 }), true);
  assert.equal(beatsLastTime('weighted', { loadKg: 60, reps: 8 }, null), false);
});

test('drop sets are kept apart from working sets', () => {
  const sets = [
    { kind: 'working', loadKg: 30, reps: 12, completed: true },
    { kind: 'drop', loadKg: 20, reps: 10, completed: true },
    { loadKg: 30, reps: 11, completed: true }, // no kind = working
  ];
  assert.equal(countedSets({ kind: 'weighted', sets }).length, 2);
});
