// Settings: look, training, workouts, you and your data.
import { useState } from 'preact/hooks';
import { useLive } from '../lib/useLive.js';
import { getMeta, setMeta, barWeights } from '../data/db.js';
import { BarSettings } from '../ui/BarWeight.jsx';
import { UnitSetting, PlateSettings } from '../ui/UnitSettings.jsx';
import { useUnits } from '../data/units.js';
import { useWorkoutView, setWorkoutView } from '../data/workoutView.js';
import { Icon } from '../ui/Icon.jsx';
import { href } from '../router.js';
import { ACCENTS, LOOKS, pickAccent, pickLook } from '../lib/theme.js';
import { checkForUpdates } from '../lib/updates.js';
import { CAN_DEMO, DEMO, enterDemo, exitDemo } from '../lib/demo.js';

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export function Settings() {
  const weekStart = useLive(async () => (await getMeta('weekStart')) ?? 1);
  const accent = useLive(async () => (await getMeta('accent')) ?? 'green');
  const look = useLive(async () => (await getMeta('look')) ?? 'dark');
  const bars = useLive(barWeights);
  const units = useUnits();
  const view = useWorkoutView();
  if (weekStart === undefined || accent === undefined || look === undefined || bars === undefined || units === undefined || view === undefined) return <main class="screen" aria-busy="true" />;

  return (
    <main class="screen settings">
      <header class="row-gap-12">
        <a class="icon-btn" href={href('today')} aria-label="Back"><Icon name="back" size={20} /></a>
        <h1 class="title">Settings</h1>
      </header>

      <section class="card stack-3" aria-label="Look">
        <h2 class="h2">Look</h2>
        <div class="field">
          <span class="field-label" id="look-label">Background</span>
          <div class="looks" role="radiogroup" aria-labelledby="look-label">
            {LOOKS.map(([k, label]) => (
              <button key={k} type="button" role="radio" aria-checked={look === k} class={`look look-${k}${look === k ? ' on' : ''}`} onClick={() => pickLook(k)}>
                <span class="look-pic" aria-hidden="true"><i /><i /><b /></span>
                <span class="look-name">{label}</span>
              </button>
            ))}
          </div>
        </div>
        <div class="field">
          <span class="field-label" id="accent-label">Colour</span>
          <div class="swatches" role="radiogroup" aria-labelledby="accent-label">
            {ACCENTS.map(([k, label, hex, deep]) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={accent === k}
                aria-label={label}
                class={`swatch${accent === k ? ' on' : ''}`}
                style={{ '--swatch': look === 'light' ? deep : hex }}
                onClick={() => pickAccent(k)}
              >
                {accent === k && <Icon name="check" size={16} strokeWidth={2.6} />}
              </button>
            ))}
          </div>
        </div>
        <div class="field">
          <span class="field-label" id="view-label">Workout view</span>
          <div class="segmented segmented-2" role="radiogroup" aria-labelledby="view-label">
            {[['focus', 'Focus'], ['list', 'List']].map(([v, label]) => (
              <button key={v} type="button" role="radio" aria-checked={view === v} class={view === v ? 'on' : ''} onClick={() => setWorkoutView(v)}>{label}</button>
            ))}
          </div>
          <span class="field-hint">Focus shows one exercise at a time. List shows the whole workout. You can switch during a workout too.</span>
        </div>
      </section>

      <section class="card stack-3" aria-label="Training">
        <h2 class="h2">Training</h2>
        <UnitSetting unit={units.app} />
        <BarSettings weights={bars} unit={units.app} />
        <PlateSettings app={units.app} />
        <label class="field">
          <span class="field-label">Week starts on</span>
          <select class="text-input" value={weekStart} onChange={(e) => setMeta('weekStart', Number(e.currentTarget.value))}>
            {WEEKDAYS.map((d, i) => <option key={d} value={(i + 1) % 7}>{d}</option>)}
          </select>
          <span class="field-hint">Used for "This week" and weekly totals.</span>
        </label>
        <WorkoutAids />
      </section>

      <section class="card stack-3" aria-label="You and your data">
        <h2 class="h2">You and your data</h2>
        <a class="settings-link" href={href('account')}><span>Account and backup</span><Icon name="arrowRight" size={18} /></a>
        <a class="settings-link" href={href('help')}><span>Help and questions</span><Icon name="arrowRight" size={18} /></a>
        <ShareName />
        <AppVersion />
      </section>
      {CAN_DEMO && (
        <section class="card stack-3" aria-label="Sample workouts">
          <h2 class="h2">Sample workouts</h2>
          <p class="muted body">{DEMO ? 'You are looking at made-up workouts. Your own are untouched. Leaving deletes the sample and anything you tried in it.' : 'See the app with ten weeks of made-up workouts. They are kept apart from yours, never sync, and only exist on this test site.'}</p>
          <button type="button" class="btn-secondary" onClick={DEMO ? exitDemo : enterDemo}>{DEMO ? 'Leave the sample' : 'Show sample workouts'}</button>
        </section>
      )}
    </main>
  );
}

