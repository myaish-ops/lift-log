// One short, true line for the Today screen, from the person's own workouts. The same line isn't
// shown twice within a month, the same kind of line doesn't come twice in a row, and with nothing
// real to say it says nothing.
import { addDays, dayOfWeek, weekStartOf } from './dates.js';
import { countedSets, compareLoad, isComparable } from './sets.js';
import { fmtWU } from './units.js';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const ORD = ['', '', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth', 'Tenth'];
export const REPEAT_AFTER = 30;

const daysBetween = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);
const topOf = (exposure, kind) => countedSets(exposure).reduce((best, s) => (!best || compareLoad(kind, s.loadKg ?? 0, best.loadKg ?? 0) > 0 || (compareLoad(kind, s.loadKg ?? 0, best.loadKg ?? 0) === 0 && s.reps > best.reps) ? s : best), null);

/**
 * Every line that is true today, best first.
 * @param {{ today: string, dates: string[], lifts: {name: string, key: string, kind: string, unit?: string, history: object[]}[], weekStart?: number }} o
 *   dates: local dates of finished workouts, any order. lifts: today's exercises with their past workouts, oldest first.
 * @returns {{ id: string, kind: string, text: string }[]}
 */
export function cheersFor({ today, dates, lifts, weekStart = 1 }) {
  const out = [];
  const add = (kind, key, ...texts) => out.push({ kind, id: `${kind}:${key}`, text: texts[Number(today.replaceAll('-', '')) % texts.length] });
  const past = [...new Set(dates)].filter((d) => d < today).sort();
  const n = dates.length;
  if (n === 0) return [{ kind: 'first', id: 'first:0', text: 'First one. No numbers to chase, just get a feel for it.' }];

  const gap = past.length ? daysBetween(past.at(-1), today) : 0;
  if (gap >= 6 && gap <= 60) add('back', past.at(-1), `${gap} days off. Start easy, then push.`, `Good to have you back after ${gap} days.`);

  for (const l of lifts) {
    if (l.kind !== 'weighted') continue;
    const h = l.history.filter(isComparable);
    if (h.length < 2) continue;
    const tops = h.map((e) => ({ date: e.date, ...topOf(e, l.kind) }));
    const [first, last] = [tops[0], tops.at(-1)];
    const best = tops.reduce((b, t) => (t.loadKg > b.loadKg || (t.loadKg === b.loadKg && t.reps > b.reps) ? t : b));
    const then = MONTHS[Number(first.date.slice(5, 7)) - 1];
    if (last.loadKg > first.loadKg && first.loadKg > 0 && first.date.slice(0, 7) !== today.slice(0, 7) && daysBetween(first.date, today) < 330) {
      add('grown', `${l.key}:${last.loadKg}`, `${l.name}: ${fmtWU(first.loadKg, l.unit)} in ${then}. ${fmtWU(last.loadKg, l.unit)} now.`, `You started ${l.name} at ${fmtWU(first.loadKg, l.unit)}. Look at you now, ${fmtWU(last.loadKg, l.unit)}.`);
    }
    const target = best.reps + 1;
    const need = target - last.reps;
    if (last.loadKg === best.loadKg && need >= 1 && need <= 2 && best.loadKg > 0) {
      add('near', `${l.key}:${best.loadKg}x${target}`, `${fmtWU(best.loadKg, l.unit)} × ${target} on ${l.name} would be your best yet.`, `One good set of ${l.name} away from a new best.`);
    }
    if (h.length >= 3) {
      const [a, b, c] = tops.slice(-3);
      const up = (x, y) => y.loadKg > x.loadKg || (y.loadKg === x.loadKg && y.reps > x.reps);
      if (up(a, b) && up(b, c)) add('run', `${l.key}:${c.date}`, `${l.name} has gone up two times running. Make it three?`);
    }
  }

  const wd = dayOfWeek(today);
  let run = 1;
  while (past.includes(addDays(today, -7 * run))) run += 1;
  if (run >= 3) add('weekday', `${wd}:${run}`, `${ORD[run] ?? `${run}th`} ${DAYS[wd]} in a row. Keep it going.`);

  const weeks = new Set(past.map((d) => weekStartOf(d, weekStart)));
  let streak = 0;
  for (let w = addDays(weekStartOf(today, weekStart), -7); weeks.has(w); w = addDays(w, -7)) streak += 1;
  if (streak >= 3) add('streak', streak, `${streak} weeks without missing one. This makes ${streak + 1}.`, `You've trained every week for ${streak} weeks.`);

  const next = n + 1;
  if (next % 10 === 0 || next === 5) add('count', next, `This is workout number ${next}.`, `Workout ${next}. Not bad at all.`);
  const month = past.filter((d) => d.slice(0, 7) === today.slice(0, 7)).length;
  if (month >= 6) add('month', `${today.slice(0, 7)}:${month}`, `${month} workouts this month already.`);
  return out;
}

/**
 * Today's line: the one already picked today, or a new one.
 * @param {{ id: string, kind: string, text: string }[]} options
 * @param {{ shown?: Record<string, string>, today?: {date: string, for: string, id: string, kind: string, text: string}|null, lastKind?: string }} memory
 * @param {string} dayId the plan day on screen: another day gets its own line
 * @returns {{ line: object|null, memory: object|null }} memory is null when nothing needs saving
 */
export function pickCheer(options, memory, today, dayId) {
  const m = memory ?? {};
  if (m.today?.date === today && m.today.for === dayId) return { line: m.today, memory: null };
  const fresh = Object.fromEntries(Object.entries(m.shown ?? {}).filter(([, d]) => d <= today && daysBetween(d, today) < REPEAT_AFTER));
  const open = options.filter((o) => !fresh[o.id]);
  // The same kind of line waits a week.
  const recent = m.today && daysBetween(m.today.date, today) < 7 ? m.lastKind : null;
  const line = open.find((o) => o.kind !== recent) ?? null;
  if (!line) return { line: null, memory: null };
  return { line, memory: { shown: { ...fresh, [line.id]: today }, today: { ...line, date: today, for: dayId }, lastKind: line.kind } };
}
