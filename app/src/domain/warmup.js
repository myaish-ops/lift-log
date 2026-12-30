// Warm-up sets before a heavy one: light and quick at first, fewer reps as the weight climbs.
// Weights are in the shown unit and always ones that can be loaded.
import { platesFor } from './plates.js';

const LADDER = [[0.5, 5], [0.75, 3]];
/** One more single close to the working weight, for heavy sets only. */
const HEAVY = { kg: 100, lb: 225 };

/**
 * @param {number} work the first working weight, in the shown unit
 * @param {{ unit: 'kg'|'lb', bar?: number|null, plates?: number[] }} o bar: weight of the bar, or null for dumbbells and machines
 * @returns {{ load: number, reps: number }[]} lightest first; empty when the weight is too light to need any
 */
export function warmupSets(work, { unit = 'kg', bar = null, plates } = {}) {
  if (!Number.isFinite(work) || work <= 0) return [];
  const step = unit === 'lb' ? 5 : 2.5;
  if (bar === null) {
    if (work < step * 6) return [];
    return ladder(work, [[0.5, 8], [0.75, 4]], (n) => Math.round(n / step) * step, []);
  }
  if (work < bar + step * 4) return [];
  const loadable = (n) => {
    const target = Math.max(bar, Math.round(n / step) * step);
    const p = platesFor(target, bar, plates);
    return p?.shortBy ? p.below : target;
  };
  return ladder(work, work >= HEAVY[unit] ? [...LADDER, [0.9, 1]] : LADDER, loadable, bar > 0 ? [{ load: bar, reps: 10 }] : []);
}

function ladder(work, steps, round, first) {
  const out = [...first];
  for (const [share, reps] of steps) {
    const load = round(work * share);
    // Skip steps that repeat the one before or sit right under the working weight.
    if (load > (out.at(-1)?.load ?? 0) * 1.1 && load <= work * 0.92) out.push({ load, reps });
  }
  return out;
}
