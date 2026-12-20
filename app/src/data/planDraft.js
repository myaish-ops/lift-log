// A plan being made or edited, before it is saved. Pure functions, no database.
//
//   draft = { name, days: [{ name, exercises: [exercise] }] }
//   exercise = { name, libKey, kind, sets, target, steps, stepLoads, group, notes }
//
// Spreadsheet rows, typed text and the AI reader all become a draft; the editor
// changes a draft; saving a draft makes a new plan version.

import { readPlanRows } from '../domain/planRows.js';
import { parseSetsReps } from '../domain/parse.js';
import { stepsFromCell, formatSteps } from '../domain/pyramid.js';
import { inferKind, formatTarget } from '../domain/workout.js';
import { correctedName, matchExercise } from './library.js';

/** Library link and logging kind for a name: the library's when known, a guess otherwise. */
export function linkExercise(name, target, custom = []) {
  const lib = matchExercise(name, custom);
  const guessed = inferKind(name, target);
  // A time or distance target wins over the library's usual kind (a timed carry, say).
  const kind = target?.kind === 'time' || target?.kind === 'distance' ? guessed : lib?.kind ?? guessed;
  return { libKey: lib?.key ?? null, kind };
}

/** Rows in the template layout → a draft plus anything to ask about. */
export function draftFromRows(rows, custom = []) {
  const { days, issues } = readPlanRows(rows);
  const fixName = (e) => {
    const fixed = correctedName(e.name, custom);
    if (fixed) issues.push({ row: e.row, level: 'info', name: fixed, message: `Spelling fixed: "${e.name}" is now ${fixed}. Tap to change it back.` });
    return fixed ?? e.name;
  };
  return {
    draft: {
      days: days.map((d) => ({
        name: d.name,
        exercises: d.exercises.map((e) => ({
          name: fixName(e),
          ...linkExercise(e.name, e.target, custom),
          sets: e.sets,
          target: e.target,
          steps: e.steps,
          stepLoads: e.stepLoads,
          group: e.group,
          notes: e.notes,
          row: e.row,
        })),
      })),
    },
    issues,
  };
}

const DAY_WORDS = /^(day\s*\d+|week\s*\d+|mon(day)?|tue(s|sday)?|wed(nesday)?|thu(rs|rsday)?|fri(day)?|sat(urday)?|sun(day)?|upper|lower|push|pull|legs?|full body|rest)\b/i;
const SETS = String.raw`\d{1,2}\s*(?:x|×|\*|sets? of|sets? x|sets?)\s*`;
const SHOUTED = (line) => /[A-Z]{2}/.test(line) && line === line.toUpperCase() && !/\d\s*[x×]/i.test(line);
const AMOUNT = String.raw`(?:amrap|max reps|max|to failure|till failure|until failure|failure|\d+(?:[.,]\d+)?(?:\s*(?:-|–|to)\s*\d+(?:[.,]\d+)?)?(?:\s*(?:min|mins|minutes|sec|secs|seconds|s|metres|meters|m|km))?(?:\s*(?:each|per)\s+(?:side|leg|arm))?)`;
const STEPS = String.raw`\d{1,3}(?:\s*(?:→|->|,|\/)\s*\d{1,3}){2,}(?:\s*-\s*\d{1,3})?`;
// "4×8-6-5-5": a set count and three or more steps (a pyramid).
const COUNTED_STEPS = String.raw`\d{1,2}\s*(?:x|×|\*)\s*\d{1,3}(?:\s*[-–—]\s*\d{1,3}){2,}`;
// "3 sets" with no reps (asked about later).
const SETS_ONLY = String.raw`\d{1,2}\s*sets?`;
// "15–20 minutes", "45 s": one timed set.
const TIME_ONLY = String.raw`\d+(?:[.,]\d+)?(?:\s*(?:-|–|to)\s*\d+(?:[.,]\d+)?)?\s*(?:min|mins|minutes|sec|secs|seconds)`;
// The cell can follow a space, a dash or a colon: "Curl 3x10", "Curl – 3x10", "curl-3x10-12".
const CELL = new RegExp(String.raw`(?:^|[\s\-–—:])(${COUNTED_STEPS}|${SETS}${AMOUNT}|${STEPS}|${SETS_ONLY}|${TIME_ONLY})(?=\s|$|[,;|(]|·)`, 'i');

