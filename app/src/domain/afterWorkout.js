// What the app says when a workout is done: a headline, milestones, the week so far, and a note
// from how the last sessions felt. Plain functions over the person's own numbers.
import { weekStartOf, addDays } from './dates.js';
import { KG_PER_LB } from './units.js';

/**
 * One line that fits the session.
 * @param {{ progressed: number, held: number, dropped: number }} counts verdicts against last time
 * @param {{ name: string }[]} records new records this session
 * @param {{ lightDay?: boolean, firstEver?: boolean, setsDone: number }} s
 */
export function headlineOf(counts, records, s) {
  if (s.setsDone === 0) return 'No sets logged this time.';
  if (s.firstEver) return 'First workout logged. This is your starting point.';
  if (records.length === 1) return `New record on ${records[0].name}!`;
  if (records.length > 1) {
    const names = [...new Set(records.map((r) => r.name))];
    return names.length === 1 ? `${records.length} new records on ${names[0]}!` : `${records.length} new records, on ${names.length} lifts!`;
  }
  if (s.lightDay) return 'Light day done. It still counts.';
  const compared = counts.progressed + counts.held + counts.dropped;
  if (compared === 0) return 'Nice work. Next time you will have numbers to beat.';
  if (counts.progressed > 0 && counts.progressed >= counts.dropped) {
    return counts.progressed === 1 ? '1 lift beat last time.' : `${counts.progressed} lifts beat last time.`;
  }
  if (counts.dropped === 0) return 'Matched last time. Solid.';
  if (counts.dropped > compared / 2) return 'A tougher day. It happens: rest up and go again.';
  return 'Mostly held steady.';
}

export const WORKOUT_STEPS = [5, 10, 25, 50, 75, 100, 150, 200, 250, 300, 400, 500, 750, 1000];
export const SET_STEPS = [100, 250, 500, 1000, 2500, 5000, 10000, 25000];
export const TONNE_STEPS = [10, 25, 50, 100, 250, 500, 1000, 2500, 5000];

export const LB_STEPS = [25_000, 50_000, 100_000, 250_000, 500_000, 1_000_000, 2_500_000, 5_000_000, 10_000_000];

const ordinal = (n) => {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
};
const grouped = (n) => new Intl.NumberFormat('en-GB').format(n);

/**
 * Milestones this session crossed.
 * @param {{ workouts: number, sets: number, kg: number }} before totals before this session
 * @param {{ workouts: number, sets: number, kg: number }} after totals including it
 * @returns {string[]}
 */
export function milestonesCrossed(before, after, unit = 'kg') {
  const out = [];
  const crossed = (steps, a, b) => steps.filter((x) => a < x && b >= x).at(-1);
  const w = crossed(WORKOUT_STEPS, before.workouts, after.workouts);
  if (w) out.push(`${ordinal(w)} workout`);
  const s = crossed(SET_STEPS, before.sets, after.sets);
  if (s) out.push(`${grouped(s)} sets logged`);
  if (unit === 'lb') {
    const p = crossed(LB_STEPS, before.kg / KG_PER_LB, after.kg / KG_PER_LB);
    if (p) out.push(`${grouped(p)} lb lifted in total`);
  } else {
    const t = crossed(TONNE_STEPS, before.kg / 1000, after.kg / 1000);
    if (t) out.push(`${grouped(t)} tonnes lifted in total`);
  }
  return out;
}

/**
 * "Workout 3 of 5 this week" and the run of weeks with at least one workout.
 * @param {string[]} dates local dates of completed workouts, this one included
 * @param {string} today this workout's local date
 * @param {number} planned days in the plan (0 if none)
 * @param {number} weekStart 0 Sunday … 6 Saturday
 */
export function weekLine(dates, today, planned, weekStart = 1) {
  const wk = weekStartOf(today, weekStart);
  const thisWeek = dates.filter((d) => d >= wk && d <= today).length;
  const weeks = new Set(dates.map((d) => weekStartOf(d, weekStart)));
  let streak = 0;
  for (let w = wk; weeks.has(w); w = addDays(w, -7)) streak += 1;
  let count;
  if (planned > 0 && thisWeek <= planned) count = `Workout ${thisWeek} of ${planned} this week`;
  else if (planned > 0) count = `Workout ${thisWeek} this week, ${thisWeek - planned === 1 ? 'one' : thisWeek - planned} more than planned`;
  else count = `Workout ${thisWeek} this week`;
  return { thisWeek, streak, text: streak >= 2 ? `${count} · ${streak} weeks in a row` : count };
}

export const FEELS = [['easy', 'Easy'], ['good', 'Good'], ['tough', 'Tough']];

/**
 * A note from how this day's last sessions felt, newest last.
 * @param {(string|null|undefined)[]} feels
 */
export function feelHint(feels) {
  const recent = feels.filter(Boolean).slice(-2);
  if (recent.length < 2) return '';
  if (recent.every((f) => f === 'easy')) return 'Two easy workouts in a row: try a little more weight next time.';
  if (recent.every((f) => f === 'tough')) return 'Two tough workouts in a row: a lighter day next time could help you recover.';
  return '';
}
