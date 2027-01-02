// A sheet for choosing an exercise: search the library and your own, or add a new one.
import { useEffect, useRef, useState } from 'preact/hooks';
import { useLive } from '../lib/useLive.js';
import { searchExercises, MUSCLES, LIBRARY, GROUPS, groupOf } from '../data/library.js';
import { listCustomExercises, addCustomExercise } from '../data/plans.js';
import { Icon } from './Icon.jsx';

const KINDS = [
  ['weighted', 'Weight × reps'],
  ['bodyweight', 'Bodyweight reps (+ extra weight)'],
  ['assisted', 'Assisted reps (assist weight)'],
  ['time', 'Time (cardio, sport, classes)'],
  ['distance', 'Distance'],
];

export function ExercisePicker({ title = 'Choose an exercise', note = '', onPick: onPicked, onClose }) {
  const custom = useLive(listCustomExercises, []);
  const [q, setQ] = useState('');
  const [group, setGroup] = useState('all');
  const [adding, setAdding] = useState(false);
  const input = useRef(null);
  const picked = useRef(false);
  const onPick = (ex) => { if (picked.current) return; picked.current = true; onPicked(ex); }; // a double tap picks once

  useEffect(() => {
    // Don't pop the keyboard on phones: most people browse by muscle there.
    if (!matchMedia('(pointer: coarse)').matches) input.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); };
  }, []);

  const searching = q.trim() !== '';
  const inGroup = (ex) => group === 'all' || (group === 'yours' ? ex.custom : groupOf(ex) === group);
  const results = !custom ? [] : searching
    ? searchExercises(q, custom, 200).filter(inGroup).slice(0, 60)
    : [...custom.map((c) => ({ ...c, custom: true })), ...LIBRARY].filter(inGroup);
  // Browsing (no search): sections by muscle group. Searching: one list, best match first.
  const sections = searching || group !== 'all'
    ? [[null, results]]
    : [...(custom?.length ? [['Yours', results.filter((e) => e.custom)]] : []),
      ...GROUPS.map(([k, label]) => [label, results.filter((e) => !e.custom && groupOf(e) === k)]),
      ['Other', results.filter((e) => !e.custom && groupOf(e) === 'other')]].filter(([, list]) => list.length);
  const chips = [['all', 'All'], ...GROUPS.map(([k, label]) => [k, label]), ...(custom?.length ? [['yours', 'Yours']] : [])];

  return (
    <div class="sheet-backdrop" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div class={`sheet${adding ? '' : ' picker'}`} role="dialog" aria-modal="true" aria-label={title}>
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
                placeholder="Search, e.g. incline press or football"
                value={q}
                onInput={(e) => setQ(e.currentTarget.value)}
              />
            </label>
            <div class="chips" role="group" aria-label="Muscle group">
              {chips.map(([k, label]) => (
                <button key={k} type="button" class={`chip${group === k ? ' on' : ''}`} aria-pressed={group === k} onClick={() => setGroup(k)}>{label}</button>
              ))}
            </div>
            <div class="sheet-list">
              {sections.map(([label, list]) => (
                <section key={label ?? 'all'} aria-label={label ?? 'Exercises'}>
                  {label && <h3 class="sheet-section">{label}</h3>}
                  <div role="list">
                    {list.map((ex) => (
                      <button key={ex.key} role="listitem" class="choice" onClick={() => onPick(ex)}>
                        <span class="choice-name">{ex.name}{ex.custom ? <span class="tag">Yours</span> : null}</span>
                        <span class="muted small">{muscleLine(ex)}</span>
                      </button>
                    ))}
                  </div>
                </section>
              ))}
              {results.length === 0 && <p class="muted body">{searching ? 'No match here.' : 'Nothing in this group yet.'}{group !== 'all' && searching ? <> <button class="link-btn" onClick={() => setGroup('all')}>Search all groups</button></> : null}</p>}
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
  if (names.length === 0) return ex.kind === 'time' ? 'Time' : ex.kind === 'distance' ? 'Distance' : 'No muscles set';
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
