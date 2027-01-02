// One exercise's options during a workout. A short list; notes, rest, sets and order each open on their own page.
import { useEffect, useState } from 'preact/hooks';
import { NOTE_MAX, saveNote, saveRest } from '../data/exercisePrefs.js';
import { Icon } from './Icon.jsx';

const RESTS = [[30, '30 s'], [60, '1 min'], [90, '1½ min'], [120, '2 min'], [180, '3 min'], [240, '4 min'], [300, '5 min']];
const restText = (s) => (s === 0 ? 'None' : s < 60 || s % 30 ? `${s} s` : `${Math.floor(s / 60)}${s % 60 ? '½' : ''} min`);
const TITLES = { note: 'Machine note', rest: 'Rest after each set', sets: 'Add a set', order: 'Change the order' };
const SETS = [['working', 'Normal set', 'Counts towards your progress'], ['warmup', 'Warm-up set', 'Lighter, before the real ones'], ['drop', 'Drop set', 'Less weight, straight after the last one']];

/** One line of the menu: icon, words, and what it's set to now. */
function Row({ icon, label, value, hint, more = false, ...rest }) {
  return (
    <button type="button" class="opt-row" {...rest}>
      {icon && <Icon name={icon} size={20} />}
      <span class="opt-label">{label}{hint && <span class="muted small">{hint}</span>}</span>
      {value && <span class="opt-value">{value}</span>}
      {more && <Icon name="next" size={16} />}
    </button>
  );
}

/**
 * @param {{ ex: object, note: string, rest: number|null, planRest: number, first: boolean, last: boolean, onClose: () => void,
 *   onSwap: () => void, onMove: (where: 'up'|'down'|'last') => void, onSkip: () => void, onRemove?: () => void,
 *   onAddSet?: (kind: string) => void, workout?: { onAdd: () => void, onList: () => void, onFinish: () => void, finishText: string, onDiscard?: () => void } }} props
 */
export function ExerciseOptions({ ex, noRest = false, note, rest, planRest, first, last, onClose, onSwap, onMove, onSkip, onRemove, onAddSet, workout }) {
  const [text, setText] = useState(note);
  const [page, setPage] = useState(null);
  const keep = async () => { if (text.trim() !== note) await saveNote(ex.historyKey, text); };
  const close = async () => { await keep(); onClose(); };
  const back = async () => { await keep(); setPage(null); };
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });
  const act = (fn) => async () => { await close(); fn(); };
  const pickRest = (s) => async () => { await saveRest(ex.historyKey, s); setPage(null); };
  return (
    <div class="sheet-backdrop" onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div class={`sheet options${page === 'note' ? ' tall' : ''}`} role="dialog" aria-modal="true" aria-label={`Options for ${ex.name}`}>
        <div class="sheet-head">
          {page && <button class="icon-btn" aria-label="Back to all options" onClick={back}><Icon name="back" size={18} /></button>}
          <h2 class="h2">{page ? TITLES[page] : ex.name}</h2>
          <button class="icon-btn" aria-label="Close" onClick={close}><Icon name="close" size={18} /></button>
        </div>

        {page === null && (
          <>
            <div class="opt-list">
              <Row icon="swap" label="Swap for another exercise" onClick={act(onSwap)} />
              {onRemove
                ? <Row icon="trash" label="Remove from this workout" onClick={act(onRemove)} />
                : <Row icon="arrowRight" label="Skip it today" onClick={act(onSkip)} />}
              {onAddSet && <Row icon="plus" label="Add a set" more onClick={() => setPage('sets')} />}
              <Row icon="timer" label="Rest" value={noRest ? 'After the superset' : restText(rest ?? planRest)} more onClick={() => setPage('rest')} />
              <Row icon="edit" label="Machine note" value={text.trim() || 'None'} more onClick={() => setPage('note')} />
              {!(first && last) && <Row icon="list" label="Change the order" more onClick={() => setPage('order')} />}
            </div>
            {workout && (
              <div class="opt-list" role="group" aria-label="Whole workout">
                <Row icon="plus" label="Add an exercise" onClick={act(workout.onAdd)} />
                <Row icon="note" label="See the whole workout" onClick={act(workout.onList)} />
                <Row icon="check" label={workout.finishText} onClick={act(workout.onFinish)} />
                {workout.onDiscard && <Row icon="trash" label="Discard this workout" onClick={act(workout.onDiscard)} />}
              </div>
            )}
          </>
        )}

        {page === 'note' && (
          <>
            <label class="field">
              <span class="sr-only">Machine note</span>
              <input class="text-input" value={text} maxLength={NOTE_MAX} autocomplete="off" placeholder="e.g. seat 4, narrow grip" onInput={(e) => setText(e.currentTarget.value)} />
              <span class="field-hint">Shows every time you do this exercise.</span>
            </label>
            <button class="btn-primary" onClick={back}>Save note</button>
          </>
        )}

        {page === 'rest' && (noRest
          ? <p class="muted body">In this superset you rest after the last exercise, so set the rest there.</p>
          : (
            <div class="rest-grid" role="radiogroup" aria-label="Rest after each set">
              <button type="button" role="radio" aria-checked={rest === null} class={`rest-pick${rest === null ? ' on' : ''}`} onClick={pickRest(null)}>Usual ({restText(planRest)})</button>
              {RESTS.map(([s, label]) => <button key={s} type="button" role="radio" aria-checked={rest === s} class={`rest-pick${rest === s ? ' on' : ''}`} onClick={pickRest(s)}>{label}</button>)}
            </div>
          ))}

        {page === 'sets' && (
          <div class="opt-list">{SETS.map(([kind, label, hint]) => <Row key={kind} label={label} hint={hint} onClick={act(() => onAddSet(kind))} />)}</div>
        )}

        {page === 'order' && (
          <div class="opt-list">
            <Row icon="up" label="Move up" disabled={first} onClick={act(() => onMove('up'))} />
            <Row icon="down" label="Move down" disabled={last} onClick={act(() => onMove('down'))} />
            <Row icon="list" label="Do it last" disabled={last} onClick={act(() => onMove('last'))} />
          </div>
        )}
      </div>
    </div>
  );
}
