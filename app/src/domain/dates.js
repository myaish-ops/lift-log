// Calendar helpers. Every date in Lift Log is a local calendar date string
// ('YYYY-MM-DD') in the user's own time zone. Instants (timestamps) are only
// turned into dates here, so the UTC bug in the old app cannot come back.

const DAY_MS = 86_400_000;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The local calendar date of an instant in a time zone.
 * A session that starts at 00:30 in Colombo belongs to that day, not the previous one.
 * @param {Date|number|string} instant
 * @param {string} timeZone IANA name, e.g. 'Asia/Colombo'
 * @returns {string} 'YYYY-MM-DD'
 */
export function localDateOf(instant, timeZone) {
  const d = instant instanceof Date ? instant : new Date(instant);
  if (Number.isNaN(d.getTime())) throw new RangeError('Invalid instant');
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(d);
  const get = (type) => parts.find((p) => p.type === type).value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** @param {string} date 'YYYY-MM-DD' */
export function assertDate(date) {
  if (typeof date !== 'string' || !ISO_DATE.test(date)) throw new RangeError(`Not a date: ${date}`);
  const ms = Date.parse(`${date}T00:00:00Z`);
  if (Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 10) !== date) {
    throw new RangeError(`Not a real date: ${date}`);
  }
  return ms;
}

/** Day of week, 0 = Sunday … 6 = Saturday. */
export function dayOfWeek(date) {
  return new Date(assertDate(date)).getUTCDay();
}

/** Adds whole days to a date string. */
export function addDays(date, days) {
  return new Date(assertDate(date) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Whole days from a to b (b − a). */
export function daysBetween(a, b) {
  return Math.round((assertDate(b) - assertDate(a)) / DAY_MS);
}

/**
 * First day of the week containing `date`.
 * @param {string} date
 * @param {number} weekStart 0 = Sunday, 1 = Monday (default) … 6 = Saturday
 */
export function weekStartOf(date, weekStart = 1) {
  if (!Number.isInteger(weekStart) || weekStart < 0 || weekStart > 6) {
    throw new RangeError('weekStart must be 0–6');
  }
  const back = (dayOfWeek(date) - weekStart + 7) % 7;
  return addDays(date, -back);
}

/** 'YYYY-MM' month key. */
export function monthOf(date) {
  assertDate(date);
  return date.slice(0, 7);
}

/** "2026-01" → "2025-12" */
export function prevMonth(month) {
  const [y, m] = month.split('-').map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** "2026-12" → "December" */
export const monthName = (month) => MONTHS[Number(month.slice(5, 7)) - 1] ?? '';
