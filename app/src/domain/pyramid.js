// Pyramids and other set-by-set targets.
//
//   In the sets × reps cell:  "10,8,8,6"  "10/8/8/6"  "10→8→8→6"  "12-10-8-6"  "12→10→8→6-8"
//   In the notes:             "Pyramid 10→8→8→6, add weight each set (e.g. 65→70→72.5→75 kg)"
//
// Each step can be a single number or a small range ("6-8"). Loads after "e.g."
// are suggestions for the first time only; after that, last time's numbers lead.

import { parseNumber } from './parse.js';
import { stepWeight, toKg } from './units.js';

const ARROW = /\s*(?:→|->|>|,|\/|;)\s*/;
const STEP = /^(\d{1,3})(?:\s*(?:-|–|—|to)\s*(\d{1,3}))?$/i;

function readSteps(text, sep = ARROW) {
  const parts = text.split(sep).map((p) => p.trim()).filter(Boolean);
  if (parts.length < 2 || parts.length > 12) return null;
  const steps = [];
  for (const p of parts) {
    const m = p.match(STEP);
    if (!m) return null;
    const a = Number(m[1]);
    const b = m[2] ? Number(m[2]) : a;
    if (a < 1 || b < 1 || a > 100 || b > 100) return null;
    steps.push({ min: Math.min(a, b), max: Math.max(a, b) });
  }
  return steps;
}

/**
 * Set-by-set reps written in the sets × reps cell, or null.
 * A plain dash between two numbers ("8-10") is a range, never a two-set pyramid;
 * dashes count as steps only with three or more numbers ("12-10-8-6").
 */
export function stepsFromCell(cell) {
  let s = String(cell ?? '').trim();
  if (!s) return null;
  // "4×8-6-5-5": a set count in front of three or more steps is the same pyramid.
  const counted = s.match(/^(\d{1,2})\s*[x×*]\s*(\d{1,3}(?:\s*[-–—,/→]\s*\d{1,3}){2,})$/i);
  if (counted) s = counted[2];
  const arrowed = readSteps(s);
  if (arrowed) return arrowed;
  const dashed = s.split(/\s*[-–—]\s*/);
  if (counted && dashed.length >= 3 && dashed.every((d) => /^\d{1,3}$/.test(d))) {
    return dashed.map((d) => ({ min: Number(d), max: Number(d) }));
  }
  if (dashed.length >= 3 && dashed.every((d) => /^\d{1,3}$/.test(d))) {
    return dashed.map((d) => ({ min: Number(d), max: Number(d) }));
  }
  return null;
}

/**
 * Set-by-set reps (and suggested loads) written in a note, or null.
 * Looks for "pyramid" followed by arrowed steps; loads come from "e.g. 65→70→72.5→75 kg".
 */
export function stepsFromNotes(notes) {
  const s = String(notes ?? '');
  const m = s.match(/pyramid\s*:?\s*([\d\s→\->/–]+\d)/i);
  if (!m) return null;
  const reps = readSteps(m[1].replace(/\s+/g, ''));
  if (!reps) return null;
  let loads = null;
  const l = s.match(/e\.?g\.?\s*([\d.,\s→\->/]+\d)\s*(kg|lbs?|pounds?)\b/i);
  if (l) {
    const nums = l[1].split(/\s*(?:→|->|>|\/)\s*/).map((x) => parseNumber(x.trim()));
    if (nums.length === reps.length && nums.every((n) => n !== null && n >= 0)) loads = /^kg/i.test(l[2]) ? nums : nums.map((n) => toKg(n, 'lb'));
  }
  return { reps, loads };
}

/**
 * The set-by-set plan for one exercise, from its cell and notes.
 * @returns {{sets:number, reps:{min:number,max:number}[], loads:number[]|null} | null}
 */
export function setPlan(cell, notes) {
  const fromCell = stepsFromCell(cell);
  if (fromCell) return { sets: fromCell.length, reps: fromCell, loads: null };
  const fromNotes = stepsFromNotes(notes);
  if (fromNotes) return { sets: fromNotes.reps.length, ...fromNotes };
  return null;
}

/** "10 · 8 · 8 · 6–8" for showing under the exercise name. */
export function formatSteps(reps) {
  return reps.map((r) => (r.min === r.max ? String(r.min) : `${r.min}–${r.max}`)).join(' → ');
}

/**
 * What to aim for on one pyramid set, given that set last time.
 * More reps at the same weight until the top of the step, then more weight.
 */
export function stepHint(step, lastSet, { kind = 'weighted', unit = 'kg' } = {}) {
  if (!lastSet || lastSet.reps === null || lastSet.reps === undefined) return null;
  const load = lastSet.loadKg ?? 0;
  if (lastSet.reps >= step.max) {
    const next = stepWeight(load, unit, kind === 'assisted' ? -1 : 1);
    return { loadKg: next, reps: step.min, up: true };
  }
  return { loadKg: load, reps: lastSet.reps + 1, up: false };
}

/**
 * Superset label at the start of a name: "A1. Bench press", "A2) Row", "B1 - Curl".
 * @returns {{group:string, order:number, name:string} | null}
 */
export function supersetFromName(name) {
  const m = String(name ?? '').match(/^\s*([A-Ha-h])([1-9])\s*[.):\-–]?\s+(.+)$/);
  if (!m) return null;
  return { group: m[1].toUpperCase(), order: Number(m[2]), name: m[3].trim() };
}
