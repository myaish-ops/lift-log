// Asks how heavy a bar is: common weights to tap, a box for any other, and "I don't know".
import { useState } from 'preact/hooks';
import { setMeta } from '../data/db.js';
import { BARS, BAR_MAX, parseBar } from '../domain/plates.js';

/** @param {{ type: keyof typeof BARS, current?: number, onDone?: () => void }} props */
export function BarAsk({ type, current, onDone }) {
  const bar = BARS[type];
  const [other, setOther] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const save = async (kg) => { await setMeta(bar.setting, kg); onDone?.(); };
  const saveOther = (e) => {
    e.preventDefault();
    const kg = parseBar(text);
    if (kg === null) { setError(`Enter a weight from 0 to ${BAR_MAX} kg`); return; }
    save(kg);
  };
  return (
    <div class="bar-ask" role="group" aria-label={`Weight of your ${bar.ask}`}>
      <div class="small strong">How heavy is your {bar.ask}?</div>
      <div class="bar-chips">
        {bar.common.map((kg) => (
          <button key={kg} type="button" class={`bar-chip${current === kg ? ' on' : ''}`} onClick={() => save(kg)}>{kg} kg</button>
        ))}
        {!other && <button type="button" class="bar-chip" onClick={() => setOther(true)}>Other</button>}
      </div>
      {other && (
        <form class="row-gap-8" onSubmit={saveOther} noValidate>
          <input class="text-input grow" inputMode="decimal" autocomplete="off" value={text} placeholder="kg" aria-label={`${bar.name} weight in kilograms`} aria-invalid={!!error}
            onInput={(e) => { setText(e.currentTarget.value); setError(''); }} />
          <button type="submit" class="btn-small">Save</button>
        </form>
      )}
      {error && <span class="field-msg" role="alert">{error}</span>}
      <button type="button" class="btn-small" onClick={() => save(bar.standard)}>I don't know, use {bar.standard} kg</button>
    </div>
  );
}

/** One box per bar for Settings. Clearing a box goes back to the standard weight. */
export function BarSettings({ weights }) {
  return (
    <fieldset class="field switches">
      <legend class="field-label">Bar weights (kg)</legend>
      <div class="bar-grid">{Object.keys(BARS).map((t) => <BarBox key={t} type={t} kg={weights[t] ?? BARS[t].standard} />)}</div>
      <span class="field-hint">Used by the plate helper. Not sure? Clear the box to use the standard weight. If you only count the plates, enter 0.</span>
    </fieldset>
  );
}

function BarBox({ type, kg }) {
  const bar = BARS[type];
  const [text, setText] = useState(null);
  const [error, setError] = useState('');
  const save = async () => {
    if (text === null) return;
    const next = text.trim() === '' ? bar.standard : parseBar(text);
    if (next === null) { setError(`0 to ${BAR_MAX} kg`); return; }
    if (next !== kg) await setMeta(bar.setting, next);
    setText(null); setError('');
  };
  return (
    <label class="field">
      <span class="muted small">{bar.name}</span>
      <input class="text-input" inputMode="decimal" autocomplete="off" value={text ?? String(kg)} aria-label={`${bar.name} weight`} aria-invalid={!!error}
        onInput={(e) => { setText(e.currentTarget.value); setError(''); }} onBlur={save}
        onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
      {error && <span class="field-msg" role="alert">{error}</span>}
    </label>
  );
}
