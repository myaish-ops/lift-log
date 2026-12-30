// Reads workout history exported from Strong, Hevy or any sheet with one row per set.
// Pure: rows in, workouts out. Weights come back in the file's own unit.
import { parseNumber } from './parse.js';

const norm = (h) => String(h ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

const COLUMNS = {
  date: /^(date|start_time|start|started|workout_date|datetime|date_time|session_date|date_and_time)$/,
  end: /^(end_time|end|ended|finished)$/,
  workout: /^(workout_name|title|workout|routine|day|session|session_name|workout_title)$/,
  length: /^(duration|duration_sec|workout_duration|duration_min)$/,
  exercise: /^(exercise_name|exercise_title|exercise|movement|lift|exercises)$/,
  type: /^(set_type|type)$/,
  order: /^(set_order|set_index|set|set_no|set_number|set_nr)$/,
  weight: /^(weight|load)(_.*)?$|^(kg|kgs|lb|lbs)$/,
  weightUnit: /^weight_unit$/,
  reps: /^(reps?|repetitions|no_of_reps)$/,
  sets: /^(sets|no_of_sets|number_of_sets)$/,
  distance: /^distance(_.*)?$|^(metres|meters|km|miles)$/,
  distanceUnit: /^distance_unit$/,
  seconds: /^(seconds|duration_seconds|time_seconds|secs)$/,
  minutes: /^(minutes|mins)$/,
  done: /^(done|completed)$/,
  light: /^light_day$/,
};

function findColumns(header) {
  const cols = {};
  header.forEach((h, i) => {
    const n = norm(h);
    if (!n) return;
    // The unit columns first: "weight_unit" also looks like a weight.
    for (const key of ['weightUnit', 'distanceUnit', ...Object.keys(COLUMNS)]) {
      if (cols[key] === undefined && COLUMNS[key].test(n) && !(key !== 'weightUnit' && n === 'weight_unit') && !(key !== 'distanceUnit' && n === 'distance_unit')) { cols[key] = i; break; }
    }
  });
  return cols;
}

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

function clock(text) {
  const m = String(text ?? '').match(/(\d{1,2}):(\d{2})(?::\d{2})?\s*([ap])?\.?m?\.?/i);
  if (!m) return null;
  let h = Number(m[1]);
  if (m[3]) h = (h % 12) + (/p/i.test(m[3]) ? 12 : 0);
  return h < 24 && Number(m[2]) < 60 ? [h, Number(m[2])] : null;
}

/** The two numbers of a 03/04/2026 date, for working out which comes first. */
const slashParts = (v) => { const m = String(v ?? '').trim().match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})\b/); return m ? m.slice(1).map(Number) : null; };