/**
 * Typed or pasted text → rows in the template layout, read on the phone.
 * One exercise per line: "Bench press 3x8-10 rest 2 min". A line with no
 * sets × reps that looks like a heading ("Monday – Upper", "Day 2:") starts a day.
 * Lines it can't place keep their words, so the questions screen can show them.
 */
const SUPERSET_LINE = /^(super\s?-?set|circuit|giant\s?set|tri-?set)\b\s*([A-H](?![a-z]))?\s*[:\-–]?\s*(.*)$/i;
const LETTERS = 'ABCDEFGH';

/** One exercise line → [name, cell, notes] or null when it has no sets × reps. */
function readExerciseLine(line) {
  const m = line.match(CELL);
  if (!m) return null;
  const at = m.index + m[0].indexOf(m[1]);
  const name = line.slice(0, at).replace(/[\s:–—-]+$/, '').trim();
  const rest = line.slice(at + m[1].length).replace(/^[\s,;|·–—-]+/, '').trim();
  return [name || line, m[1].trim(), rest || null];
}

/**
 * Typed or pasted text → rows in the template layout, read on the phone.
 * One exercise per line: "Bench press 3x8-10 rest 2 min". A line with no
 * sets × reps that looks like a heading ("Monday – Upper", "Day 2:") starts a day.
 * Supersets: "Superset:" (or "Circuit:") on its own line groups the exercises under it
 * until a blank line; "Curl 3x10 + Pushdown 3x12" on one line is a superset too;
 * "A1. Curl" / "A2. Pushdown" also works.
 * Lines it can't place keep their words, so the questions screen can show them.
 */
export function rowsFromText(text) {
  const rows = [['Exercise', 'Sets × reps', 'Notes']];
  let used = new Set(); // superset letters used in the current day
  let remap = new Map(); // a typed "A1." letter → the letter it gets, if A was already taken
  let group = null; // { letter, n } while inside a "Superset:" block
  const newDay = () => { used = new Set(); remap = new Map(); group = null; };
  const nextLetter = () => [...LETTERS].find((l) => !used.has(l)) ?? null;
  const startGroup = (wanted = null) => {
    const letter = wanted && !used.has(wanted) ? wanted : nextLetter();
    if (!letter) return null;
    used.add(letter);
    return { letter, n: 0 };
  };
  const pushExercise = (cells, g) => {
    const [name, cell, notes] = cells;
    if (g) { g.n += 1; rows.push([`${g.letter}${g.n}. ${name}`, cell, notes, 'exercise']); } else rows.push([name, cell, notes, 'exercise']);
  };

  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const line = raw.replace(/^[\s•*\-–·]+|\s+$/g, '').replace(/^\d+[.)]\s+/, '');
    if (!line) { group = null; continue; } // a blank line ends a superset block

    const ss = line.match(SUPERSET_LINE);
    if (ss) {
      group = startGroup(ss[2] ? ss[2].toUpperCase() : null);
      const restOfLine = ss[3].trim();
      if (restOfLine) {
        // "Superset: Curl 3x10 + Pushdown 3x12" (or with / between them) on one line.
        for (const part of restOfLine.split(/\s+[+/&]\s+|\s*,\s+(?=[A-Za-z])/)) {
          const cells = readExerciseLine(part.trim());
          if (cells) pushExercise(cells, group);
          else if (part.trim()) pushExercise([part.trim(), null, null], group);
        }
        group = null;
      }
      continue;
    }

    const headingish = /:$/.test(line) || /^#+\s/.test(line) || ((DAY_WORDS.test(line) || SHOUTED(line)) && !CELL.test(line));
    if (headingish) {
      rows.push([line.replace(/^#+\s*/, '').replace(/:$/, '').trim(), null, null, 'heading']);
      newDay();
      continue;
    }

    let line2 = line;
    const explicit = line.match(/^([A-Ha-h])(\d)\s*[.):\-–]?\s+/);
    if (explicit) {
      const typed = explicit[1].toUpperCase();
      if (!remap.has(typed)) {
        const letter = used.has(typed) ? nextLetter() : typed;
        if (letter) used.add(letter);
        remap.set(typed, letter ?? typed);
      }
      line2 = `${remap.get(typed)}${explicit[2]}. ${line.slice(explicit[0].length)}`;
    }

    // "Curl 3x10 + Pushdown 3x12": two or more exercises joined with + make a superset.
    const joined = explicit ? [line2] : line.split(/\s+\+\s+/);
    if (joined.length > 1 && joined.every((p) => readExerciseLine(p))) {
      const g = startGroup();
      for (const p of joined) pushExercise(readExerciseLine(p), g);
      continue;
    }

    const cells = readExerciseLine(line2);
    if (!cells) {
      // No sets × reps: an exercise we know (asked about later); otherwise decided below.
      if (explicit || matchExercise(line) || group) pushExercise([line2, null, null], explicit ? null : group);
      else rows.push([line, null, null, 'maybe']);
      continue;
    }
    pushExercise(cells, explicit ? null : group);
  }
  return tidyHeadings(rows);
}

