// Asks how heavy a bar is: common weights to tap, a box for any other, and "I don't know".
import { useState } from 'preact/hooks';
import { setMeta } from '../data/db.js';
import { BARS, BAR_MAX, parseBar, barChoices, barShown } from '../domain/plates.js';
import { toKg, toShown } from '../domain/units.js';

const maxText = (unit) => `${Math.floor(toShown(BAR_MAX, unit))} ${unit}`;

/** @param {{ type: keyof typeof BARS, current?: number, unit?: 'kg'|'lb', onDone?: () => void }} props current: kg */
export function BarAsk({ type, current, unit = 'kg', onDone }) {
  const bar = BARS[type];
  const { common, standard } = barChoices(type, unit);
  const [other, setOther] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const save = async (kg) => { await setMeta(bar.setting, kg); onDone?.(); };
  const saveOther = (e) => {
    e.preventDefault();
    const kg = parseBar(text, unit);
    if (kg === null) { setError(`Enter a weight from 0 to ${maxText(unit)}`); return; }
    save(kg);
  };
  return (
    <div class="bar-ask" role="group" aria-label={`Weight of your ${bar.ask}`}>
      <div class="small strong">How heavy is your {bar.ask}?</div>
      <div class="bar-chips">
        {common.map((w) => (
          <button key={w} type="button" class={`bar-chip${current !== undefined && barShown(current, unit) === w ? ' on' : ''}`} onClick={() => save(toKg(w, unit))}>{w} {unit}</button>
        ))}
        {!other && <button type="button" class="bar-chip" onClick={() => setOther(true)}>Other</button>}
      </div>
      {other && (
        <form class="row-gap-8" onSubmit={saveOther} noValidate>
          <input class="text-input grow" inputMode="decimal" autocomplete="off" value={text} placeholder={unit} aria-label={`${bar.name} weight in ${unit === 'lb' ? 'pounds' : 'kilograms'}`} aria-invalid={!!error}
            onInput={(e) => { setText(e.currentTarget.value); setError(''); }} />
          <button type="submit" class="btn-small">Save</button>
        </form>
      )}
      {error && <span class="field-msg" role="alert">{error}</span>}
      <button type="button" class="btn-small" onClick={() => save(toKg(standard, unit))}>I don't know, use {standard} {unit}</button>
    </div>
  );
}

/** One box per bar for Settings. Clearing a box goes back to the standard weight. */
export function BarSettings({ weights, unit = 'kg' }) {
  return (
    <fieldset class="field switches">
      <legend class="field-label">Bar weights ({unit})</legend>
      <div class="bar-grid">{Object.keys(BARS).map((t) => <BarBox key={t + unit} type={t} unit={unit} kg={weights[t] ?? toKg(barChoices(t, unit).standard, unit)} />)}</div>
      <span class="field-hint">Used by the plate helper. Not sure? Clear the box to use the standard weight. If you only count the plates, enter 0.</span>
    </fieldset>
  );
}

function BarBox({ type, kg, unit }) {
  const bar = BARS[type];
  const [text, setText] = useState(null);
  const [error, setError] = useState('');
  const save = async () => {
    if (text === null) return;
    const next = text.trim() === '' ? toKg(barChoices(type, unit).standard, unit) : parseBar(text, unit);
    if (next === null) { setError(`0 to ${maxText(unit)}`); return; }
    if (barShown(next, unit) !== barShown(kg, unit)) await setMeta(bar.setting, next);
    setText(null); setError('');
  };
  return (
    <label class="field">
      <span class="muted small">{bar.name}</span>
      <input class="text-input" inputMode="decimal" autocomplete="off" value={text ?? String(barShown(kg, unit))} aria-label={`${bar.name} weight`} aria-invalid={!!error}
        onInput={(e) => { setText(e.currentTarget.value); setError(''); }} onBlur={save}
        onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
      {error && <span class="field-msg" role="alert">{error}</span>}
    </label>
  );
}
