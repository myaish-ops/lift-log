// Workout sessions: start, log sets, finish. Every call writes straight to the device.
import { db, getMeta, newId, timeZone, setMeta } from './db.js';
import { localDateOf } from '../domain/dates.js';
import { exerciseKey, reorder, targetFromSets } from '../domain/workout.js';
import { loadPlan, planToDraft, savePlan } from './plans.js';
import { countOnce } from '../lib/count.js';
import { countedSets } from '../domain/sets.js';
import { historyKey } from './library.js';
import { groupKeys } from './progress.js';

const nowIso = () => new Date().toISOString();

/** Starts a session for a plan day, copying the plan's names and targets so later plan edits never change it. */
export async function startSession(plan, day, { date = null, extra = false } = {}) {
  const sessionId = newId();
  const startedAt = date ? await lateStart(date) : nowIso();
  let open = null;
  await db.transaction('rw', db.sessions, db.sessionExercises, db.sets, db.meta, async () => {
    // One workout at a time: a double tap opens the one just started.
    open = await db.sessions.where('status').equals(date ? 'late' : 'in_progress').first() ?? null;
    if (open) return;
    if (!date) await setMeta('rest', null);
    await db.sessions.add({
      id: sessionId,
      planId: plan?.id ?? null,
      planVersionId: plan?.version.id ?? null,
      planDayId: day?.id ?? null,
      dayPosition: day?.position ?? null,
      planName: plan?.name ?? '',
      dayName: day?.name ?? 'Workout',
      localDate: date ?? localDateOf(new Date(), timeZone()),
      timeZone: timeZone(),
      startedAt,
      endedAt: null,
      status: date ? 'late' : 'in_progress',
      lightDay: false,
      notes: '',
      ...(extra ? { extra: true } : {}), // the same day again in one week, on top: next week's is still to do
    });
    for (const [i, ex] of (day?.exercises ?? []).entries()) {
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

/** Midday on a past date, or just after the last workout already on that date, so the order stays right. */
async function lateStart(date) {
  const noon = new Date(`${date}T12:00:00`).getTime();
  const same = (await db.sessions.where('localDate').equals(date).toArray()).map((s) => Date.parse(s.endedAt ?? s.startedAt));
  return new Date(Math.max(noon, ...same.map((t) => t + 60_000))).toISOString();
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
  // No rest timer when correcting a finished workout, or when Finish was tapped just after the tick.
  await db.transaction('rw', db.sessions, db.sets, db.meta, async () => {
    const session = await db.sessions.get((await db.sets.get(id))?.sessionId ?? '');
    if (session?.status === 'in_progress') await setMeta('rest', { endAt: Date.now() + restSeconds * 1000, totalS: restSeconds });
  });
}

/** Whether any working set is ticked: asked of the saved data, which can be a moment ahead of the screen. */
export const anySetDone = async (sessionId) => (await db.sets.where('sessionId').equals(sessionId).filter((s) => s.completed && s.kind === 'working').count()) > 0;

export const uncompleteSet = (id) => db.sets.update(id, { completed: false, completedAt: null });

export async function finishSession(id) {
  const s = await db.sessions.get(id);
  // A missed workout added later has no length: nobody timed it.
  if (s?.status === 'late') { await db.sessions.update(id, { status: 'completed', endedAt: null }); return; }
  await db.sessions.update(id, { status: 'completed', endedAt: nowIso() });
  await setMeta('rest', null);
  if ((await db.sessions.where('status').equals('completed').count()) === 1) countOnce('first_workout').catch(() => {});
}

export async function discardSession(id) {
  const late = (await db.sessions.get(id))?.status === 'late';
  await db.transaction('rw', db.sessions, db.sessionExercises, db.sets, async () => {
    await db.sets.where('sessionId').equals(id).delete();
    await db.sessionExercises.where('sessionId').equals(id).delete();
    await db.sessions.delete(id);
  });
  if (!late) await setMeta('rest', null);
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

/** A workout that isn't from a plan can have any name. */
export async function nameSession(id, name) {
  await db.sessions.where('id').equals(id).filter((s) => !s.planId).modify({ dayName: name.trim().slice(0, 60) || 'Workout' });
}

export async function completedSessions() {
  const list = await db.sessions.where('status').equals('completed').toArray();
  return list.sort((a, b) => (b.startedAt > a.startedAt ? 1 : -1));
}

export async function inProgressSession() {
  const list = await db.sessions.where('status').equals('in_progress').toArray();
  return list.sort((a, b) => (b.startedAt > a.startedAt ? 1 : -1))[0] ?? null;
}

/** A missed workout someone started adding and hasn't finished. */
export const lateSession = async () => (await db.sessions.where('status').equals('late').first()) ?? null;

/**
 * Every completed time an exercise was done, oldest first, in the shape the calculation engine reads.
 * @param {string} key exercise key
 * @param {{excludeSessionId?: string, includeSessionId?: string, before?: string}} [opts] before: only workouts started earlier
 */
/** Past workouts of this exercise: give the exercise (or its history key). */
export async function exposuresFor(exOrKey, opts = {}) {
  const key = typeof exOrKey === 'string' ? exOrKey : historyKey(exOrKey);
  // "Same as…" links: exercises you've said are the same lift share one history.
  const keys = groupKeys(key, (await getMeta('exerciseLinks')) ?? {});
  const rows = (await db.sessionExercises.where('historyKey').anyOf(keys).toArray()).filter((se) => se.sessionId !== opts.excludeSessionId);
  // Read in two goes, not one per workout: imported history can be hundreds of workouts long.
  const [sessions, allSets] = await Promise.all([
    db.sessions.bulkGet(rows.map((se) => se.sessionId)),
    db.sets.where('sessionExerciseId').anyOf(rows.map((se) => se.id)).toArray(),
  ]);
  const setsOf = new Map();
  for (const x of allSets) { if (!setsOf.has(x.sessionExerciseId)) setsOf.set(x.sessionExerciseId, []); setsOf.get(x.sessionExerciseId).push(x); }
  const out = [];
  rows.forEach((se, i) => {
    const session = sessions[i];
    if (!session || (session.status !== 'completed' && se.sessionId !== opts.includeSessionId)) return;
    if (opts.before && session.startedAt >= opts.before) return;
    out.push({
      sessionId: session.id,
      date: session.localDate,
      startedAt: session.startedAt,
      lightDay: session.lightDay,
      kind: se.kind,
      target: se.target,
      sets: (setsOf.get(se.id) ?? []).sort((a, b) => a.position - b.position),
    });
  });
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

/** Adds an exercise to this workout only, at the end, with as many sets as last time (or three). */
export async function addExercise(sessionId, exercise) {
  const id = newId();
  const last = (await exposuresFor({ name: exercise.name, libKey: exercise.key ?? null }, { excludeSessionId: sessionId })).at(-1);
  // A run or a match is one go; a lift starts with three sets.
  const oneGo = (exercise.kind === 'time' || exercise.kind === 'distance') && !exercise.primary?.length;
  const n = Math.min(8, Math.max(1, last ? countedSets(last).length : oneGo ? 1 : 3));
  await db.transaction('rw', db.sessionExercises, db.sets, async () => {
    const there = await db.sessionExercises.where('sessionId').equals(sessionId).toArray();
    await db.sessionExercises.add({
      id, sessionId, position: Math.max(-1, ...there.map((x) => x.position)) + 1, slotId: null,
      exerciseKey: exerciseKey(exercise.name), libKey: exercise.key ?? null, name: exercise.name, kind: exercise.kind,
      targetSets: null, target: null, steps: null, stepLoads: null, group: null, notes: '', swappedFrom: null, added: 'new',
    });
    for (let i = 0; i < n; i += 1) await db.sets.add(blankSet(id, sessionId, i, 'working'));
  });
  return id;
}

/** Moves an exercise (with its superset) up, down or to the end of this workout. */
export async function moveExercise(sessionId, id, where) {
  await db.transaction('rw', db.sessionExercises, async () => {
    const list = (await db.sessionExercises.where('sessionId').equals(sessionId).toArray()).sort((a, b) => a.position - b.position);
    const next = reorder(list, id, where);
    for (const [i, x] of next.entries()) if (x.position !== i) await db.sessionExercises.update(x.id, { position: i });
  });
}

/** Skipping keeps the exercise in the workout, folded away, with any sets already done. */
export const setSkipped = (id, skipped) => db.sessionExercises.update(id, { skipped });

/** Takes an added exercise back out, sets and all. */
export async function removeExercise(id) {
  await db.transaction('rw', db.sessionExercises, db.sets, async () => {
    await db.sets.where('sessionExerciseId').equals(id).delete();
    await db.sessionExercises.delete(id);
  });
}

/** "Just today" for the exercises added to a workout: stop asking. */
export async function keepOutOfPlan(sessionId) {
  await db.sessionExercises.where('sessionId').equals(sessionId).filter((x) => x.added === 'new').modify({ added: 'today' });
}

/** Adds an extra exercise to the day it was done on, as a new version of the plan. */
export async function addToPlan(session, sessionExercise, sets) {
  // Marked first, so a double tap adds it once; put back if it can't be added.
  const claimed = await db.sessionExercises.where('id').equals(sessionExercise.id).filter((x) => x.added === 'new').modify({ added: 'plan' });
  if (!claimed) return;
  try { await putInPlan(session, sessionExercise, sets); } catch (e) { await db.sessionExercises.update(sessionExercise.id, { added: 'new' }); throw e; }
}

async function putInPlan(session, sessionExercise, sets) {
  const plan = await loadPlan(session.planId);
  if (!plan) throw new Error('That plan no longer exists.');
  const draft = planToDraft(plan);
  const day = (draft.days[session.dayPosition]?.name === session.dayName ? draft.days[session.dayPosition] : null)
    ?? draft.days.find((d) => d.name === session.dayName) ?? draft.days[session.dayPosition];
  if (!day) throw new Error('That day is no longer in the plan.');
  day.exercises.push({
    name: sessionExercise.name, libKey: sessionExercise.libKey, kind: sessionExercise.kind, sets: Math.max(1, sets.length),
    target: targetFromSets(sessionExercise.kind, sets), steps: null, stepLoads: null, group: null, notes: '',
  });
  await savePlan(draft, { planId: plan.id, source: 'editor' });
}
