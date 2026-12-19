// A sheet for choosing an exercise: search the library and your own, or add a new one.
import { useEffect, useRef, useState } from 'preact/hooks';
import { useLive } from '../lib/useLive.js';
import { searchExercises, MUSCLES } from '../data/library.js';
import { listCustomExercises, addCustomExercise } from '../data/plans.js';
import { Icon } from './Icon.jsx';

const KINDS = [
  ['weighted', 'Weight × reps'],
  ['bodyweight', 'Bodyweight reps (+ extra kg)'],
  ['assisted', 'Assisted reps (assist kg)'],
  ['time', 'Time'],
  ['distance', 'Distance'],
];

export function ExercisePicker({ title = 'Choose an exercise', note = '', onPick, onClose }) {
  const custom = useLive(listCustomExercises, []);
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  const input = useRef(null);

  useEffect(() => {
    input.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    document.body.classList.add('no-scroll');
    return () => { document.removeEventListener('keydown', onKey); document.body.classList.remove('no-scroll'); };
  }, []);

  const results = custom ? searchExercises(q, custom, 40) : [];

  return (
    <div class="sheet-backdrop" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div class="sheet" role="dialog" aria-modal="true" aria-label={title}>
        <div class="row-between">
          <h2 class="h2">{title}</h2>
          <button class="icon-btn" aria-label="Close" onClick={onClose}><Icon name="close" size={18} /></button>
        </div>
        {note && <p class="muted small">{note}</p>}
        {!adding ? (
          <>
            <label class="search">
              <Icon name="search" size={18} />
              <input
                ref={input}
                type="search"
                aria-label="Search exercises"
                placeholder="Search, e.g. incline press"
                value={q}
                onInput={(e) => setQ(e.currentTarget.value)}
              />
            </label>
            <div class="sheet-list" role="list">
              {results.map((ex) => (
                <button key={ex.key} role="listitem" class="choice" onClick={() => onPick(ex)}>
                  <span class="choice-name">{ex.name}{ex.custom ? <span class="tag">Yours</span> : null}</span>
                  <span class="muted small">{muscleLine(ex)}</span>
                </button>
              ))}
              {results.length === 0 && <p class="muted body">No match in the library.</p>}
            </div>
            <button class="btn-secondary" onClick={() => setAdding(true)}>
              <Icon name="plus" size={16} strokeWidth={2.2} />{q.trim() ? `Add "${q.trim()}" as your own` : 'Add your own exercise'}
            </button>
          </>
        ) : (
          <NewExercise
            initialName={q.trim()}
            onCancel={() => setAdding(false)}
            onSaved={(ex) => onPick(ex)}
          />
        )}
      </div>
    </div>
  );
}

export function muscleLine(ex) {
  const names = ex.primary.map((m) => MUSCLES[m]);
  if (names.length === 0) return ex.kind === 'time' ? 'Cardio · time' : ex.kind === 'distance' ? 'Distance' : 'No muscles set';
  return names.join(', ');
}

function NewExercise({ initialName, onCancel, onSaved }) {
  const [name, setName] = useState(initialName);
  const [kind, setKind] = useState('weighted');
  const [primary, setPrimary] = useState([]);
  const [error, setError] = useState('');

  const toggle = (m) => setPrimary(primary.includes(m) ? primary.filter((x) => x !== m) : [...primary, m]);

  const save = async () => {
    if (!name.trim()) { setError('Give the exercise a name'); return; }
    try {
      onSaved(await addCustomExercise({ name, kind, primary }));
    } catch (e) {
      setError(e.message);
    }
  };

  return (
    <div class="stack-3">
      <label class="field">
        <span class="field-label">Name</span>
        <input
          class="text-input"
          value={name}
          maxLength={80}
          aria-invalid={!!error}
          onInput={(e) => { setName(e.currentTarget.value); if (error) setError(''); }}
        />
        {error && <span class="field-msg">{error}</span>}
      </label>
      <label class="field">
        <span class="field-label">How you log it</span>
        <select class="text-input" value={kind} onChange={(e) => setKind(e.currentTarget.value)}>
          {KINDS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
        </select>
      </label>
      <fieldset class="field">
        <legend class="field-label">Main muscles (for weekly sets)</legend>
        <div class="toggles">
          {Object.entries(MUSCLES).map(([k, label]) => (
            <button key={k} type="button" class={`toggle${primary.includes(k) ? ' on' : ''}`} aria-pressed={primary.includes(k)} onClick={() => toggle(k)}>{label}</button>
          ))}
        </div>
      </fieldset>
      <div class="row-gap-8">
        <button class="btn-secondary grow" onClick={onCancel}>Back</button>
        <button class="btn-primary grow" onClick={save}>Save exercise</button>
      </div>
    </div>
  );
}
