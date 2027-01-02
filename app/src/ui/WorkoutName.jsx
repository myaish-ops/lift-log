// Naming a workout that isn't from a plan. Saved as you type.
import { useState } from 'preact/hooks';
import { nameSession } from '../data/sessions.js';

export function WorkoutName({ session }) {
  const [text, setText] = useState(session.dayName === 'Workout' ? '' : session.dayName);
  return (
    <label class="field">
      <span class="field-label">Name this workout (optional)</span>
      <input class="text-input" value={text} maxLength={60} autocomplete="off" placeholder="e.g. Legs, Swim, Football"
        onInput={(e) => { setText(e.currentTarget.value); nameSession(session.id, e.currentTarget.value); }} />
    </label>
  );
}
