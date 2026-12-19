// Reads a plan written as rows, the layout of the Excel template:
//
//   Exercise            | Sets × reps   | Notes
//   Upper body          |               |          ← a row with only a name is a day
//   Incline DB press    | 3x8-10        | low incline
//   Pull-ups            | 3 x AMRAP     |
//
// Rows above the header row (the one whose first cell says "Exercise") are ignored.
// Nothing is guessed: anything unclear comes back as a question for the user.

import { parseSetsReps } from './parse.js';
import { setPlan, supersetFromName } from './pyramid.js';

const text = (v) => (v === null || v === undefined ? '' : String(v).trim().replace(/\s+/g, ' '));
const MAX_NAME = 80;
const MAX_NOTE = 280;

/**
 * @param {unknown[][]} rows cell values, first three columns used
 * @returns {{
 *   days: {name:string, exercises:{row:number, name:string, sets:number|null, target:object|null, notes:string,
 *     steps:{min:number,max:number}[]|null, stepLoads:number[]|null, group:string|null}[]}[],
 *   issues: {row:number, level:'error'|'question', message:string}[] }}
 *   row numbers are 1-based, as Excel shows them
 */
export function readPlanRows(rows) {
  const issues = [];
  const days = [];
  let current = null;

  const headerIndex = rows.findIndex((r) => /^exercises?$/i.test(text(r?.[0])));
  const start = headerIndex >= 0 ? headerIndex + 1 : 0;

  for (let i = start; i < rows.length; i += 1) {
    const rowNo = i + 1;
    const [a, b, c] = [0, 1, 2].map((k) => text(rows[i]?.[k]));
    if (!a && !b && !c) continue;

    // A fourth cell saying "exercise" marks a row as an exercise even with nothing else on it (typed text uses this).
    if (a && !b && !c && rows[i]?.[3] !== 'exercise') {
      current = { name: a.slice(0, MAX_NAME), exercises: [] };
      days.push(current);
      continue;
    }

    if (!a) {
      issues.push({ row: rowNo, level: 'error', message: `Row ${rowNo}: there are sets or notes but no exercise name.` });
      continue;
    }

    if (!current) {
      current = { name: 'Day 1', exercises: [] };
      days.push(current);
      issues.push({ row: rowNo, level: 'question', message: 'The first exercises had no day name above them, so they are in "Day 1". Rename it if you like.' });
    }

    if (a.length > MAX_NAME) issues.push({ row: rowNo, level: 'error', message: `Row ${rowNo}: the exercise name is longer than ${MAX_NAME} characters.` });
    if (c.length > MAX_NOTE) issues.push({ row: rowNo, level: 'error', message: `Row ${rowNo}: the note is longer than ${MAX_NOTE} characters.` });

    const ss = supersetFromName(a);
    const name = (ss ? ss.name : a).slice(0, MAX_NAME);
    const steps = setPlan(b, c);
    const parsed = b ? parseSetsReps(b) : null;
    let target = parsed?.target ?? null;
    if (steps && (!target || target.kind !== 'reps')) {
      target = {
        kind: 'reps',
        min: Math.min(...steps.reps.map((r) => r.min)),
        max: Math.max(...steps.reps.map((r) => r.max)),
        perSide: false,
      };
    }
    // A single timed or distance entry ("Treadmill 15–20 minutes") is one set.
    const oneSet = !steps && !parsed?.sets && (target?.kind === 'time' || target?.kind === 'distance') ? 1 : null;
    const exercise = {
      row: rowNo,
      name,
      sets: steps ? steps.sets : parsed?.sets ?? oneSet,
      target,
      notes: c.slice(0, MAX_NOTE),
      steps: steps ? steps.reps : null,
      stepLoads: steps?.loads ?? null,
      group: ss ? ss.group : null,
    };
    const ask = (message) => issues.push({ row: rowNo, level: 'question', name: exercise.name, message });
    if (!b && !steps) {
      ask(`${exercise.name}: add sets and reps, like 3x10.`);
    } else if (exercise.sets && !exercise.target) {
      ask(`${exercise.name}: how many reps? It says "${b}", so the sets are filled in.`);
    } else if (exercise.sets === null) {
      ask(`${exercise.name}: how many sets? "${b}" has no set count.`);
    } else if (exercise.target?.kind === 'text') {
      ask(`${exercise.name}: "${b}" isn't reps, time or distance. Write it like 3x10, 3x45 s or 1x20 min.`);
    }
    current.exercises.push(exercise);
  }

  const kept = days.filter((d) => d.exercises.length > 0);
  if (kept.length === 0) issues.push({ row: 0, level: 'error', message: 'No exercises found. Add a day name, then its exercises underneath.' });
  return { days: kept, issues };
}
