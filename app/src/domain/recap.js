// One month of training, for the recap screen and its share picture.
import { countedSets, summarize, isComparable } from './sets.js';
import { detectRecords } from './records.js';
import { monthOf, prevMonth } from './dates.js';

const volumeOf = (ex) => ((ex.kind ?? 'weighted') === 'weighted' ? summarize(ex)?.volume ?? 0 : 0);

function totals(sessions) {
  return {
    workouts: sessions.length,
    sets: sessions.reduce((n, s) => n + s.exercises.reduce((m, e) => m + countedSets(e).length, 0), 0),
    kg: sessions.reduce((n, s) => n + s.exercises.reduce((m, e) => m + volumeOf(e), 0), 0),
    minutes: sessions.reduce((n, s) => n + (s.minutes ?? 0), 0),
  };
}

const best = (list) => { const v = list.filter((n) => n !== null && n > 0); return v.length ? Math.max(...v) : null; };
const e1rm = (e) => summarize(e)?.bestE1rm ?? null;
const reps = (e) => best(countedSets(e).filter((x) => !(x.loadKg > 0)).map((x) => x.reps));

/**
 * How much a lift went up in the month: its best this month against its best before, or against the
 * month's first workout when the lift is new.
 */
function gain(lift, month) {
  const read = lift.kind === 'weighted' ? e1rm : lift.kind === 'bodyweight' ? reps : null;
  if (!read) return null;
  const ok = lift.exposures.filter(isComparable);
  const mine = ok.filter((e) => monthOf(e.date) === month);
  if (mine.length === 0) return null;
  const earlier = best(ok.filter((e) => monthOf(e.date) < month).map(read));
  const from = earlier ?? read(mine[0]);
  const to = best(mine.map(read));
  if (from === null || to === null || to < from * 1.005) return null;
  return { key: lift.key, name: lift.name, kind: lift.kind, from, to, share: to / from - 1 };
}

/**
 * @param {object[]} training from loadTraining(), oldest first
 * @param {object[]} lifts from liftsFrom()
 * @param {string} month "YYYY-MM"
 * @param {(key: string) => {muscle: string, role: string}[]} musclesOf
 */
export function monthRecap(training, lifts, month, musclesOf) {
  const mine = training.filter((s) => monthOf(s.date) === month);
  const now = totals(mine);
  // One per exercise per workout: a heavier set is often also a new estimated max and most volume.
  let records = 0;
  for (const l of lifts) l.exposures.forEach((e, i) => { if (monthOf(e.date) === month && detectRecords(l.exposures.slice(0, i), e).length) records += 1; });
  const gains = lifts.map((l) => gain(l, month)).filter(Boolean).sort((a, b) => b.share - a.share);
  const tally = new Map();
  for (const s of mine) {
    for (const e of s.exercises) {
      const n = countedSets(e).length;
      if (n) for (const { muscle, role } of musclesOf(e.exerciseId)) tally.set(muscle, (tally.get(muscle) ?? 0) + n * (role === 'primary' ? 1 : 0.5));
    }
  }
  const muscles = [...tally].map(([muscle, sets]) => ({ muscle, sets })).sort((a, b) => b.sets - a.sets);
  return {
    month,
    ...now,
    records,
    // A weighted lift says more than a rep or two on push-ups, so those only show when nothing else went up.
    improved: gains.find((g) => g.kind === 'weighted') ?? gains[0] ?? null,
    muscles,
    before: totals(training.filter((s) => monthOf(s.date) === prevMonth(month))),
  };
}

/** For the body figure: the top three muscles stand out, the rest that were trained are lighter. */
export const recapRoles = (muscles) => Object.fromEntries(muscles.map((m, i) => [m.muscle, i < 3 ? 'primary' : 'secondary']));
