// Plate maths for barbell lifts: which plates go on each side for a total weight.

export const PLATES_KG = [25, 20, 15, 10, 5, 2.5, 1.25];

// Barbell lifts loaded at both ends. (Landmine and T-bar rows load one end, so they're left out.)
const ONE_END = new Set(['landmine-press', 't-bar-row']);
const TRAP_BAR = new Set(['trap-bar-deadlift']);

/**
 * The bars people load, the setting each weight is kept in, and the weight used until they say.
 * EZ, trap and Smith bars differ between gyms, so the standard is the most usual one.
 */
export const BARS = {
  barbell: { setting: 'barKg', name: 'Barbell', ask: 'barbell', standard: 20, common: [20, 15, 10] },
  ez: { setting: 'ezBarKg', name: 'EZ bar', ask: 'EZ bar', standard: 10, common: [7.5, 10, 12] },
  trap: { setting: 'trapBarKg', name: 'Trap bar', ask: 'trap bar', standard: 25, common: [20, 25, 30] },
  smith: { setting: 'smithBarKg', name: 'Smith machine bar', ask: 'Smith machine bar', standard: 10, common: [7, 10, 15, 20] },
};
export const BAR_MAX = 60;

/** Which bar a lift uses, or null when it isn't loaded with plates at both ends. */
export function barTypeOf(lift) {
  if (!lift || ONE_END.has(lift.key)) return null;
  if (TRAP_BAR.has(lift.key)) return 'trap';
  return { barbell: 'barbell', 'ez-bar': 'ez', smith: 'smith' }[lift.equipment] ?? null;
}

/** "7,5" or "7.5" → 7.5; empty, 0 to 60 only, else null. */
export function parseBar(text) {
  const t = String(text ?? '').trim().replace(',', '.');
  if (!/^\d{1,2}(\.\d+)?$/.test(t)) return null;
  const n = Math.round(Number(t) * 100) / 100;
  return n <= BAR_MAX ? n : null;
}

/**
 * @param {number} totalKg weight on the bar, bar included
 * @param {number} barKg
 * @returns {{ perSide: number[], shortBy: number } | { underBar: true } | null}
 *   perSide: plates for one side, biggest first; shortBy: kg the plates can't make up (0 when exact).
 */
export function platesFor(totalKg, barKg = 20, plates = PLATES_KG) {
  if (!Number.isFinite(totalKg) || totalKg <= 0) return null;
  if (totalKg < barKg) return { underBar: true };
  let side = Math.round(((totalKg - barKg) / 2) * 1000) / 1000;
  const perSide = [];
  for (const p of plates) {
    while (side + 1e-9 >= p) { perSide.push(p); side = Math.round((side - p) * 1000) / 1000; }
  }
  return { perSide, shortBy: Math.round(side * 2 * 100) / 100 };
}
