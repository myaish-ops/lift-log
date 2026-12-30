// Workout sessions: start, log sets, finish. Every call writes straight to the device.
import { db, getMeta, newId, timeZone, setMeta } from './db.js';
import { localDateOf } from '../domain/dates.js';
import { exerciseKey } from '../domain/workout.js';
import { historyKey } from './library.js';
import { groupKeys } from './progress.js';

const nowIso = () => new Date().toISOString();

/** Starts a session for a plan day, copying the plan's names and targets so later plan edits never change it. */
export async function startSession(plan, day) {
  const sessionId = newId();
  const startedAt = nowIso();
  let open = null;
  await db.transaction('rw', db.sessions, db.sessionExercises, db.sets, db.meta, async () => {
    // One workout at a time: a double tap opens the one just started.
    open = await db.sessions.where('status').equals('in_progress').first() ?? null;
    if (open) return;
    await setMeta('rest', null);
    await db.sessions.add({
      id: sessionId,
      planId: plan.id,
      planVersionId: plan.version.id,
      planDayId: day.id,
      dayPosition: day.position,
      planName: plan.name,
      dayName: day.name,
      localDate: localDateOf(new Date(), timeZone()),
      timeZone: timeZone(),
      startedAt,
      endedAt: null,
      status: 'in_progress',
      lightDay: false,
      notes: '',
    });
    for (const [i, ex] of day.exercises.entries()) {
      const seId = newId();
      await db.sessionExercises.add({
        id: seId,
        sessionId,
        position: i,
        slotId: ex.slotId,
        exerciseKey: ex.exerciseKey,
        libKey: ex.libKey ?? null,
        name: ex.name,
        kind: ex.kind,
        targetSets: ex.sets,
        target: ex.target,
        steps: ex.steps ?? null,
        stepLoads: ex.stepLoads ?? null,
        group: ex.group ?? null,
        notes: ex.notes,
        swappedFrom: null,
      });
      for (let s = 0; s < ex.sets; s += 1) {
        await db.sets.add(blankSet(seId, sessionId, s, 'working'));
      }
    }
  });
  return open?.id ?? sessionId;
}

function blankSet(sessionExerciseId, sessionId, position, kind) {
  return {
    id: newId(),
    sessionExerciseId,
    sessionId,
    position,
    kind,
    loadKg: null,
    reps: null,
    distanceM: null,
    durationS: null,
    completed: false,
    completedAt: null,
  };
}

export async function addSet(sessionExercise, kind = 'working') {
  const sets = await db.sets.where('sessionExerciseId').equals(sessionExercise.id).toArray();
  // A warm-up goes after the other warm-ups and before the first real set.
  const warm = sets.filter((s) => s.kind === 'warmup').map((s) => s.position);
  const others = sets.filter((s) => s.kind !== 'warmup').map((s) => s.position);
  const firstReal = others.length ? Math.min(...others) : 0;
  const lastWarm = warm.filter((p) => p < firstReal);
  const position = kind === 'warmup'
    ? (lastWarm.length ? (Math.max(...lastWarm) + firstReal) / 2 : firstReal - 1)
    : Math.max(-1, ...sets.map((s) => s.position)) + 1;
  await db.sets.add(blankSet(sessionExercise.id, sessionExercise.sessionId, position, kind));
}

/** Adds filled-in warm-up sets, lightest first, above the working sets. */
export async function addWarmups(sessionExercise, list) {
  await db.transaction('rw', db.sets, async () => {
    const sets = await db.sets.where('sessionExerciseId').equals(sessionExercise.id).toArray();
    if (sets.some((s) => s.kind === 'warmup')) return; // a double tap
    const first = Math.min(0, ...sets.map((s) => s.position)) - list.length;
    await db.sets.bulkAdd(list.map((w, i) => ({ ...blankSet(sessionExercise.id, sessionExercise.sessionId, first + i, 'warmup'), loadKg: w.loadKg, reps: w.reps })));
  });
}

export const updateSet = (id, changes) => db.sets.update(id, changes);
export const removeSet = (id) => db.sets.delete(id);

export async function completeSet(id, values, restSeconds) {
  await db.sets.update(id, { ...values, completed: true, completedAt: nowIso() });
  if (!(restSeconds > 0)) return;
  // No rest timer when correcting a finished workout.
  const session = await db.sessions.get((await db.sets.get(id))?.sessionId ?? '');
  if (session?.status === 'in_progress') await setMeta('rest', { endAt: Date.now() + restSeconds * 1000, totalS: restSeconds });
}

