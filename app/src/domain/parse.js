// Parsing of what people type: numbers, rep targets and rest times.
// Used by the logger and by the Excel import, so both accept the same text.

const DASH = /\s*(?:-|–|—|to)\s*/i;

/**
 * A number typed by a person. Accepts a comma or a dot as the decimal mark.
 * @param {unknown} value
 * @returns {number|null} null when empty or not a number
 */
export function parseNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;
  const s = value.trim().replace(/\s+/g, '');
  if (s === '') return null;
  if (!/^-?\d+(?:[.,]\d+)?$/.test(s)) return null;
  return Number(s.replace(',', '.'));
}

function range(text) {
  const parts = text.split(DASH).filter(Boolean);
  if (parts.length < 1 || parts.length > 2) return null;
  const nums = parts.map((p) => parseNumber(p));
  if (nums.some((n) => n === null || n < 0)) return null;
  const [a, b = a] = nums;
  return { min: Math.min(a, b), max: Math.max(a, b) };
}

/**
 * A target as written in a plan: '10', '8-10', '8–10', 'AMRAP',
 * '10 each leg', '30-40 m', '45 s', '15-20 min'. Anything else is kept as free text.
 * Time targets are always in seconds.
 * @param {unknown} input
 * @returns {{kind:'reps',min:number,max:number,perSide:boolean}
 *   | {kind:'amrap'}
 *   | {kind:'distance',min:number,max:number}
 *   | {kind:'time',min:number,max:number}
 *   | {kind:'text',text:string}
 *   | null}
 */
export function parseTarget(input) {
  if (typeof input === 'number') input = String(input);
  if (typeof input !== 'string') return null;
  const raw = input.trim().replace(/\s+/g, ' ');
  if (raw === '') return null;
  const s = raw.toLowerCase();

  if (/^(amrap|max|max reps|failure|to failure|till failure|until failure)$/.test(s)) return { kind: 'amrap' };

  const perSide = s.match(/^(.+?)\s*(?:each (?:leg|side|arm)|per (?:leg|side|arm)|\/\s*(?:leg|side|arm))$/);
  if (perSide) {
    const r = range(perSide[1]);
    if (r && Number.isInteger(r.min) && Number.isInteger(r.max)) return { kind: 'reps', ...r, perSide: true };
  }

  const dist = s.match(/^(.+?)\s*(m|metres|meters)$/);
  if (dist) {
    const r = range(dist[1]);
    if (r) return { kind: 'distance', ...r };
  }

  const time = s.match(/^(.+?)\s*(s|sec|secs|seconds)$/);
  if (time) {
    const r = range(time[1]);
    if (r) return { kind: 'time', ...r };
  }

  const minutes = s.match(/^(.+?)\s*(min|mins|minute|minutes)$/);
  if (minutes) {
    const r = range(minutes[1]);
    if (r) return { kind: 'time', min: r.min * 60, max: r.max * 60 };
  }

  const reps = s.match(/^(.+?)\s*(?:reps?)?$/);
  if (reps) {
    const r = range(reps[1]);
    if (r && Number.isInteger(r.min) && Number.isInteger(r.max) && r.max > 0) {
      return { kind: 'reps', ...r, perSide: false };
    }
  }

  return { kind: 'text', text: raw };
}

/**
 * Sets and target written together, the way people write plans:
 * '3x8-10', '3 × 10', '4*6', '3 sets of 12', '2x10 each leg', '3 x AMRAP', '2x30-40 m'.
 * A bare target ('8-10') comes back with sets = null, so the import can ask.
 * @param {unknown} input
 * @returns {{sets:number|null, target: ReturnType<typeof parseTarget>} | null}
 */
export function parseSetsReps(input) {
  if (typeof input === 'number') return { sets: null, target: parseTarget(input) };
  if (typeof input !== 'string') return null;
  const s = input.trim().replace(/\s+/g, ' ');
  if (s === '') return null;
  // "3 sets" with no reps: the set count is known, the target isn't.
  const setsOnly = s.match(/^(\d{1,2})\s*sets?$/i);
  if (setsOnly && Number(setsOnly[1]) >= 1 && Number(setsOnly[1]) <= 20) return { sets: Number(setsOnly[1]), target: null };
  const m = s.match(/^(\d{1,2})\s*(?:x|×|\*|sets? of|sets? x|sets?)\s*(.+)$/i);
  if (m) {
    const sets = Number(m[1]);
    const target = parseTarget(m[2]);
    if (sets >= 1 && sets <= 20 && target) return { sets, target };
  }
  return { sets: null, target: parseTarget(s) };
}

/**
 * Rest time: '2:00', '90', '90s', '90 sec'.
 * @returns {number|null} seconds
 */
export function parseRest(input) {
  if (typeof input === 'number') return Number.isInteger(input) && input >= 0 ? input : null;
  if (typeof input !== 'string') return null;
  const s = input.trim().toLowerCase();
  if (s === '') return null;
  const mmss = s.match(/^(\d{1,2}):([0-5]\d)$/);
  if (mmss) return Number(mmss[1]) * 60 + Number(mmss[2]);
  const secs = s.match(/^(\d{1,4})\s*(?:s|sec|secs|seconds)?$/);
  if (secs) return Number(secs[1]);
  return null;
}
