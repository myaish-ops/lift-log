// Plate maths for barbell lifts: which plates go on each side for a total weight.

export const PLATES_KG = [25, 20, 15, 10, 5, 2.5, 1.25];

// Barbell lifts loaded at both ends. (Landmine and T-bar rows load one end, so they're left out.)
const ONE_END = new Set(['landmine-press', 't-bar-row']);
export function usesPlates(lift) {
  if (!lift || ONE_END.has(lift.key)) return false;
  return lift.equipment === 'barbell' || lift.equipment === 'ez-bar';
}
export const defaultBar = (lift, barKg = 20) => (lift?.equipment === 'ez-bar' ? 10 : barKg);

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