export const uncompleteSet = (id) => db.sets.update(id, { completed: false, completedAt: null });

export async function finishSession(id) {
  await db.sessions.update(id, { status: 'completed', endedAt: nowIso() });
  await setMeta('rest', null);
}

export async function discardSession(id) {
  await db.transaction('rw', db.sessions, db.sessionExercises, db.sets, async () => {
    await db.sets.where('sessionId').equals(id).delete();
    await db.sessionExercises.where('sessionId').equals(id).delete();
    await db.sessions.delete(id);
  });
  await setMeta('rest', null);
}

export const setLightDay = (id, lightDay) => db.sessions.update(id, { lightDay });
/** How the session felt: 'easy', 'good', 'tough', or null to clear. */
export const setFeel = (id, feel) => db.sessions.update(id, { feel });

/** One session with its exercises and their sets, in order. */
export async function loadSession(id) {
  const session = await db.sessions.get(id);
  if (!session) return null;
  const exercises = (await db.sessionExercises.where('sessionId').equals(id).toArray()).sort((a, b) => a.position - b.position);
  const sets = await db.sets.where('sessionId').equals(id).toArray();
  for (const ex of exercises) {
    ex.sets = sets.filter((s) => s.sessionExerciseId === ex.id).sort((a, b) => a.position - b.position);
  }
  return { ...session, exercises };
}

export async function completedSessions() {
  const list = await db.sessions.where('status').equals('completed').toArray();
  return list.sort((a, b) => (b.startedAt > a.startedAt ? 1 : -1));
}

export async function inProgressSession() {
  const list = await db.sessions.where('status').equals('in_progress').toArray();
  return list.sort((a, b) => (b.startedAt > a.startedAt ? 1 : -1))[0] ?? null;
}

/**
 * Every completed time an exercise was done, oldest first, in the shape the calculation engine reads.
 * @param {string} key exercise key
 * @param {{excludeSessionId?: string, includeSessionId?: string}} [opts]
 */
/** Past workouts of this exercise: give the exercise (or its history key). */
export async function exposuresFor(exOrKey, opts = {}) {
  const key = typeof exOrKey === 'string' ? exOrKey : historyKey(exOrKey);
  // "Same as…" links: exercises you've said are the same lift share one history.
  const keys = groupKeys(key, (await getMeta('exerciseLinks')) ?? {});
  const rows = await db.sessionExercises.where('historyKey').anyOf(keys).toArray();
  const out = [];
  for (const se of rows) {
    if (se.sessionId === opts.excludeSessionId) continue;
    const session = await db.sessions.get(se.sessionId);
    if (!session) continue;
    if (session.status !== 'completed' && se.sessionId !== opts.includeSessionId) continue;
    const sets = (await db.sets.where('sessionExerciseId').equals(se.id).toArray()).sort((a, b) => a.position - b.position);
    out.push({
      sessionId: session.id,
      date: session.localDate,
      startedAt: session.startedAt,
      lightDay: session.lightDay,
      kind: se.kind,
      target: se.target,
      sets,
    });
  }
  return out.sort((a, b) => (a.startedAt < b.startedAt ? -1 : 1));
}

/**
 * Swaps an exercise in this workout only (the plan stays as it is). The sets log
 * to the exercise actually done, so its history and records are the ones that grow.
 * Values typed but not ticked are cleared when the way of logging changes.
 */
export async function swapExercise(sessionExerciseId, exercise) {
  const se = await db.sessionExercises.get(sessionExerciseId);
  if (!se) return;
  await db.transaction('rw', db.sessionExercises, db.sets, async () => {
    await db.sessionExercises.update(se.id, {
      name: exercise.name,
      exerciseKey: exerciseKey(exercise.name),
      libKey: exercise.key ?? null,
      kind: exercise.kind,
      swappedFrom: se.swappedFrom ?? se.name,
      // A pyramid belongs to the planned lift; the new one keeps the overall target.
      steps: null,
      stepLoads: null,
    });
    if (exercise.kind !== se.kind) {
      const open = await db.sets.where('sessionExerciseId').equals(se.id).filter((x) => !x.completed).toArray();
      for (const x of open) await db.sets.update(x.id, { loadKg: null, reps: null, durationS: null, distanceM: null });
    }
  });
}
