// General plans anyone can start with. Library lifts only, so muscles and history work from day one.
import { LIBRARY } from './library.js';
import { parseTarget } from '../domain/parse.js';

const BY_KEY = new Map(LIBRARY.map((ex) => [ex.key, ex]));
const L = 'Rest 2 min';
const S = 'Rest 90 s';
const Q = 'Rest 60 s';

// [library key, sets, target, notes, superset letter]
export const STARTERS = [
  {
    id: 'full-body-3',
    name: '3-day full body',
    who: 'New to the gym, or back after a break',
    about: 'Every muscle, three times a week. Leave a day between workouts, like Monday, Wednesday and Friday.',
    days: [
      ['Full body A', [
        ['goblet-squat', 3, '8-10', L], ['flat-dumbbell-bench-press', 3, '8-10', L], ['seated-cable-row', 3, '8-12', S],
        ['dumbbell-romanian-deadlift', 3, '8-10', S], ['seated-dumbbell-shoulder-press', 2, '8-12', S], ['plank', 2, '30-45 s', Q]]],
      ['Full body B', [
        ['leg-press', 3, '10-12', L], ['lat-pulldown', 3, '8-12', S], ['chest-press-machine', 3, '8-12', S],
        ['lying-leg-curl', 3, '10-12', S], ['dumbbell-lateral-raise', 2, '12-15', Q], ['dead-bug', 2, '10 each side', Q]]],
      ['Full body C', [
        ['barbell-squat', 3, '6-8', L], ['incline-dumbbell-press', 3, '8-10', L], ['chest-supported-machine-row', 3, '8-12', S],
        ['hip-thrust', 3, '8-12', S], ['dumbbell-curl', 2, '10-12', Q, 'A'], ['rope-triceps-pushdown', 2, '10-12', Q, 'A']]],
    ],
  },
  {
    id: 'upper-lower-4',
    name: '4-day upper/lower',
    who: 'Training regularly, four days a week',
    about: 'Upper body twice and lower body twice. For example Monday, Tuesday, Thursday and Friday.',
    days: [
      ['Upper A', [
        ['barbell-bench-press', 4, '6-8', 'Rest 2.5 min'], ['barbell-row', 4, '6-8', L], ['seated-dumbbell-shoulder-press', 3, '8-10', L],
        ['lat-pulldown', 3, '8-12', S], ['dumbbell-lateral-raise', 3, '12-15', Q], ['ez-bar-curl', 3, '8-12', Q, 'A'], ['rope-triceps-pushdown', 3, '10-12', Q, 'A']]],
      ['Lower A', [
        ['barbell-squat', 4, '5-8', 'Rest 3 min'], ['romanian-deadlift', 3, '8-10', L], ['leg-press', 3, '10-12', L],
        ['seated-leg-curl', 3, '10-12', S], ['standing-calf-raise', 4, '10-15', Q], ['hanging-knee-raise', 3, '10-15', Q]]],
      ['Upper B', [
        ['incline-dumbbell-press', 4, '8-10', L], ['pull-up', 3, 'AMRAP', L], ['chest-supported-row', 3, '8-12', S],
        ['cable-fly', 3, '12-15', Q], ['face-pull', 3, '12-15', Q], ['hammer-curl', 3, '10-12', Q, 'A'], ['overhead-rope-triceps-extension', 3, '10-12', Q, 'A']]],
      ['Lower B', [
        ['conventional-deadlift', 3, '4-6', 'Rest 3 min'], ['bulgarian-split-squat', 3, '8-10 each side', L], ['leg-extension', 3, '12-15', S],
        ['lying-leg-curl', 3, '10-12', S], ['seated-calf-raise', 4, '12-15', Q], ['plank', 3, '45-60 s', Q]]],
    ],
  },
  {
    id: 'ppl-upper-lower-5',
    name: '5-day push/pull/legs + upper/lower',
    who: 'Experienced, with five days to train',
    about: 'Each muscle about twice a week. Weekdays on, weekend off works well.',
    days: [
      ['Push', [
        ['barbell-bench-press', 4, '6-8', 'Rest 2.5 min'], ['seated-dumbbell-shoulder-press', 3, '8-10', L], ['incline-dumbbell-press', 3, '8-12', L],
        ['cable-lateral-raise', 4, '12-15', Q], ['triceps-pushdown', 3, '10-12', Q], ['overhead-rope-triceps-extension', 3, '10-12', Q]]],
      ['Pull', [
        ['pull-up', 4, 'AMRAP', L], ['barbell-row', 4, '6-10', L], ['seated-cable-row', 3, '10-12', S],
        ['face-pull', 3, '12-15', Q], ['ez-bar-curl', 3, '8-10', S], ['hammer-curl', 3, '10-12', Q]]],
      ['Legs', [
        ['barbell-squat', 4, '5-8', 'Rest 3 min'], ['romanian-deadlift', 3, '8-10', L], ['leg-press', 3, '10-12', L],
        ['lying-leg-curl', 3, '10-12', S], ['standing-calf-raise', 4, '10-15', Q], ['hanging-knee-raise', 3, '10-15', Q]]],
      ['Upper', [
        ['incline-barbell-press', 4, '6-10', L], ['lat-pulldown', 4, '8-12', S], ['pec-deck', 3, '12-15', Q],
        ['chest-supported-machine-row', 3, '10-12', S], ['dumbbell-lateral-raise', 3, '12-15', Q], ['cable-curl', 3, '10-12', Q, 'A'], ['rope-triceps-pushdown', 3, '10-12', Q, 'A']]],
      ['Lower', [
        ['hack-squat', 4, '8-10', L], ['hip-thrust', 3, '8-10', L], ['walking-lunge', 3, '10 each side', S],
        ['seated-leg-curl', 3, '10-12', S], ['seated-calf-raise', 4, '12-15', Q], ['kneeling-cable-crunch', 3, '10-15', Q]]],
    ],
  },
  {
    id: 'dumbbells-3',
    name: '3-day dumbbells only',
    who: 'At home or in a small gym',
    about: 'Needs a pair of dumbbells and something to lie on. Leave a day between workouts.',
    days: [
      ['Dumbbells A', [
        ['goblet-squat', 3, '10-12', S], ['flat-dumbbell-bench-press', 3, '8-12', S], ['dumbbell-row', 3, '8-12 each side', S],
        ['dumbbell-romanian-deadlift', 3, '10-12', S], ['dumbbell-lateral-raise', 3, '12-15', Q], ['plank', 3, '30-60 s', Q]]],
      ['Dumbbells B', [
        ['bulgarian-split-squat', 3, '8-12 each side', S], ['seated-dumbbell-shoulder-press', 3, '8-12', S], ['dumbbell-pullover', 3, '10-12', S],
        ['glute-bridge', 3, '12-15', Q], ['dumbbell-curl', 3, '10-12', Q, 'A'], ['overhead-dumbbell-triceps-extension', 3, '10-12', Q, 'A']]],
      ['Dumbbells C', [
        ['reverse-lunge', 3, '10 each side', S], ['push-up', 3, 'AMRAP', S], ['dumbbell-row', 3, '10-12 each side', S],
        ['single-leg-romanian-deadlift', 3, '8-10 each side', S], ['rear-delt-fly', 3, '12-15', Q], ['hammer-curl', 3, '10-12', Q]]],
    ],
  },
];

/** A starter as a plan draft, ready to preview or save. */
export function starterDraft(id) {
  const s = STARTERS.find((x) => x.id === id);
  if (!s) return null;
  return {
    name: s.name,
    days: s.days.map(([name, list]) => ({
      name,
      exercises: list.map(([key, sets, target, notes, group]) => {
        const ex = BY_KEY.get(key);
        return { name: ex.name, libKey: ex.key, kind: ex.kind, sets, target: parseTarget(target), steps: null, stepLoads: null, group: group ?? null, notes };
      }),
    })),
  };
}