/**
 * Settles lines that could be a day name or an exercise, so nothing typed is ever dropped:
 * a line followed by exercises is a day name; a line followed by nothing is an exercise
 * (to be given sets and reps). Two day names in a row ("DAY 4", "Shoulders and Core") join up.
 */
function tidyHeadings(rows) {
  const out = [rows[0]];
  const isExercise = (r) => r && r[3] === 'exercise';
  for (let i = 1; i < rows.length; i += 1) {
    const r = rows[i];
    if (r[3] === 'maybe') {
      let j = i + 1;
      while (rows[j] && rows[j][3] === 'maybe') j += 1;
      r[3] = isExercise(rows[j]) && j === i + 1 ? 'heading' : 'exercise';
      if (r[3] === 'exercise') { out.push([r[0], null, null, 'exercise']); continue; }
    }
    if (r[3] === 'heading') {
      const prev = out[out.length - 1];
      if (prev && prev[3] === 'heading') { prev[0] = `${prev[0]} – ${r[0]}`; continue; }
      out.push([r[0], null, null, 'heading']);
      continue;
    }
    out.push(r);
  }
  // The template reader treats a row with only a name (and no "exercise" mark) as a day.
  return out.map((r) => (r[3] === 'heading' ? [r[0], null, null] : r));
}

/** Text → draft, the same way a spreadsheet is read. */
export function draftFromText(text, custom = []) {
  return draftFromRows(rowsFromText(text), custom);
}

/**
 * Reads one sets × reps box in the editor: "3x8-10", "4 x 30 s", "10,8,8,6".
 * @returns {{ok:true, sets:number, target:object, steps:object[]|null} | {ok:false, error:string}}
 */
export function readCell(text) {
  const s = String(text ?? '').trim();
  if (!s) return { ok: false, error: 'Add sets and reps, like 3x8-10' };
  const steps = stepsFromCell(s);
  if (steps) {
    return {
      ok: true,
      sets: steps.length,
      steps,
      target: { kind: 'reps', min: Math.min(...steps.map((r) => r.min)), max: Math.max(...steps.map((r) => r.max)), perSide: false },
    };
  }
  const p = parseSetsReps(s);
  if (!p?.target || p.target.kind === 'text') return { ok: false, error: 'Write it like 3x8-10, 3x30 s or 10,8,8,6' };
  if (!p.sets) return { ok: false, error: `How many sets? For example 3x${s}` };
  return { ok: true, sets: p.sets, target: p.target, steps: null };
}

/** The text the editor shows in the sets × reps box. */
export function cellText(ex) {
  if (ex.steps?.length) return formatSteps(ex.steps).replace(/ → /g, ', ');
  if (ex.sets && !ex.target) return `${ex.sets}x`; // sets known, reps to add
  if (!ex.sets || !ex.target) return '';
  return formatTarget(ex.sets, ex.target).replace(' × ', 'x').replace(/–/g, '-');
}