/** @returns {{ date: string, time: [number, number] | null } | null} */
export function readDate(value, order = 'dmy') {
  let y; let m; let d; let time = null;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    [y, m, d] = [value.getUTCFullYear(), value.getUTCMonth() + 1, value.getUTCDate()];
    if (value.getUTCHours() || value.getUTCMinutes()) time = [value.getUTCHours(), value.getUTCMinutes()];
  } else {
    const t = String(value ?? '').trim();
    let x;
    if (/^\d{4}-\d{2}-\d{2}T.*(Z|[+-]\d{2}:?\d{2})$/.test(t)) {
      const at = new Date(t);
      if (Number.isNaN(at.getTime())) return null;
      [y, m, d, time] = [at.getFullYear(), at.getMonth() + 1, at.getDate(), [at.getHours(), at.getMinutes()]];
    } else if ((x = t.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/))) [y, m, d] = x.slice(1).map(Number);
    else if ((x = slashParts(t))) [d, m, y] = order === 'mdy' ? [x[1], x[0], x[2]] : x;
    else if ((x = t.match(/^(\d{1,2})\s+([a-z]{3})[a-z]*\.?,?\s+(\d{4})/i))) [d, m, y] = [Number(x[1]), MONTHS[x[2].toLowerCase()], Number(x[3])];
    else if ((x = t.match(/^([a-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})/i))) [m, d, y] = [MONTHS[x[1].toLowerCase()], Number(x[2]), Number(x[3])];
    else return null;
    time ??= clock(t);
  }
  if (y < 100) y += 2000;
  const real = new Date(Date.UTC(y, m - 1, d));
  if (!m || y < 1990 || real.getUTCMonth() !== m - 1 || real.getUTCDate() !== d) return null;
  return { date: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`, time };
}

/** "1h 5m", "01:02:00", "3600" (seconds) → minutes */
function lengthMinutes(value, isMinutes) {
  const t = String(value ?? '').trim();
  if (!t) return null;
  let m = t.match(/^(\d{1,2}):(\d{2}):(\d{2})$/);
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  m = t.match(/^(?:(\d+)\s*h\w*)?\s*(?:(\d+)\s*m\w*)?\s*(?:\d+\s*s\w*)?$/i);
  if (m && (m[1] || m[2])) return Number(m[1] ?? 0) * 60 + Number(m[2] ?? 0);
  const n = parseNumber(t);
  return n === null ? null : Math.round(isMinutes ? n : n / 60);
}

const setKind = (type, order) => {
  const t = `${type ?? ''}`.toLowerCase();
  if (/warm/.test(t) || /^w$/i.test(String(order ?? ''))) return 'warmup';
  if (/drop/.test(t) || /^d$/i.test(String(order ?? ''))) return 'drop';
  return 'working';
};

const LIMIT = 60_000;

/**
 * @param {any[][]} rows the sheet, header included
 * @param {{ unit?: 'kg'|'lb', order?: 'dmy'|'mdy', today: string }} o answers to the two questions a file can leave open
 */
export function readHistory(rows, { unit, order, today }) {
  const at = rows.findIndex((r) => { const c = findColumns(r ?? []); return c.date !== undefined && c.exercise !== undefined && (c.reps !== undefined || c.seconds !== undefined || c.minutes !== undefined); });
  if (at < 0 || at > 20) {
    return { ok: false, error: 'We need a sheet with one row per set, and columns called Date, Exercise, Weight and Reps.' };
  }
  const header = rows[at].map(norm);
  const c = findColumns(rows[at]);
  const body = rows.slice(at + 1).filter((r) => r?.some((v) => v !== null && v !== undefined && v !== ''));
  if (body.length === 0) return { ok: false, error: 'That file has headings but no workouts in it.' };
  if (body.length > LIMIT) return { ok: false, error: `That file has over ${LIMIT.toLocaleString('en-GB')} rows. Split it by year and bring one part at a time.` };
  const source = header.includes('exercise_title') && header.includes('set_index') ? 'hevy' : header.includes('set_order') && header.includes('exercise_name') ? 'strong' : 'sheet';
  const get = (r, k) => (c[k] === undefined ? null : r[c[k]] ?? null);

  // Which unit, and which way round 03/04 is: from the file when it says, otherwise asked.
  const weightHead = header[c.weight] ?? '';
  const inHead = /(^|_)lbs?($|_)|pound/.test(weightHead) ? 'lb' : /(^|_)kgs?($|_)|kilo/.test(weightHead) ? 'kg' : null;
  const rowUnit = (r) => { const u = String(get(r, 'weightUnit') ?? '').toLowerCase(); return /lb|pound/.test(u) ? 'lb' : /kg|kilo/.test(u) ? 'kg' : null; };
  const hasWeights = body.some((r) => (parseNumber(get(r, 'weight')) ?? 0) > 0);
  const needsUnit = hasWeights && !inHead && !body.every((r) => rowUnit(r) || !((parseNumber(get(r, 'weight')) ?? 0) > 0));
  const slashes = body.map((r) => slashParts(get(r, 'date'))).filter(Boolean);
  const known = slashes.some((p) => p[0] > 12) ? 'dmy' : slashes.some((p) => p[1] > 12) ? 'mdy' : null;
  const needsOrder = slashes.length > 0 && !known;
  const dateOrder = known ?? order ?? 'dmy';
  const defaultUnit = inHead ?? unit ?? 'kg';

  const byWorkout = new Map();
  let skipped = 0;
  for (const r of body) {
    const orderCell = get(r, 'order');
    const when = readDate(get(r, 'date'), dateOrder);
    const name = String(get(r, 'exercise') ?? '').trim().slice(0, 80);
    if (/^(rest timer|note)$/i.test(String(orderCell ?? ''))) continue;
    if (!when || !name || when.date > today || /^(no|false|0)$/i.test(String(get(r, 'done') ?? ''))) { skipped += 1; continue; }
    const weight = parseNumber(get(r, 'weight'));
    const reps = parseNumber(get(r, 'reps'));
    let seconds = parseNumber(get(r, 'seconds')) ?? 0;
    if (!seconds && c.minutes !== undefined) seconds = (parseNumber(get(r, 'minutes')) ?? 0) * 60;
    const dHead = `${header[c.distance] ?? ''} ${get(r, 'distanceUnit') ?? ''}`.toLowerCase();
    const dist = (parseNumber(get(r, 'distance')) ?? 0) * (/mile|\bmi\b/.test(dHead) ? 1609.344 : /km|kilom/.test(dHead) ? 1000 : 1);
    const set = {
      kind: setKind(get(r, 'type'), orderCell),
      load: weight !== null && weight > 0 && weight < 3000 ? weight : null,
      unit: rowUnit(r) ?? defaultUnit,
      reps: reps !== null && reps >= 1 && reps <= 1000 ? Math.round(reps) : null,
      durationS: seconds > 0 && seconds < 86_400 ? Math.round(seconds) : null,
      distanceM: dist > 0 && dist < 1_000_000 ? Math.round(dist) : null,
    };
    if (set.reps === null && set.durationS === null && set.distanceM === null) { skipped += 1; continue; }
    const title = String(get(r, 'workout') ?? '').trim().slice(0, 80) || 'Workout';
    const key = `${when.date}|${when.time?.join(':') ?? ''}|${title}`;
    let w = byWorkout.get(key);
    if (!w) {
      const end = readDate(get(r, 'end'), dateOrder);
      const mins = end?.time && when.time ? (Date.parse(`${end.date}T00:00Z`) - Date.parse(`${when.date}T00:00Z`)) / 60000 + (end.time[0] - when.time[0]) * 60 + end.time[1] - when.time[1] : lengthMinutes(get(r, 'length'), header[c.length] === 'duration_min');
      w = { key, date: when.date, time: when.time, name: title, minutes: mins > 0 && mins <= 24 * 60 ? mins : null, light: /^yes|true$/i.test(String(get(r, 'light') ?? '')), exercises: new Map() };
      byWorkout.set(key, w);
    }
    if (!w.exercises.has(name)) w.exercises.set(name, []);
    const times = c.sets !== undefined && c.order === undefined ? Math.min(20, Math.max(1, Math.round(parseNumber(get(r, 'sets')) ?? 1))) : 1;
    for (let i = 0; i < times; i += 1) w.exercises.get(name).push({ ...set });
  }
  const workouts = [...byWorkout.values()].map((w) => ({ ...w, exercises: [...w.exercises].map(([name, sets]) => ({ name, sets })) })).sort((a, b) => (a.key < b.key ? -1 : 1));
  if (workouts.length === 0) return { ok: false, error: 'We couldn’t read any finished sets in that file. Check that the dates and reps are filled in.' };
  return { ok: true, source, needsUnit, needsOrder, workouts, skipped, names: countNames(workouts) };
}

function countNames(workouts) {
  const n = new Map();
  for (const w of workouts) for (const e of w.exercises) n.set(e.name, (n.get(e.name) ?? 0) + 1);
  return [...n].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
}

/** How an exercise is logged, judging by its sets. */
export function kindFromSets(sets, name = '', libKind = null) {
  if (sets.some((s) => s.reps !== null)) {
    if (['weighted', 'bodyweight', 'assisted'].includes(libKind)) return libKind;
    if (/assisted/i.test(name)) return 'assisted';
    return sets.some((s) => s.load !== null) ? 'weighted' : 'bodyweight';
  }
  if (libKind === 'time' && sets.some((s) => s.durationS !== null)) return 'time';
  return sets.some((s) => s.distanceM !== null) ? 'distance' : 'time';
}
