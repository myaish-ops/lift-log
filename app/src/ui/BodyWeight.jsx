// Body weight on the Progress tab: the latest entry, a chart, and one box to add a day.
// No targets and no good/bad colours: it's a log, and up or down can both be the plan.
import { useState } from 'preact/hooks';
import { useLive } from '../lib/useLive.js';
import { listWeights, saveWeight, removeWeight, parseWeight, WEIGHT_MIN, WEIGHT_MAX } from '../data/bodyWeight.js';
import { LineChart } from './LineChart.jsx';
import { Icon } from './Icon.jsx';
import { fmtW, toShown } from '../domain/units.js';

const dayFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
const fmtDay = (d) => dayFmt.format(new Date(`${d}T12:00:00`));

export function BodyWeight({ today, unit = 'kg' }) {
  const entries = useLive(listWeights, []);
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState('');
  const [date, setDate] = useState(today);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  if (entries === undefined) return null;
  const last = entries.at(-1);

  const save = async (e) => {
    e.preventDefault();
    const kg = parseWeight(text, unit);
    if (kg === null) { setError(unit === 'lb' ? `Enter a weight between ${Math.ceil(toShown(WEIGHT_MIN, 'lb'))} and ${Math.floor(toShown(WEIGHT_MAX, 'lb'))} lb, like 160` : `Enter a weight between ${WEIGHT_MIN} and ${WEIGHT_MAX} kg, like 72.5`); return; }
    if (!date || date > today) { setError('Pick today or an earlier day'); return; }
    await saveWeight(date, kg);
    setText(''); setError(''); setAdding(false); setDate(today);
  };

  return (
    <section class="stack-4" aria-labelledby="bw-h">
      <div class="row-between">
        <h2 class="h2" id="bw-h">Body weight</h2>
        {last && !adding && <button class="btn-small" onClick={() => setAdding(true)}><Icon name="plus" size={14} strokeWidth={2.2} />Add</button>}
      </div>
      <div class="card stack-4">
        {!last && !adding && (
          <>
            <p class="muted body">Optional. Log your weight now and then to see it next to your lifts.</p>
            <button class="btn-secondary" onClick={() => setAdding(true)}><Icon name="plus" size={16} strokeWidth={2.2} />Add your weight</button>
          </>
        )}
        {entries.length === 1 && (
          <div class="stack-1">
            <div><span class="tile-num">{fmtW(last.kg, unit)}</span><span class="tile-unit"> {unit}</span></div>
            <div class="muted small">{fmtDay(last.date)} · add another day to see a chart</div>
          </div>
        )}
        {adding && (
          <form class="stack-3" onSubmit={save} noValidate>
            <div class="bw-form">
              <label class="field">
                <span class="field-label">Weight ({unit})</span>
                <input class="text-input" inputMode="decimal" autocomplete="off" value={text} placeholder={last ? fmtW(last.kg, unit) : unit === 'lb' ? 'e.g. 160' : 'e.g. 72.5'} aria-invalid={!!error} onInput={(e) => { setText(e.currentTarget.value); setError(''); }} />
              </label>
              <label class="field">
                <span class="field-label">Day</span>
                <input class="text-input" type="date" value={date} max={today} onInput={(e) => { setDate(e.currentTarget.value); setError(''); }} />
              </label>
            </div>
            {error && <span class="field-msg" role="alert">{error}</span>}
            {entries.some((e) => e.date === date) && <p class="muted small">This replaces the {fmtDay(date)} entry.</p>}
            <div class="row-gap-8">
              <button type="button" class="btn-secondary grow" onClick={() => { setAdding(false); setError(''); setText(''); setDate(today); }}>Cancel</button>
              <button type="submit" class="btn-primary grow">Save weight</button>
            </div>
          </form>
        )}
        {entries.length > 1 && <LineChart key={entries.map((e) => e.date + e.kg).join() + unit} points={entries.map((e) => ({ date: e.date, value: toShown(e.kg, unit) }))} unit={unit} title="Body weight" />}
        {entries.length > 0 && !adding && (
          <button class="btn-small" aria-expanded={editing} onClick={() => setEditing(!editing)}>{editing ? 'Done' : 'Edit entries'}</button>
        )}
        {editing && (
          <ul class="issues">
            {[...entries].reverse().slice(0, 30).map((e) => (
              <li key={e.date} class="row-between">
                <span>{fmtDay(e.date)} · {fmtW(e.kg, unit)} {unit}</span>
                <button class="btn-small" aria-label={`Remove ${fmtDay(e.date)}`} onClick={() => removeWeight(e.date)}>Remove</button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
