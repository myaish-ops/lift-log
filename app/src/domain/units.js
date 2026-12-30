// Kilograms and pounds. Weights are always stored in kg; pounds exist only on screen and in what is typed.
export const KG_PER_LB = 0.45359237;
export const UNITS = ['kg', 'lb'];

/**
 * A stored weight as a number in the shown unit. Pounds typed by hand come back exactly (135, 12.5,
 * 1.25 steps); converted kilograms show one decimal (60 kg → 132.3 lb).
 */
export function toShown(kg, unit = 'kg') {
  if (kg === null || kg === undefined) return null;
  if (unit !== 'lb') return Math.round(kg * 100) / 100;
  const n = kg / KG_PER_LB;
  const quarter = Math.round(n * 4) / 4;
  return Math.abs(n - quarter) < 0.004 ? quarter : Math.round(n * 10) / 10;
}

/** A typed number as kg to store. Rounded finely enough that 135 lb always reads back as 135. */
export const toKg = (n, unit = 'kg') => (n === null || n === undefined ? null : unit === 'lb' ? Math.round(n * KG_PER_LB * 10000) / 10000 : n);

/** "62.5", "135" */
export const fmtW = (kg, unit = 'kg') => String(toShown(kg ?? 0, unit));
/** "62.5 kg", "135 lb" */
export const fmtWU = (kg, unit = 'kg') => `${fmtW(kg, unit)} ${unit}`;

/** The next weight up (or down) in sensible steps: 2.5 kg or 5 lb, landing on a round number in lb. */
export function stepWeight(kg, unit = 'kg', dir = 1) {
  if (unit !== 'lb') return Math.max(0, kg + dir * 2.5);
  const n = kg / KG_PER_LB;
  const onGrid = Math.abs(n / 2.5 - Math.round(n / 2.5)) < 0.01;
  const next = onGrid ? Math.round(n / 2.5) * 2.5 + dir * 5 : dir > 0 ? Math.floor(n / 5) * 5 + 5 : Math.ceil(n / 5) * 5 - 5;
  return Math.max(0, toKg(next, 'lb'));
}

/** Rounds to weights people load: 2.5 kg or 5 lb. */
export function roundLoad(kg, unit = 'kg') {
  return unit === 'lb' ? toKg(Math.round(kg / KG_PER_LB / 5) * 5, 'lb') : Math.round(kg / 2.5) * 2.5;
}
