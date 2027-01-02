// Which workout Today shows. A plan whose days are all named after weekdays ("Monday – Upper") follows
// the calendar, and a missed day is asked about once, then offered on a free day until the week ends.
// Any other plan just carries on in order.
import { addDays, dayOfWeek, weekStartOf } from './dates.js';
import { nextDayPosition } from './workout.js';

const FULL = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
export const WEEKDAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const SHORT = /^(sun|mon|tues?|wed|thu(?:rs?)?|fri|sat)\b/;

/** The weekday a day is named after (0 = Sunday), or null for none or more than one. */
export function weekdayOf(name) {
  const text = String(name ?? '').trim().toLowerCase();
  const full = [...new Set(text.match(/\b(sun|mon|tues|wednes|thurs|fri|satur)day\b/g) ?? [])];
  if (full.length) return full.length === 1 ? FULL.indexOf(full[0]) : null;
  const short = text.match(SHORT)?.[1];
  return short ? FULL.findIndex((d) => d.startsWith(short.slice(0, 3))) : null;
}

/** Weekday → plan day, when every day has a weekday of its own; otherwise null. */
export function weekdayPlan(days) {
  const map = new Map();
  for (const d of days) {
    const wd = weekdayOf(d.name);
    if (wd === null || map.has(wd)) return null;
    map.set(wd, d);
  }
  return map.size ? map : null;
}

/**
 * Is this plan day already done in the week of `date`? Then doing it again is either extra, or next week's done early.
 * @returns {number|null} its weekday, or null when there is nothing to ask
 */
export function repeatedDay({ planId, days, sessions, date, weekStart = 1, position }) {
  if (!weekdayPlan(days)) return null;
  const from = weekStartOf(date, weekStart);
  const wd = weekdayOf(days[position].name);
  const again = sessions.some((s) => s.planId === planId && !s.extra && s.localDate >= from && s.localDate < addDays(from, 7)
    && (weekdayOf(s.dayName) ?? weekdayOf(days[s.dayPosition]?.name)) === wd);
  return again ? wd : null;
}

/**
 * @param {{ planId: string, days: {name: string, position: number}[], planFrom: string,
 *   sessions: {planId: string|null, dayName: string, dayPosition: number|null, localDate: string}[],
 *   today: string, weekStart?: number, answers?: {planId: string, later?: string, dropped?: string}|null }} o
 *   planFrom: the date the plan was made. sessions: finished ones, newest first.
 *   answers.later / dropped: missed days before this date were put off / let go.
 * @returns {{ byWeekday: boolean, position: number, isToday: boolean, freeDay: boolean, doneToday: boolean,
 *   ask: 'missed'|'open'|null, missed: {position: number, weekday: number, date: string}[], donePositions: number[] }}
 *   position: the day to show when nothing is asked. ask 'missed': on a training day; 'open': on a free one.
 */
export function todaysDay({ planId, days, planFrom, sessions, today, weekStart = 1, answers = null }) {
  const mine = sessions.filter((s) => s.planId === planId && s.localDate <= today);
  const inOrder = nextDayPosition(days.length, (mine.find((s) => !s.extra) ?? mine[0])?.dayPosition ?? null);
  const map = weekdayPlan(days);
  if (!map) return { byWeekday: false, position: inOrder, isToday: false, freeDay: false, doneToday: false, ask: null, missed: [], donePositions: [] };

  const from = weekStartOf(today, weekStart);
  // By the name it was logged under, so changing the plan's order during the week mixes nothing up.
  const dayOf = (s) => weekdayOf(s.dayName) ?? weekdayOf(days[s.dayPosition]?.name);
  // Extra ones don't stand in for next week's.
  const times = (wd, a, b) => mine.filter((s) => !s.extra && s.localDate >= a && s.localDate < b && dayOf(s) === wd).length;
  const lastWeek = (wd) => times(wd, addDays(from, -7), from);
  // Done twice last week: the second was this week's, done early.
  const done = (wd) => times(wd, from, addDays(from, 7)) > 0 || lastWeek(wd) > 1;

  const wdToday = dayOfWeek(today);
  const doneToday = mine[0]?.localDate === today;
  const due = map.has(wdToday) && !done(wdToday);

  const missed = [];
  for (let d = from; d < today; d = addDays(d, 1)) {
    const wd = dayOfWeek(d);
    if (!map.has(wd) || done(wd) || d < planFrom) continue;
    if (sessions.some((s) => s.localDate === d && s.planId !== planId)) continue; // trained with another plan
    missed.push({ position: map.get(wd).position, weekday: wd, date: d });
  }

  // What's next when today's is done or there is none: the coming day that isn't done yet.
  const coming = () => {
    for (let i = 1; i <= 14; i += 1) {
      const d = addDays(today, i);
      const wd = dayOfWeek(d);
      if (!map.has(wd)) continue;
      const nextWeek = d >= addDays(from, 7);
      if (nextWeek ? times(wd, from, addDays(from, 7)) < 2 : !done(wd)) return map.get(wd).position;
    }
    return inOrder;
  };
  let position;
  if (due && !doneToday) position = map.get(wdToday).position;
  else if (doneToday && !done(weekdayOf(days[inOrder].name))) position = inOrder;
  else position = coming();

  const said = answers?.planId === planId ? answers : null;
  const open = missed.filter((m) => !(said?.dropped && m.date < said.dropped));
  const freeDay = !due && !doneToday;
  let ask = null;
  let list = [];
  if (!doneToday && open.length) {
    list = freeDay ? open : open.filter((m) => !(said?.later && m.date < said.later));
    if (list.length) ask = freeDay ? 'open' : 'missed';
  }
  return {
    byWeekday: true, position, isToday: due && !doneToday, freeDay, doneToday, ask,
    missed: ask ? list : open,
    donePositions: [...map].filter(([wd]) => done(wd)).map(([, d]) => d.position),
  };
}