/** Problems that stop a draft being saved, as short sentences. */
export function draftProblems(draft) {
  const out = [];
  if (!draft.name?.trim()) out.push('Give the plan a name.');
  if (!draft.days?.length) out.push('Add at least one day.');
  for (const [i, d] of (draft.days ?? []).entries()) {
    if (!d.name?.trim()) out.push(`Day ${i + 1} needs a name.`);
    if (!d.exercises.length) out.push(`${d.name || `Day ${i + 1}`} has no exercises.`);
    for (const e of d.exercises) {
      if (!e.name?.trim()) out.push(`An exercise on ${d.name || `day ${i + 1}`} has no name.`);
      else if (!e.sets || !e.target || e.target.kind === 'text') out.push(`${e.name} needs sets and reps.`);
    }
  }
  return out;
}

/**
 * Which sheet of a workbook holds the plan: "My plan" (the template's), else the first
 * sheet with an "Exercise" header, else the first sheet. Example sheets are skipped.
 * @param {{sheet:string, data:unknown[][]}[]} sheets
 */
export function pickPlanSheet(sheets) {
  if (!sheets?.length) return null;
  const named = sheets.find((s) => /^my plan$/i.test(String(s.sheet).trim()));
  if (named) return named;
  const usable = sheets.filter((s) => !/^example/i.test(String(s.sheet).trim()));
  const withHeader = usable.find((s) => s.data.some((r) => /^exercises?$/i.test(String(r?.[0] ?? '').trim())));
  return withHeader ?? usable[0] ?? sheets[0];
}

/** A CSV file → rows. Handles quoted cells with commas, quotes and line breaks. */
export function rowsFromCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  const s = String(text ?? '').replace(/^\uFEFF/, '');
  const sep = (s.split('\n')[0].match(/;/g)?.length ?? 0) > (s.split('\n')[0].match(/,/g)?.length ?? 0) ? ';' : ',';
  for (let i = 0; i < s.length; i += 1) {
    const ch = s[i];
    if (quoted) {
      if (ch === '"' && s[i + 1] === '"') { cell += '"'; i += 1; } else if (ch === '"') quoted = false; else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i += 1;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.map((r) => r.map((c) => (c.trim() === '' ? null : c.trim())));
}

/** The AI's answer → rows in the template layout, superset letters as "A1." prefixes. */
export function rowsFromAi(result) {
  const rows = [['Exercise', 'Sets × reps', 'Notes']];
  for (const day of result?.days ?? []) {
    rows.push([String(day.name ?? '').trim() || 'Day', null, null]);
    const counts = {};
    for (const ex of day.exercises ?? []) {
      const g = /^[A-H]$/i.test(ex.superset ?? '') ? ex.superset.toUpperCase() : null;
      const prefix = g ? `${g}${(counts[g] = (counts[g] ?? 0) + 1)}. ` : '';
      rows.push([`${prefix}${String(ex.name ?? '').trim()}`, ex.sets_reps || null, ex.notes || null, 'exercise']);
    }
  }
  return rows;
}


/**
 * Things worth a second look that don't stop saving: a superset letter on only one
 * exercise, or on exercises that aren't next to each other.
 */
export function draftWarnings(draft) {
  const out = [];
  for (const [i, d] of (draft.days ?? []).entries()) {
    const dayName = d.name || `Day ${i + 1}`;
    const seen = new Map();
    d.exercises.forEach((e, idx) => {
      if (!e.group) return;
      if (!seen.has(e.group)) seen.set(e.group, []);
      seen.get(e.group).push(idx);
    });
    for (const [letter, idxs] of seen) {
      if (idxs.length === 1) out.push(`${dayName}: superset ${letter} has only one exercise. Give another exercise the letter ${letter}, or set it to None.`);
      else if (idxs.some((x, k) => k > 0 && x !== idxs[k - 1] + 1)) out.push(`${dayName}: the superset ${letter} exercises aren't next to each other. Move them together so they're done back to back.`);
    }
  }
  return out;
}
