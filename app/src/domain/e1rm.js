// Estimated one-rep max (Epley). Always an estimate: the UI must label it so.

export const E1RM_MAX_REPS = 12;

/**
 * Epley: e1RM = w × (1 + r / 30), for 1–12 reps. A 1-rep set is its own weight.
 * @param {number} loadKg
 * @param {number} reps
 * @returns {number|null} null when the set cannot give a fair estimate
 */
export function epley(loadKg, reps) {
  if (!Number.isFinite(loadKg) || loadKg <= 0) return null;
  if (!Number.isInteger(reps) || reps < 1 || reps > E1RM_MAX_REPS) return null;
  if (reps === 1) return loadKg;
  return loadKg * (1 + reps / 30);
}

/** Rounds to one decimal place for display, e.g. 116.666… → 116.7. */
export function round1(n) {
  return Math.round(n * 10) / 10;
}
