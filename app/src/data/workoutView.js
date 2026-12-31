// Focus (one exercise at a time) or List (the whole workout). New people start with Focus; anyone who
// had already trained with the list keeps it until they switch.
import { db, getMeta, setMeta } from './db.js';
import { useLive } from '../lib/useLive.js';

export async function workoutView() {
  const saved = await getMeta('workoutView');
  if (saved === 'focus' || saved === 'list') return saved;
  return (await db.sessions.where('status').equals('completed').count()) > 0 ? 'list' : 'focus';
}
export const setWorkoutView = (v) => setMeta('workoutView', v);
/** Settles the choice the first time a workout opens, so it doesn't change after the first one is done. */
export async function settleWorkoutView() {
  const v = await workoutView();
  if ((await getMeta('workoutView')) !== v) await setWorkoutView(v);
}
export const useWorkoutView = () => useLive(workoutView, []);
