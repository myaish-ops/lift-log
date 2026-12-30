// Settings for kg or lb, and which plates the gym has.
import { useLive } from '../lib/useLive.js';
import { getMeta, setMeta, gymPlates } from '../data/db.js';
import { PLATE_CHOICES, PLATE_SETTING, platesOwned } from '../domain/plates.js';

export function UnitSetting({ unit }) {
  return (
    <div class="field">
      <span class="field-label" id="unit-label">Weights in</span>
      <div class="segmented segmented-2" role="radiogroup" aria-labelledby="unit-label">
        {[['kg', 'Kilograms (kg)'], ['lb', 'Pounds (lb)']].map(([u, label]) => (
          <button key={u} type="button" role="radio" aria-checked={unit === u} class={unit === u ? 'on' : ''} onClick={() => setMeta('unit', u)}>{label}</button>
        ))}
      </div>
      <span class="field-hint">For the whole app. Your logged weights are converted, not changed. If one machine uses the other unit, tap the kg or lb above its weights during a workout.</span>
    </div>
  );
}

export function PlateSettings({ app }) {
  const plates = useLive(gymPlates, []);
  // The other unit's plates matter only to someone who uses both.
  const mixed = useLive(async () => Object.values((await getMeta('exerciseUnits')) ?? {}).some((u) => u !== app), [app]);
  if (plates === undefined || mixed === undefined) return null;
  const units = mixed ? [app, app === 'kg' ? 'lb' : 'kg'] : [app];
  return (
    <fieldset class="field switches">
      <legend class="field-label">Plates at your gym</legend>
      {units.map((u) => <PlateRow key={u} unit={u} owned={platesOwned(plates[u], u)} />)}
      <span class="field-hint">Untick any your gym doesn't have. The plate helper then shows the closest weight you can load.</span>
    </fieldset>
  );
}

function PlateRow({ unit, owned }) {
  const toggle = (p) => {
    const next = PLATE_CHOICES[unit].filter((x) => (x === p ? !owned.includes(p) : owned.includes(x)));
    if (next.length) setMeta(PLATE_SETTING[unit], next); // at least one plate stays ticked
  };
  return (
    <div class="bar-chips" role="group" aria-label={`Plates in ${unit}`}>
      {PLATE_CHOICES[unit].map((p) => {
        const on = owned.includes(p);
        return <button key={p} type="button" class={`bar-chip${on ? ' on' : ' off'}`} aria-pressed={on} disabled={on && owned.length === 1} onClick={() => toggle(p)}>{p} {unit}</button>;
      })}
    </div>
  );
}
