// Plate maths for barbell lifts: which plates go on each side for a total weight.

import { KG_PER_LB, toShown, toKg } from './units.js';

export const PLATES_KG = [25, 20, 15, 10, 5, 2.5, 1.25];
export const PLATES_LB = [45, 35, 25, 10, 5, 2.5];
/** Every plate a gym might have, for Settings. The small ones are rare, so they start unticked. */
export const PLATE_CHOICES = { kg: [...PLATES_KG, 0.5], lb: [...PLATES_LB, 1.25] };
export const PLATE_SETTING = { kg: 'platesKg', lb: 'platesLb' };
/** The gym's plates from its saved list, or the usual set. */
export const platesOwned = (saved, unit) => {
  const list = Array.isArray(saved) ? PLATE_CHOICES[unit].filter((p) => saved.includes(p)) : [];
  return list.length ? list : unit === 'lb' ? PLATES_LB : PLATES_KG;
};

// Barbell lifts loaded at both ends. (Landmine and T-bar rows load one end, so they're left out.)
const ONE_END = new Set(['landmine-press', 't-bar-row']);
const TRAP_BAR = new Set(['trap-bar-deadlift']);

/**
 * The bars people load, the setting each weight is kept in, and the weight used until they say.
 * EZ, trap and Smith bars differ between gyms, so the standard is the most usual one.
 */
export const BARS = {
  barbell: { setting: 'barKg', name: 'Barbell', ask: 'barbell', standard: 20, common: [20, 15, 10], lb: { standard: 45, common: [45, 35, 25] } },
  ez: { setting: 'ezBarKg', name: 'EZ bar', ask: 'EZ bar', standard: 10, common: [7.5, 10, 12], lb: { standard: 25, common: [15, 20, 25] } },
  trap: { setting: 'trapBarKg', name: 'Trap bar', ask: 'trap bar', standard: 25, common: [20, 25, 30], lb: { standard: 55, common: [45, 55, 65] } },
  smith: { setting: 'smithBarKg', name: 'Smith machine bar', ask: 'Smith machine bar', standard: 10, common: [7, 10, 15, 20], lb: { standard: 20, common: [15, 20, 25, 45] } },
};
export const BAR_MAX = 60;

/** Which bar a lift uses, or null when it isn't loaded with plates at both ends. */
export function barTypeOf(lift) {
  if (!lift || ONE_END.has(lift.key)) return null;
  if (TRAP_BAR.has(lift.key)) return 'trap';
  return { barbell: 'barbell', 'ez-bar': 'ez', smith: 'smith' }[lift.equipment] ?? null;
}

/** Common and standard weights for a bar, in the shown unit. */
export const barChoices = (type, unit) => (unit === 'lb' ? BARS[type].lb : BARS[type]);

// A 20 kg barbell and a 45 lb one are the same bar to everyone who loads them, and so are 15 kg and 35 lb.
const SAME_BAR = [[20, 45], [15, 35]];
/** A stored bar weight in the shown unit. */
export function barShown(kg, unit) {
  for (const [k, l] of SAME_BAR) if (Math.abs(kg - k) < 0.02 || Math.abs(kg - l * KG_PER_LB) < 0.02) return unit === 'lb' ? l : k;
  return toShown(kg, unit);
}

/** "7,5" or "7.5" typed in `unit` → kg to store; 0 to 60 kg, else null. */
export function parseBar(text, unit = 'kg') {
  const t = String(text ?? '').trim().replace(',', '.');
  if (!/^\d{1,3}(\.\d+)?$/.test(t)) return null;
  const kg = toKg(Number(t), unit);
  return kg <= BAR_MAX + 0.01 ? kg : null;
}

const GRID = 0.25; // every plate is a multiple of this
/** For each reachable weight on one side (in quarters), the fewest plates that make it. */
function reachable(plates, upTo) {
  const best = new Array(upTo + 1).fill(Infinity);
  best[0] = 0;
  for (let n = 1; n <= upTo; n += 1) for (const p of plates) { const q = p / GRID; if (q <= n && best[n - q] + 1 < best[n]) best[n] = best[n - q] + 1; }
  return best;
}
const tidy = (n) => Math.round(n * 100) / 100;

/**
 * Which plates go on each side. All numbers are in one unit, whichever is shown.
 * @param {number} total weight on the bar, bar included
 * @param {number} bar
 * @param {number[]} plates the plates the gym has, any order
 * @returns {{ perSide: number[], shortBy: number, below?: number, above?: number } | { underBar: true } | null}
 *   perSide: one side, biggest first, for the total or the closest weight under it. shortBy: how far under
 *   (0 when exact); below and above: the nearest totals that can be loaded.
 */
export function platesFor(total, bar = 20, plates = PLATES_KG) {
  if (!Number.isFinite(total) || total <= 0) return null;
  if (total < bar - 0.03) return { underBar: true };
  const sizes = [...plates].sort((a, b) => b - a);
  const side = Math.max(0, (total - bar) / 2);
  const whole = Math.min(4000, Math.floor(side / GRID + 0.02));
  const best = reachable(sizes, whole + Math.ceil(sizes.at(-1) / GRID) + 200);
  let n = whole;
  while (n > 0 && best[n] === Infinity) n -= 1;
  const perSide = [];
  for (let left = n; left > 0;) {
    const p = sizes.find((x) => x / GRID <= left && best[left - x / GRID] === best[left] - 1);
    perSide.push(p);
    left -= p / GRID;
  }
  const shortBy = tidy((side - n * GRID) * 2);
  if (shortBy < 0.05) return { perSide, shortBy: 0 };
  let up = n + 1;
  while (up < best.length && best[up] === Infinity) up += 1;
  return { perSide, shortBy, below: tidy(bar + 2 * n * GRID), above: up < best.length ? tidy(bar + 2 * up * GRID) : null };
}
