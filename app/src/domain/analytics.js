// Training analytics, calculated from completed working sets only.
//
// A "session" here is a completed workout:
// { date: 'YYYY-MM-DD', status: 'completed' | 'in_progress' | 'discarded',
//   exercises: [ exposure, … ] }   with each exposure as described in sets.js plus `exerciseId`.

import { countedSets, summarize } from './sets.js';
import { weekStartOf, monthOf, addDays } from './dates.js';

const completed = (sessions) => sessions.filter((s) => s.status === 'completed');

/**
 * Hard sets per muscle for each week. Primary muscle counts 1, each secondary muscle 0.5.
 * @param {object[]} sessions
 * @param {Map<string, {muscle:string, role:'primary'|'secondary'}[]> | Record<string, …>} muscleMap
 * @param {number} weekStart 0–6, default Monday
 * @returns {Map<string, Map<string, number>>} week start → muscle → sets
 */
export function muscleSetsByWeek(sessions, muscleMap, weekStart = 1) {
  const lookup = muscleMap instanceof Map ? (id) => muscleMap.get(id) : (id) => muscleMap[id];
  const weeks = new Map();
  for (const session of completed(sessions)) {
    const week = weekStartOf(session.date, weekStart);
    const tally = weeks.get(week) ?? new Map();
    for (const ex of session.exercises ?? []) {
      const n = countedSets(ex).length;
      if (n === 0) continue;
      for (const { muscle, role } of lookup(ex.exerciseId) ?? []) {
        const weight = role === 'primary' ? 1 : 0.5;
        tally.set(muscle, (tally.get(muscle) ?? 0) + n * weight);
      }
    }
    weeks.set(week, tally);
  }
  return weeks;
}

function periodKey(date, period, weekStart) {
  return period === 'month' ? monthOf(date) : weekStartOf(date, weekStart);
}

/**
 * Totals per week or month.
 * @returns {Map<string, {workouts:number, workingSets:number, trainingDays:number,
 *   volumeByExercise: Map<string, number>}>}
 */
export function totalsByPeriod(sessions, { period = 'week', weekStart = 1 } = {}) {
  const out = new Map();
  const days = new Map();
  for (const session of completed(sessions)) {
    const key = periodKey(session.date, period, weekStart);
    const t = out.get(key) ?? { workouts: 0, workingSets: 0, trainingDays: 0, volumeByExercise: new Map() };
    t.workouts += 1;
    const seen = days.get(key) ?? new Set();
    seen.add(session.date);
    days.set(key, seen);
    t.trainingDays = seen.size;
    for (const ex of session.exercises ?? []) {
      t.workingSets += countedSets(ex).length;
      const s = summarize(ex);
      if (s && (ex.kind ?? 'weighted') === 'weighted') {
        t.volumeByExercise.set(ex.exerciseId, (t.volumeByExercise.get(ex.exerciseId) ?? 0) + s.volume);
      }
    }
    out.set(key, t);
  }
  return out;
}

/**
 * Compares a value with the average of the previous periods.
 * @param {number} current
 * @param {number[]} previous e.g. the last 4 weeks, missing weeks as 0
 * @returns {{average:number, change:number|null}} change as a fraction (0.25 = +25%), null when the average is 0
 */
export function compareWithRecent(current, previous) {
  if (previous.length === 0) return { average: 0, change: null };
  const average = previous.reduce((a, b) => a + b, 0) / previous.length;
  return { average, change: average === 0 ? null : current / average - 1 };
}

/** Week starts from `fromWeek` to `toWeek` inclusive. */
export function weeksBetween(fromWeek, toWeek) {
  const out = [];
  for (let w = fromWeek; w <= toWeek; w = addDays(w, 7)) out.push(w);
  return out;
}

/**
 * Consistency: share of weeks in which the user trained at least as many days as the plan has.
 * @returns {{weeks:number, metWeeks:number, share:number|null, perWeek: {week:string, days:number, met:boolean}[]}}
 */
export function consistency(sessions, { plannedDaysPerWeek, from, to, weekStart = 1 }) {
  const totals = totalsByPeriod(sessions, { period: 'week', weekStart });
  const perWeek = weeksBetween(weekStartOf(from, weekStart), weekStartOf(to, weekStart)).map((week) => {
    const days = totals.get(week)?.trainingDays ?? 0;
    return { week, days, met: days >= plannedDaysPerWeek };
  });
  const metWeeks = perWeek.filter((w) => w.met).length;
  return {
    weeks: perWeek.length,
    metWeeks,
    share: perWeek.length ? metWeeks / perWeek.length : null,
    perWeek,
  };
}

/** Average completed sessions per week over a range of weeks. */
export function averageSessionsPerWeek(sessions, { from, to, weekStart = 1 }) {
  const totals = totalsByPeriod(sessions, { period: 'week', weekStart });
  const weeks = weeksBetween(weekStartOf(from, weekStart), weekStartOf(to, weekStart));
  if (weeks.length === 0) return 0;
  return weeks.reduce((n, w) => n + (totals.get(w)?.workouts ?? 0), 0) / weeks.length;
}
