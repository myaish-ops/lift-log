import { db, newId, getMeta, setMeta, askToPersist } from './db.js';
import { readPlanRows } from '../domain/planRows.js';
import { exerciseKey, inferKind } from '../domain/workout.js';
import plan2027 from './examples/plan-2027.json';

export const EXAMPLE_PLANS = [
  { id: 'plan-2027', name: '2027 programme', blurb: '5 days: upper, lower, pull, push, lower', rows: plan2027 },
];

/**
 * Saves a plan read from rows (the spreadsheet layout) as version 1 and makes it active.
 * @returns {Promise<string>} the plan id
 */
export async function createPlanFromRows(name, rows, source = 'example') {
  const { days, issues } = readPlanRows(rows);
  if (issues.some((i) => i.level === 'error') || days.length === 0) {
    throw new Error(issues.map((i) => i.message).join(' ') || 'No days found.');
  }
  const planId = newId();
  const versionId = newId();
  const now = new Date().toISOString();
  await db.transaction('rw', db.plans, db.planVersions, db.planDays, db.planExercises, db.meta, async () => {
    await db.plans.add({ id: planId, name, createdAt: now, updatedAt: now });
    await db.planVersions.add({ id: versionId, planId, versionNo: 1, source, createdAt: now });
    for (const [d, day] of days.entries()) {
      const dayId = newId();
      await db.planDays.add({ id: dayId, versionId, position: d, name: day.name });
      for (const [e, ex] of day.exercises.entries()) {
        await db.planExercises.add({
          id: newId(),
          dayId,
          position: e,
          slotId: newId(),
          name: ex.name,
          exerciseKey: exerciseKey(ex.name),
          kind: inferKind(ex.name, ex.target),
          sets: ex.sets ?? 1,
          target: ex.target,
          notes: ex.notes,
        });
      }
    }
    await setMeta('activePlanId', planId);
  });
  askToPersist();
  return planId;
}

/** The active plan with its latest version's days and exercises, or null. */
export async function loadActivePlan() {
  const planId = await getMeta('activePlanId');
  if (!planId) return null;
  const plan = await db.plans.get(planId);
  if (!plan) return null;
  const versions = await db.planVersions.where('planId').equals(planId).toArray();
  const version = versions.sort((a, b) => b.versionNo - a.versionNo)[0];
  const days = (await db.planDays.where('versionId').equals(version.id).toArray()).sort((a, b) => a.position - b.position);
  for (const day of days) {
    day.exercises = (await db.planExercises.where('dayId').equals(day.id).toArray()).sort((a, b) => a.position - b.position);
  }
  return { ...plan, version, days };
}