/** Device settings for workouts: screen on, and a sound and buzz when rest ends. */
function WorkoutAids() {
  const awake = useLive(async () => (await getMeta('keepAwake')) ?? true);
  const sound = useLive(async () => (await getMeta('restSound')) ?? true);
  const auto = useLive(async () => (await getMeta('autoNext')) ?? true);
  if (awake === undefined || sound === undefined || auto === undefined) return null;
  return (
    <fieldset class="field switches">
      <legend class="field-label">During workouts</legend>
      <label class="switch-row">
        <span>Keep the screen on</span>
        <input type="checkbox" role="switch" checked={awake} onChange={(e) => setMeta('keepAwake', e.currentTarget.checked)} />
      </label>
      <label class="switch-row">
        <span>Go to the next exercise by itself</span>
        <input type="checkbox" role="switch" checked={auto} onChange={(e) => setMeta('autoNext', e.currentTarget.checked)} />
      </label>
      <label class="switch-row">
        <span>Sound and buzz when rest ends</span>
        <input type="checkbox" role="switch" checked={sound} onChange={(e) => setMeta('restSound', e.currentTarget.checked)} />
      </label>
      <span class="field-hint">Buzzing works on Android. On iPhone, the sound needs the ringer on.</span>
    </fieldset>
  );
}

/** Optional name or @handle printed at the foot of share pictures. Saved when you leave the box. */
function ShareName() {
  const saved = useLive(async () => (await getMeta('shareName')) ?? '');
  const [text, setText] = useState(null);
  if (saved === undefined) return null;
  const value = text ?? saved;
  const save = () => {
    const clean = value.trim().slice(0, 30);
    if (clean !== saved) setMeta('shareName', clean);
    setText(null);
  };
  return (
    <label class="field">
      <span class="field-label">Name on share pictures</span>
      <input
        class="text-input"
        value={value}
        maxLength={30}
        placeholder="Optional, e.g. @yourhandle"
        autocomplete="off"
        onInput={(e) => setText(e.currentTarget.value)}
        onBlur={save}
        onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
      />
      <span class="field-hint">Shown at the bottom of workout and progress pictures. Leave empty for none.</span>
    </label>
  );
}

const UPDATE_TEXT = {
  checking: 'Checking…',
  updating: 'Updating… the app will reopen in a moment.',
  latest: 'You have the latest version.',
  offline: 'You’re offline. Try again when you have signal.',
  unavailable: 'Updates arrive on their own in this browser. Reload the page to get the newest version.',
  error: 'Couldn’t check just now. Try again in a minute.',
};

function AppVersion() {
  const [state, setState] = useState(null);
  async function check() {
    setState('checking');
    setState(await checkForUpdates());
  }
  return (
    <div class="app-version">
      <div class="row-between">
        <div>
          <span class="field-label">App version</span>
          <p class="muted small">Lift Log {__APP_VERSION__} · {__APP_BUILT__}</p>
        </div>
        <button type="button" class="btn-secondary" onClick={check} disabled={state === 'checking' || state === 'updating'}>
          <Icon name="rotate" size={16} /> Check for updates
        </button>
      </div>
      <p class="muted small" role="status">{state ? UPDATE_TEXT[state] : ''}</p>
    </div>
  );
}
