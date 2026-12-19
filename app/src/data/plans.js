// Plans on the device: save a draft as a new plan or a new version, list, load, switch, rename, delete.
// Editing never changes a past version: sessions keep pointing at the version they used.
import { db, newId, getMeta, setMeta, askToPersist } from './db.js';
import { draftFromRows, draftProblems } from './planDraft.js';
import { exerciseKey } from '../domain/workout.js';
import plan2027 from './examples/plan-2027.json';

export const EXAMPLE_PLANS = [
  { id: 'plan-2027', name: '2027 programme', blurb: '5 days: upper, lower, pull, push, lower', rows: plan2027 },
];

/**
 * Saves a draft. Without planId it makes a new plan (version 1) and makes it active;
 * with planId it adds the next version of that plan.
 * @returns {Promise<{planId:string, versionId:string}>}
 */
export async function savePlan(draft, { planId = null, source = 'editor' } = {}) {
  const problems = draftProblems(draft);
  if (problems.length) throw new Error(problems.join(' '));
  const now = new Date().toISOString();
  const versionId = newId();
  let id = planId;
  await db.transaction('rw', db.plans, db.planVersions, db.planDays, db.planExercises, db.meta, async () => {
    let versionNo = 1;
    if (id) {
      const plan = await db.plans.get(id);
      if (!plan) throw new Error('That plan no longer exists.');
      const versions = await db.planVersions.where('planId').equals(id).toArray();
      versionNo = Math.max(0, ...versions.map((v) => v.versionNo)) + 1;
      await db.plans.update(id, { name: draft.name.trim(), updatedAt: now });
    } else {
      id = newId();
      await db.plans.add({ id, name: draft.name.trim(), createdAt: now, updatedAt: now });
      await setMeta('activePlanId', id);
    }
    await db.planVersions.add({ id: versionId, planId: id, versionNo, source, createdAt: now });
    for (const [d, day] of draft.days.entries()) {
      const dayId = newId();
      await db.planDays.add({ id: dayId, versionId, position: d, name: day.name.trim() });
      for (const [e, ex] of day.exercises.entries()) {
        await db.planExercises.add({
          id: newId(),
          dayId,
          position: e,
          slotId: ex.slotId ?? newId(),
          name: ex.name.trim(),
          exerciseKey: exerciseKey(ex.name),
          libKey: ex.libKey ?? null,
          kind: ex.kind,
          sets: ex.sets,
          target: ex.target,
          steps: ex.steps ?? null,
          stepLoads: ex.stepLoads ?? null,
          group: ex.group ?? null,
          notes: ex.notes ?? '',
        });
      }
    }
  });
  askToPersist();
  return { planId: id, versionId };
}

/** Saves spreadsheet-layout rows (an example, or a template file with no questions left) as a new plan. */
export async function createPlanFromRows(name, rows, source = 'example') {
  const custom = await db.exercises.toArray();
  const { draft, issues } = draftFromRows(rows, custom);
  if (issues.some((i) => i.level === 'error')) throw new Error(issues.map((i) => i.message).join(' '));
  return (await savePlan({ ...draft, name }, { source })).planId;
}

async function latestVersion(planId) {
  const versions = await db.planVersions.where('planId').equals(planId).toArray();
  return versions.sort((a, b) => b.versionNo - a.versionNo)[0] ?? null;
}

/** A plan with one version's days and exercises (the latest unless versionId is given), or null. */
export async function loadPlan(planId, versionId = null) {
  const plan = await db.plans.get(planId);
  if (!plan) return null;
  const version = versionId ? await db.planVersions.get(versionId) : await latestVersion(planId);
  if (!version) return null;
  const days = (await db.planDays.where('versionId').equals(version.id).toArray()).sort((a, b) => a.position - b.position);
  for (const day of days) {
    day.exercises = (await db.planExercises.where('dayId').equals(day.id).toArray()).sort((a, b) => a.position - b.position);
  }
  return { ...plan, version, days };
}

export async function loadActivePlan() {
  const planId = await getMeta('activePlanId');
  return planId ? loadPlan(planId) : null;
}

/** Every plan, newest change first, with its day count and version number. */
export async function listPlans() {
  const activeId = await getMeta('activePlanId');
  const plans = await db.plans.toArray();
  const out = [];
  for (const p of plans) {
    const version = await latestVersion(p.id);
    const dayCount = version ? await db.planDays.where('versionId').equals(version.id).count() : 0;
    out.push({ ...p, versionNo: version?.versionNo ?? 0, dayCount, active: p.id === activeId });
  }
  return out.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
}

export async function versionsOf(planId) {
  const versions = await db.planVersions.where('planId').equals(planId).toArray();
  return versions.sort((a, b) => b.versionNo - a.versionNo);
}

export const setActivePlan = (planId) => setMeta('activePlanId', planId);

/** A loaded plan as a draft for the editor (ids dropped, slot ids kept so history lines up). */
export function planToDraft(plan) {
  return {
    name: plan.name,
    days: plan.days.map((d) => ({
      name: d.name,
      exercises: d.exercises.map((e) => ({
        slotId: e.slotId,
        name: e.name,
        libKey: e.libKey ?? null,
        kind: e.kind,
        sets: e.sets,
        target: e.target,
        steps: e.steps ?? null,
        stepLoads: e.stepLoads ?? null,
        group: e.group ?? null,
        notes: e.notes ?? '',
      })),
    })),
  };
}

/**
 * Deletes a plan and all its versions. Workouts already logged stay in History,
 * because each session keeps its own copy of names and targets.
 */
export async function deletePlan(planId) {
  await db.transaction('rw', db.plans, db.planVersions, db.planDays, db.planExercises, db.meta, async () => {
    const versions = await db.planVersions.where('planId').equals(planId).toArray();
    for (const v of versions) {
      const days = await db.planDays.where('versionId').equals(v.id).toArray();
      for (const d of days) await db.planExercises.where('dayId').equals(d.id).delete();
      await db.planDays.where('versionId').equals(v.id).delete();
    }
    await db.planVersions.where('planId').equals(planId).delete();
    await db.plans.delete(planId);
    if ((await getMeta('activePlanId')) === planId) {
      const next = (await db.plans.toArray()).sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))[0];
      await setMeta('activePlanId', next?.id ?? null);
    }
  });
}

// ---------- your own exercises ----------

export const listCustomExercises = () => db.exercises.toArray();

/** Adds an exercise that isn't in the library. Muscles are library muscle keys. */
export async function addCustomExercise({ name, kind = 'weighted', primary = [], secondary = [] }) {
  const clean = String(name ?? '').trim().slice(0, 80);
  if (!clean) throw new Error('Give the exercise a name.');
  const key = `own-${newId()}`;
  const row = { key, name: clean, kind, equipment: 'other', primary, secondary, aliases: [], custom: true };
  await db.exercises.add(row);
  return row;
}
