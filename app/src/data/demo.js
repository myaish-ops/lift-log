// The sample workouts: ten weeks on a five-day plan, ending yesterday, so today's workout is waiting.
// Loaded only in sample mode (see lib/demo.js), into its own database.
import { db, newId, setMeta, timeZone } from './db.js';
import { starterDraft } from './starters.js';
import { savePlan, loadActivePlan } from './plans.js';
import { LIBRARY, historyKey } from './library.js';
import { WEIGHT_PREFIX } from './syncCore.js';
import { addDays, localDateOf, weekStartOf } from '../domain/dates.js';

const WEEKS = 10;
const DAYS = ['Monday – Push (chest + shoulders)', 'Tuesday – Pull (back + biceps)', 'Wednesday – Legs (quads + calves)', 'Thursday – Upper (chest + back)', 'Friday – Lower (glutes + hamstrings)'];
// Starting weight in kg. Anything not listed starts from its equipment.
const START = {
  'barbell-bench-press': 60, 'seated-dumbbell-shoulder-press': 16, 'incline-dumbbell-press': 20, 'cable-lateral-raise': 5, 'triceps-pushdown': 20,
  'overhead-rope-triceps-extension': 17.5, 'pull-up': 0, 'barbell-row': 50, 'seated-cable-row': 45, 'face-pull': 17.5, 'ez-bar-curl': 25, 'hammer-curl': 12.5,
  'barbell-squat': 80, 'romanian-deadlift': 70, 'leg-press': 120, 'lying-leg-curl': 35, 'standing-calf-raise': 60, 'hanging-knee-raise': 0,
  'incline-barbell-press': 50, 'lat-pulldown': 50, 'pec-deck': 35, 'chest-supported-machine-row': 40, 'dumbbell-lateral-raise': 7.5, 'cable-curl': 20, 'rope-triceps-pushdown': 20,
  'hack-squat': 70, 'hip-thrust': 80, 'walking-lunge': 12.5, 'seated-leg-curl': 40, 'seated-calf-raise': 30, 'kneeling-cable-crunch': 30,
};
const STALLED = 'seated-dumbbell-shoulder-press'; // stuck for the last month, to show that notice
const EQUIPMENT = new Map(LIBRARY.map((x) => [x.key, x.equipment]));
// The same "random" numbers every time, so the sample looks the same on every phone.
function dice(seed) { let s = seed; return () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; }; }

/** One lift's sets in week w: reps climb through the range, then the weight goes up. */
function setsFor(ex, w, roll) {
  const range = ex.target?.kind === 'reps' ? ex.target : { min: 6, max: 14 };
  const span = Math.max(2, range.max - range.min + 1);
  const week = ex.libKey === STALLED ? Math.min(w, 5) : w;
  const body = ex.kind === 'bodyweight';
  const pace = span > 3 ? 1.5 : 1; // about how many reps a week
  const total = Math.floor(week * pace);
  const ups = body ? 0 : Math.floor(total / span);
  const top = body ? Math.min(range.max, range.min + 1 + Math.floor(week * 0.6)) : range.min + (total % span);
  const step = EQUIPMENT.get(ex.libKey) === 'barbell' && START[ex.libKey] >= 60 ? 5 : 2.5;
  return Array.from({ length: ex.sets }, (_, i) => ({
    loadKg: body ? 0 : (START[ex.libKey] ?? 20) + ups * step,
    reps: Math.max(1, Math.max(range.min - 1, top - (i > 1 ? 1 : 0)) - (roll() < 0.12 ? 1 : 0)),
  }));
}

export async function seedDemo() {
  if ((await db.plans.count()) > 0) return;
  const draft = starterDraft('ppl-upper-lower-5');
  draft.name = 'Sample plan';
  draft.days.forEach((d, i) => { d.name = DAYS[i]; });
  const { planId } = await savePlan(draft);
  const plan = await loadActivePlan();
  const today = localDateOf(new Date(), timeZone());
  const first = addDays(weekStartOf(today, 1), -7 * WEEKS);
  const made = `${addDays(first, -1)}T12:00:00.000Z`;
  const roll = dice(2027);
  const sessions = [];
  const exercises = [];
  const sets = [];
  const missed = new Set(['3:4', '7:2']); // two workouts skipped along the way
  for (let w = 0; w <= WEEKS; w += 1) {
    for (const day of plan.days) {
      const date = addDays(first, w * 7 + day.position);
      if (date >= today || missed.has(`${w}:${day.position}`)) continue;
      const start = new Date(`${date}T18:${String(10 + Math.floor(roll() * 30)).padStart(2, '0')}:00`);
      const id = newId();
      const lightDay = w === 5 && day.position === 2;
      sessions.push({
        id, planId, planVersionId: plan.version.id, planDayId: day.id, dayPosition: day.position, planName: plan.name, dayName: day.name, localDate: date, timeZone: timeZone(),
        startedAt: start.toISOString(), endedAt: new Date(start.getTime() + (52 + Math.floor(roll() * 24)) * 60_000).toISOString(), status: 'completed', lightDay, notes: '',
        feel: lightDay ? 'easy' : ['good', 'good', 'easy', 'tough'][Math.floor(roll() * 4)],
      });
      day.exercises.forEach((ex, i) => {
        const seId = newId();
        exercises.push({
          id: seId, sessionId: id, position: i, slotId: ex.slotId, exerciseKey: ex.exerciseKey, libKey: ex.libKey, name: ex.name, kind: ex.kind, targetSets: ex.sets, target: ex.target,
          steps: null, stepLoads: null, group: ex.group, notes: ex.notes, swappedFrom: null,
        });
        setsFor(ex, w, roll).forEach((s, k) => sets.push({
          id: newId(), sessionExerciseId: seId, sessionId: id, position: k, kind: 'working', loadKg: lightDay && s.loadKg ? Math.round((s.loadKg * 0.7) / 2.5) * 2.5 : s.loadKg, reps: s.reps,
          distanceM: null, durationS: null, completed: true, completedAt: new Date(start.getTime() + (i * 8 + k * 2) * 60_000).toISOString(),
        }));
      });
    }
  }
  const notes = { 'lat-pulldown': 'Pad on 4, wide bar', 'leg-press': 'Seat 3, feet high', 'pec-deck': 'Seat 5', 'hack-squat': 'Feet narrow, shoulder pads low', 'chest-supported-machine-row': 'Seat 4, straight grip' };
  await db.transaction('rw', db.sessions, db.sessionExercises, db.sets, db.plans, db.meta, async () => {
    await db.sessions.bulkAdd(sessions);
    await db.sessionExercises.bulkAdd(exercises);
    await db.sets.bulkAdd(sets);
    await db.plans.update(planId, { createdAt: made, updatedAt: made });
    for (const [k, v] of Object.entries({
      workoutView: 'focus', focusHint: true, barKg: 20, ezBarKg: 10,
      exerciseNotes: Object.fromEntries(plan.days.flatMap((d) => d.exercises).filter((e) => notes[e.libKey]).map((e) => [historyKey(e), notes[e.libKey]])),
    })) await setMeta(k, v);
    for (let w = 0; w <= WEEKS; w += 1) {
      const date = addDays(first, w * 7);
      if (date <= today) await setMeta(`${WEIGHT_PREFIX}${date}`, { kg: Math.round((78.4 - w * 0.32 + (w % 3) * 0.2) * 10) / 10 });
    }
  });
}
