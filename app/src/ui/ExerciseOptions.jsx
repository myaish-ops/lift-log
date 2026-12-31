// One exercise's options during a workout: machine note, rest time, order, skip, swap.
import { useEffect, useState } from 'preact/hooks';
import { NOTE_MAX, saveNote, saveRest } from '../data/exercisePrefs.js';
import { Icon } from './Icon.jsx';

const RESTS = [[30, '30 s'], [60, '1 min'], [90, '1½ min'], [120, '2 min'], [180, '3 min'], [240, '4 min'], [300, '5 min']];
const restText = (s) => (s < 60 || s % 30 ? `${s} s` : `${Math.floor(s / 60)}${s % 60 ? '½' : ''} min`);

/**
 * @param {{ ex: object, note: string, rest: number|null, planRest: number, first: boolean, last: boolean, onClose: () => void,
 *   onSwap: () => void, onMove: (where: 'up'|'down'|'last') => void, onSkip: () => void, onRemove?: () => void }} props
 */
export function ExerciseOptions({ ex, noRest = false, note, rest, planRest, first, last, onClose, onSwap, onMove, onSkip, onRemove, onAddSet, workout }) {
  const [text, setText] = useState(note);
  const close = async () => { if (text.trim() !== note) await saveNote(ex.historyKey, text); onClose(); };
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });
  const act = (fn) => async () => { await close(); fn(); };
  return (
    <div class="sheet-backdrop" onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div class="sheet" role="dialog" aria-modal="true" aria-label={`Options for ${ex.name}`}>
        <div class="row-between">
          <h2 class="h2">{ex.name}</h2>
          <button class="icon-btn" aria-label="Close" onClick={close}><Icon name="close" size={18} /></button>
        </div>
        <label class="field">
          <span class="field-label">Machine note</span>
          <input class="text-input" value={text} maxLength={NOTE_MAX} autocomplete="off" placeholder="e.g. seat 4, narrow grip" onInput={(e) => setText(e.currentTarget.value)} />
          <span class="field-hint">Shows every time you do this exercise.</span>
        </label>
        <div class="field">
          <span class="field-label" id="rest-label">Rest after each set</span>
          {noRest && <span class="field-hint">In this superset you rest after the last exercise, so set the rest there.</span>}
          {!noRest && <div class="bar-chips" role="radiogroup" aria-labelledby="rest-label">
            <button type="button" role="radio" aria-checked={rest === null} class={`bar-chip${rest === null ? ' on' : ''}`} onClick={() => saveRest(ex.historyKey, null)}>Usual ({restText(planRest)})</button>
            {RESTS.map(([s, label]) => <button key={s} type="button" role="radio" aria-checked={rest === s} class={`bar-chip${rest === s ? ' on' : ''}`} onClick={() => saveRest(ex.historyKey, s)}>{label}</button>)}
          </div>}
        </div>
        {onAddSet && (
          <div class="field">
            <span class="field-label">Add a set</span>
            <div class="bar-chips">
              <button type="button" class="bar-chip" onClick={act(() => onAddSet('working'))}>Normal</button>
              <button type="button" class="bar-chip" onClick={act(() => onAddSet('warmup'))}>Warm-up</button>
              <button type="button" class="bar-chip" onClick={act(() => onAddSet('drop'))}>Drop set</button>
            </div>
          </div>
        )}
        <div class="option-list">
          <button class="btn-secondary" onClick={act(onSwap)}><Icon name="swap" size={16} />Swap for another exercise</button>
          {!(first && last) && (
            <div class="row-gap-8">
              <button class="btn-secondary grow" disabled={first} onClick={act(() => onMove('up'))}><Icon name="up" size={16} />Move up</button>
              <button class="btn-secondary grow" disabled={last} onClick={act(() => onMove('down'))}><Icon name="down" size={16} />Move down</button>
            </div>
          )}
          {!last && <button class="btn-secondary" onClick={act(() => onMove('last'))}><Icon name="list" size={16} />Do it last</button>}
          {onRemove
            ? <button class="btn-secondary" onClick={act(onRemove)}><Icon name="trash" size={16} />Remove from this workout</button>
            : <button class="btn-secondary" onClick={act(onSkip)}><Icon name="arrowRight" size={16} />Skip it today</button>}
        </div>
        {workout && (
          <div class="option-list">
            <span class="field-label">Whole workout</span>
            <button class="btn-secondary" onClick={act(workout.onAdd)}><Icon name="plus" size={16} />Add an exercise</button>
            <button class="btn-secondary" onClick={act(workout.onList)}><Icon name="list" size={16} />Show the whole workout as a list</button>
            {workout.onDiscard && <button class="btn-ghost" onClick={act(workout.onDiscard)}>Discard this workout</button>}
          </div>
        )}
      </div>
    </div>
  );
}
