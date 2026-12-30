// Plans: list and switch, look at one, build or edit, and bring one in.
import { useEffect, useRef, useState } from 'preact/hooks';
import { useLive } from '../lib/useLive.js';
import { db, getMeta, setMeta, barWeights } from '../data/db.js';
import { breakable } from '../lib/breakable.js';
import { SharePlanButton } from './SharedPlan.jsx';
import { lostLink, payloadIn } from '../lib/planLink.js';
import { BarSettings } from '../ui/BarWeight.jsx';
import { UnitSetting, PlateSettings } from '../ui/UnitSettings.jsx';
import { useUnits } from '../data/units.js';
import {
  listPlans, loadPlan, setActivePlan, deletePlan, savePlan, planToDraft, versionsOf,
  listCustomExercises,
} from '../data/plans.js';
import {
  readCell, cellText, draftProblems, draftWarnings, draftFromText, draftFromRows, pickPlanSheet, rowsFromCsv, linkExercise,
} from '../data/planDraft.js';
import { formatTarget } from '../domain/workout.js';
import { formatSteps } from '../domain/pyramid.js';
import { Icon } from '../ui/Icon.jsx';
import { ExercisePicker } from '../ui/ExercisePicker.jsx';
import { AiImport } from './AiImport.jsx';
import { saveFile, loadTemplate } from '../lib/saveFile.js';
import { go, href } from '../router.js';
import { AI_IMPORT_ENABLED } from '../config.js';
import { ACCENTS, applyAccent } from '../lib/theme.js';
import { checkForUpdates } from '../lib/updates.js';

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const shortDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

function Header({ kicker, title, back }) {
  return (
    <header class="row-gap-12">
      {back && <a class="icon-btn" href={back} aria-label="Back"><Icon name="back" size={20} /></a>}
      <div class="stack-1">
        <div class="kicker">{kicker}</div>
        <h1 class="title">{title}</h1>
      </div>
    </header>
  );
}

// ---------- the Plans tab ----------

export function Plans() {
  const plans = useLive(listPlans);
  const weekStart = useLive(async () => (await getMeta('weekStart')) ?? 1);
  const accent = useLive(async () => (await getMeta('accent')) ?? 'green');
  const bars = useLive(barWeights);
  const units = useUnits();
  if (plans === undefined || weekStart === undefined || accent === undefined || bars === undefined || units === undefined) return <main class="screen" aria-busy="true" />;

  return (
    <main class="screen">
      <Header kicker="Your programme" title="Plans" />

      <section class="stack-3">
        <div class="row-gap-8">
          <a class="btn-primary grow" href={href('edit', 'new')}><Icon name="plus" size={18} strokeWidth={2.2} />Build a plan</a>
          <a class="btn-secondary grow" href={href('import')}><Icon name="upload" size={18} />Bring yours</a>
        </div>
      </section>

      {plans.length === 0 ? (
        <section class="card stack-3">
          <p class="muted body">No plans yet. Pick a ready-made one, build your own, or bring the plan you already follow: type or paste it, upload a spreadsheet, or take a photo.</p>
        </section>
      ) : (
        <section class="stack-3" aria-label="Your plans">
          {plans.map((p) => (
            <a key={p.id} class={`card link-card${p.active ? ' card-accent' : ''}`} href={href('plan', p.id)}>
              <div class="row-between">
                <div class="stack-1">
                  <div class="card-title">{breakable(p.name)}</div>
                  <div class="muted small">{p.dayCount} {p.dayCount === 1 ? 'day' : 'days'} · version {p.versionNo} · changed {shortDate.format(new Date(p.updatedAt))}</div>
                </div>
                {p.active ? <span class="tag">Active</span> : <Icon name="arrowRight" size={18} />}
              </div>
            </a>
          ))}
        </section>
      )}

      <a class="card link-card row-between account-link" href={href('starters')}>
        <div class="row-gap-12">
          <Icon name="star" size={20} />
          <div class="stack-1">
            <div class="name">Starter plans</div>
            <div class="muted small">Ready-made plans for 3, 4 or 5 days a week</div>
          </div>
        </div>
        <Icon name="arrowRight" size={18} />
      </a>

      <a class="card link-card row-between account-link" href={href('account')}>
        <div class="row-gap-12">
          <Icon name="cloud" size={20} />
          <div class="stack-1">
            <div class="name">Account &amp; backup</div>
            <div class="muted small">Sync between devices, download a backup or a spreadsheet</div>
          </div>
        </div>
        <Icon name="arrowRight" size={18} />
      </a>

      <a class="card link-card row-between account-link" href={href('help')}>
        <div class="row-gap-12">
          <Icon name="note" size={20} />
          <div class="stack-1">
            <div class="name">Help &amp; FAQ</div>
            <div class="muted small">How to log weights, supersets, plans and more</div>
          </div>
        </div>
        <Icon name="arrowRight" size={18} />
      </a>

      <section class="card stack-3">
        <h2 class="h2">Settings</h2>
        <label class="field">
          <span class="field-label">Week starts on</span>
          <select class="text-input" value={weekStart} onChange={(e) => setMeta('weekStart', Number(e.currentTarget.value))}>
            {WEEKDAYS.map((d, i) => <option key={d} value={(i + 1) % 7}>{d}</option>)}
          </select>
          <span class="field-hint">Used for "This week" and weekly totals.</span>
        </label>
        <div class="field">
          <span class="field-label" id="accent-label">Accent colour</span>
          <div class="swatches" role="radiogroup" aria-labelledby="accent-label">
            {ACCENTS.map(([k, label, hex]) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={accent === k}
                aria-label={label}
                class={`swatch${accent === k ? ' on' : ''}`}
                style={{ '--swatch': hex }}
                onClick={() => { applyAccent(k); setMeta('accent', k); }}
              >
                {accent === k && <Icon name="check" size={16} strokeWidth={2.6} />}
              </button>
            ))}
          </div>
        </div>
        <UnitSetting unit={units.app} />
        <BarSettings weights={bars} unit={units.app} />
        <PlateSettings app={units.app} />
        <WorkoutAids />
        <ShareName />
        <AppVersion />
      </section>
    </main>
  );
}

/** Device settings for workouts: screen on, and a sound and buzz when rest ends. */
function WorkoutAids() {
  const awake = useLive(async () => (await getMeta('keepAwake')) ?? true);
  const sound = useLive(async () => (await getMeta('restSound')) ?? true);
  if (awake === undefined || sound === undefined) return null;
  return (
    <fieldset class="field switches">
      <legend class="field-label">During workouts</legend>
      <label class="switch-row">
        <span>Keep the screen on</span>
        <input type="checkbox" role="switch" checked={awake} onChange={(e) => setMeta('keepAwake', e.currentTarget.checked)} />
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

// ---------- one plan ----------

export function PlanView({ id }) {
  const plan = useLive(() => loadPlan(id), [id]);
  const versions = useLive(() => versionsOf(id), [id]);
  const activeId = useLive(() => getMeta('activePlanId'));
  const trained = useLive(() => db.sessions.count());
  const [confirmDelete, setConfirmDelete] = useState(false);
  if (plan === undefined || versions === undefined || activeId === undefined) return <main class="screen" aria-busy="true" />;
  if (!plan) {
    return (
      <main class="screen">
        <Header kicker="Plan" title="Not found" back={href('plans')} />
        <p class="muted body">This plan no longer exists.</p>
      </main>
    );
  }
  const active = activeId === plan.id;

  return (
    <main class="screen">
      <Header kicker={active ? 'Active plan' : 'Plan'} title={breakable(plan.name)} back={href('plans')} />
      <div class="row-gap-8">
        {!active && <button class="btn-primary grow" onClick={() => setActivePlan(plan.id)}>Use this plan</button>}
        <a class="btn-secondary grow" href={href('edit', plan.id)}><Icon name="edit" size={16} />Edit</a>
      </div>

      {active && trained === 0 && (
        <section class="card card-accent stack-3">
          <div class="name">Your plan is saved</div>
          <a class="btn-primary" href={href('today')}>Go to your first workout <Icon name="arrowRight" size={18} strokeWidth={2.2} /></a>
        </section>
      )}

      {plan.days.map((d) => (
        <section key={d.id} class="card list">
          <div class="list-row"><div class="kicker">Day {d.position + 1}</div><div class="name">{d.name}</div></div>
          {d.exercises.map((e) => (
            <div key={e.id} class="list-row stack-1">
              <div class="row-between">
                <span>{e.group ? <span class="tag tag-left">{e.group}</span> : null}{e.name}</span>
                <span class="muted small nowrap">{e.steps?.length ? formatSteps(e.steps) : formatTarget(e.sets, e.target)}</span>
              </div>
              {e.notes && <div class="muted small">{e.notes}</div>}
            </div>
          ))}
        </section>
      ))}

      <SharePlanButton name={plan.name} makeDraft={() => planToDraft(plan)} />

      <section class="card stack-2">
        <h2 class="h2">Versions</h2>
        <p class="muted small">Each save keeps the old version, so past workouts always show what you planned then.</p>
        {versions.map((v) => (
          <div key={v.id} class="row-between small">
            <span>Version {v.versionNo}{v.id === plan.version.id ? ' · current' : ''}</span>
            <span class="muted">{sourceLabel(v.source)} · {shortDate.format(new Date(v.createdAt))}</span>
          </div>
        ))}
      </section>

      {!confirmDelete ? (
        <button class="btn-ghost" onClick={() => setConfirmDelete(true)}><Icon name="trash" size={16} />Delete this plan</button>
      ) : (
        <div class="card stack-3" role="alert">
          <div class="body">Delete "{plan.name}" and all its versions? Workouts you've logged stay in History. This can't be undone.</div>
          <div class="row-gap-8">
            <button class="btn-secondary grow" onClick={() => setConfirmDelete(false)}>Keep it</button>
            <button class="btn-danger grow" onClick={async () => { await deletePlan(plan.id); go('plans'); }}>Delete</button>
          </div>
        </div>
      )}
    </main>
  );
}

function sourceLabel(s) {
  return { example: 'Example', editor: 'Edited here', text: 'From text', spreadsheet: 'From a spreadsheet', ai: 'Read by AI', shared: 'Shared with you', starter: 'Starter plan' }[s] ?? 'Saved';
}

// ---------- build or edit ----------

/** reps, time or distance: what a target counts. */
const targetFamily = (t) => (t?.kind === 'time' ? 'time' : t?.kind === 'distance' ? 'distance' : 'reps');

/** A sensible starting target for a newly chosen exercise. */
function defaultTargetFor(kind) {
  if (kind === 'time') return { sets: 1, target: { kind: 'time', min: 600, max: 600 }, steps: null, stepLoads: null };
  if (kind === 'distance') return { sets: 1, target: { kind: 'distance', min: 40, max: 40 }, steps: null, stepLoads: null };
  return { sets: 3, target: { kind: 'reps', min: 8, max: 10, perSide: false }, steps: null, stepLoads: null };
}

const emptyExercise = () => ({ name: '', libKey: null, kind: 'weighted', sets: 3, target: { kind: 'reps', min: 8, max: 10, perSide: false }, steps: null, stepLoads: null, group: null, notes: '' });

/** Where an unsaved draft is kept, so a reload or a call doesn't lose it. */
const draftKey = (id) => `draft:${id}`;

const uid = () => Math.random().toString(36).slice(2, 10);
/** Gives days and exercises a stable id for the screen, so reordering keeps what's typed with the right row. */
function withUids(state) {
  for (const d of state.draft.days) {
    d.uid ??= uid();
    for (const e of d.exercises) e.uid ??= uid();
  }
  return state;
}

export function PlanEditor({ id }) {
  const isNew = id === 'new';
  const [state, setState] = useState(null); // { draft, issues, source }
  const [problems, setProblems] = useState([]);
  const [saving, setSaving] = useState(false);
  const savingNow = useRef(false);
  const [picker, setPicker] = useState(null); // { day, index|null }
  const top = useRef(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      let saved = await getMeta(draftKey(id));
      // A blank draft (saved just by opening the editor, as older versions did) isn't work to resume.
      const blank = (d) => !d?.name?.trim() && (d?.days ?? []).every((day, i) => !day.exercises?.length && (!day.name?.trim() || day.name === `Day ${i + 1}`));
      if (saved && isNew && !saved.fresh && blank(saved.draft)) { await setMeta(draftKey(id), null); saved = null; }
      // A draft just handed over by an import is new; one left from before is "resumed".
      if (saved) { if (alive) setState(withUids({ ...saved, resumed: !saved.fresh, fresh: false, dirty: true })); return; }
      if (isNew) { if (alive) setState(withUids({ draft: { name: '', days: [{ name: 'Day 1', exercises: [] }] }, issues: [], source: 'editor' })); return; }
      const plan = await loadPlan(id);
      if (alive) setState(plan ? withUids({ draft: planToDraft(plan), issues: [], source: 'editor' }) : { missing: true });
    })();
    return () => { alive = false; };
  }, [id]);

  // Keep the work-in-progress on the device as it changes. Only once something has been changed:
  // just opening the editor and leaving shouldn't come back as "unsaved changes from earlier".
  useEffect(() => {
    if (!state || state.missing || !state.dirty) return undefined;
    const { resumed, ...keep } = state;
    const t = setTimeout(() => setMeta(draftKey(id), keep), 400);
    return () => clearTimeout(t);
  }, [state]);

  if (!state) return <main class="screen" aria-busy="true" />;
  if (state.missing) {
    return (
      <main class="screen">
        <Header kicker="Edit plan" title="Not found" back={href('plans')} />
        <p class="muted body">This plan no longer exists.</p>
      </main>
    );
  }

  const { draft, issues } = state;
  const jumpTo = (exUid) => {
    const el = document.getElementById(`ex-${exUid}`);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.classList.add('flash');
    setTimeout(() => el.classList.remove('flash'), 1600);
    el.querySelector('input')?.focus({ preventScroll: true });
  };
  const update = (fn) => setState((s) => {
    const next = structuredClone(s.draft);
    fn(next);
    return { ...s, draft: next, dirty: true };
  });
  const back = isNew ? href('plans') : href('plan', id);

  const cancel = async () => { await setMeta(draftKey(id), null); window.location.hash = back; };
  const save = async () => {
    const p = draftProblems(draft);
    const cellErrors = draft.days.flatMap((d) => d.exercises).filter((e) => e.cellError).map((e) => `${e.name || 'An exercise'}: ${e.cellError}`);
    const all = [...p, ...cellErrors];
    setProblems(all);
    if (all.length) { top.current?.scrollIntoView({ behavior: 'smooth' }); return; }
    if (savingNow.current) return; // a double tap
    savingNow.current = true;
    setSaving(true);
    try {
      // savePlan keeps only the plan's own fields, so screen-only ones (uid, typed text) drop away.
      const { planId } = await savePlan(draft, { planId: isNew ? null : id, source: isNew ? state.source : 'editor' });
      await setMeta(draftKey(id), null);
      go('plan', planId);
    } catch (e) {
      setProblems([e.message]);
      top.current?.scrollIntoView({ behavior: 'smooth' });
    } finally {
      savingNow.current = false;
      setSaving(false);
    }
  };

  const pick = (ex) => {
    const { day, index } = picker;
    update((d) => {
      const list = d.days[day].exercises;
      if (index === null) {
        const fresh = emptyExercise();
        fresh.uid = uid();
        fresh.name = ex.name;
        fresh.libKey = ex.custom ? null : ex.key;
        fresh.kind = ex.kind;
        Object.assign(fresh, defaultTargetFor(ex.kind));
        list.push(fresh);
      } else {
        const old = list[index];
        Object.assign(old, { name: ex.name, libKey: ex.custom ? null : ex.key, kind: ex.kind });
        // A timed or distance exercise can't keep a reps target (and the other way round).
        if (targetFamily(old.target) !== targetFamily({ kind: ex.kind === 'time' ? 'time' : ex.kind === 'distance' ? 'distance' : 'reps' })) {
          Object.assign(old, defaultTargetFor(ex.kind), { cellText: null, cellError: null });
        }
      }
    });
    setPicker(null);
  };

  return (
    <main class="screen editor">
      <div ref={top} />
      <Header kicker={isNew ? 'New plan' : 'Edit plan'} title={draft.name || 'Untitled plan'} back={back} />

      {state.resumed && (
        <section class="card stack-2" role="status">
          <div class="body">You have unsaved changes from earlier, so you're picking up where you left off.</div>
          <div class="row-gap-8">
            <button class="btn-small" onClick={() => setState((s) => ({ ...s, resumed: false }))}>Continue</button>
            <button class="btn-small" onClick={async () => { await setMeta(draftKey(id), null); window.location.reload(); }}>Start over</button>
          </div>
        </section>
      )}

      {isNew && state.source !== 'editor' && (
        <section class="card card-accent stack-1" aria-label="One more step">
          <div class="name">One more step: save your plan</div>
          <p class="small">Check the days and exercises below, then tap <strong>Save plan</strong> at the bottom. It isn't saved yet.</p>
        </section>
      )}

      {issues.length > 0 && (
        <section class="card stack-2" aria-label="Check these">
          <div class="row-between">
            <h2 class="h2">Check these</h2>
            <button class="btn-small" onClick={() => setState((s) => ({ ...s, issues: [] }))}>Done</button>
          </div>
          <p class="muted small">Your plan is below. These need a quick fix: tap one to go to it. Exercises still missing sets or reps are marked in the plan.</p>
          <ul class="issues">{issues.map((i) => {
            const target = i.name && draft.days.flatMap((d) => d.exercises).find((e) => e.name === i.name);
            return (
              <li key={`${i.row}-${i.message}`}>
                {target ? <button class="issue-link" onClick={() => jumpTo(target.uid)}>{i.message}</button> : i.message}
              </li>
            );
          })}</ul>
          {state.source === 'text' && state.sourceText && AI_IMPORT_ENABLED && (
            <button class="btn-secondary" onClick={() => {
              try { sessionStorage.setItem('liftlog-ai-text', state.sourceText); } catch { /* private mode */ }
              go('import');
            }}><Icon name="sparkle" size={16} />Let AI read it instead</button>
          )}
        </section>
      )}

      {problems.length > 0 && (
        <section class="card stack-2 card-warn" role="alert">
          <h2 class="h2">Before saving</h2>
          <ul class="issues">{problems.map((p) => <li key={p}>{p}</li>)}</ul>
        </section>
      )}

      {draftWarnings(draft).length > 0 && (
        <section class="card stack-2" aria-label="Worth a look">
          <h2 class="h2">Worth a look</h2>
          <ul class="issues">{draftWarnings(draft).map((w) => <li key={w}>{w}</li>)}</ul>
        </section>
      )}

      <label class="field">
        <span class="field-label">Plan name</span>
        <input class="text-input" value={draft.name} maxLength={60} placeholder="e.g. Push pull legs" aria-invalid={problems.includes('Give the plan a name.') && !draft.name.trim()} onInput={(e) => { const v = e.currentTarget.value; update((d) => { d.name = v; }); }} />
      </label>

      {draft.days.map((day, di) => (
        <section key={day.uid} class="card stack-3" aria-label={`Day ${di + 1}`}>
          <div class="stack-2">
            <div class="row-between">
              <label class="field-label" for={`day-${day.uid}`}>Day {di + 1}</label>
              <div class="row-gap-4">
                <button class="icon-btn small" aria-label={`Move ${day.name || `day ${di + 1}`} up`} disabled={di === 0} onClick={() => update((d) => { d.days.splice(di - 1, 0, d.days.splice(di, 1)[0]); })}><Icon name="up" size={16} /></button>
                <button class="icon-btn small" aria-label={`Move ${day.name || `day ${di + 1}`} down`} disabled={di === draft.days.length - 1} onClick={() => update((d) => { d.days.splice(di + 1, 0, d.days.splice(di, 1)[0]); })}><Icon name="down" size={16} /></button>
                <button class="icon-btn small" aria-label={`Remove ${day.name || `day ${di + 1}`}`} onClick={() => update((d) => { d.days.splice(di, 1); })}><Icon name="trash" size={16} /></button>
              </div>
            </div>
            <input id={`day-${day.uid}`} class="text-input" value={day.name} maxLength={80} onInput={(e) => { const v = e.currentTarget.value; update((d) => { d.days[di].name = v; }); }} />
          </div>

          {day.exercises.map((ex, ei) => (
            <ExerciseRow
              key={ex.uid}
              ex={ex}
              first={ei === 0}
              last={ei === day.exercises.length - 1}
              onChange={(fn) => update((d) => fn(d.days[di].exercises[ei]))}
              onMove={(dir) => update((d) => { const l = d.days[di].exercises; l.splice(ei + dir, 0, l.splice(ei, 1)[0]); })}
              onRemove={() => update((d) => { d.days[di].exercises.splice(ei, 1); })}
              onRename={() => setPicker({ day: di, index: ei })}
            />
          ))}
          <button class="btn-secondary" onClick={() => setPicker({ day: di, index: null })}><Icon name="plus" size={16} strokeWidth={2.2} />Add exercise</button>
        </section>
      ))}

      <button class="btn-ghost" onClick={() => update((d) => { d.days.push({ uid: uid(), name: `Day ${d.days.length + 1}`, exercises: [] }); })}><Icon name="plus" size={16} />Add a day</button>

      <div class="save-bar">
        <button class="btn-secondary grow" onClick={cancel}>Cancel</button>
        <button class="btn-primary grow" disabled={saving} onClick={save}>{isNew ? 'Save plan' : 'Save as new version'}</button>
      </div>

      {picker && (
        <ExercisePicker
          title={picker.index === null ? 'Add an exercise' : 'Change exercise'}
          onClose={() => setPicker(null)}
          onPick={pick}
        />
      )}
    </main>
  );
}

const GROUPS = ['', 'A', 'B', 'C', 'D', 'E', 'F'];

function ExerciseRow({ ex, first, last, onChange, onMove, onRemove, onRename }) {
  const [text, setText] = useState(ex.cellText ?? cellText(ex));
  const [showNotes, setShowNotes] = useState(!!ex.notes);
  // When the exercise is swapped for one that counts differently, show its new target.
  useEffect(() => { if (!ex.cellText) setText(cellText(ex)); }, [ex.name, ex.target?.kind]);
  const missing = !ex.sets || !ex.target || ex.target.kind === 'text';

  const commit = (value) => {
    const r = readCell(value);
    onChange((e) => {
      e.cellText = value;
      if (!r.ok) { e.cellError = r.error; return; }
      e.cellError = null;
      e.sets = r.sets;
      e.target = r.target;
      e.steps = r.steps;
      if (!r.steps) e.stepLoads = null;
      // A time or distance target changes how it's logged.
      e.kind = linkExercise(e.name, r.target).kind;
    });
  };

  return (
    <div class={`ed-ex${missing ? ' needs' : ''}`} id={`ex-${ex.uid}`}>
      <div class="row-between">
        <button class="ed-name" onClick={onRename} aria-label={`Change exercise ${ex.name || 'with no name'}`}>
          <span>{ex.group ? <span class="tag tag-left">{ex.group}</span> : null}{ex.name || 'Choose exercise'}</span>
          {!ex.libKey && ex.name && <span class="muted small">Not in the library · tap to pick a match</span>}
        </button>
        <div class="row-gap-4">
          <button class="icon-btn small" aria-label={`Move ${ex.name} up`} disabled={first} onClick={() => onMove(-1)}><Icon name="up" size={16} /></button>
          <button class="icon-btn small" aria-label={`Move ${ex.name} down`} disabled={last} onClick={() => onMove(1)}><Icon name="down" size={16} /></button>
          <button class="icon-btn small" aria-label={`Remove ${ex.name}`} onClick={onRemove}><Icon name="trash" size={16} /></button>
        </div>
      </div>
      <div class="ed-fields">
        <label class="field grow">
          <span class="field-label">Sets × reps</span>
          <input
            class="text-input"
            value={text}
            placeholder="3x8-10"
            aria-label={`Sets and reps for ${ex.name}`}
            aria-invalid={!!ex.cellError}
            onInput={(e) => { setText(e.currentTarget.value); if (ex.cellError && readCell(e.currentTarget.value).ok) commit(e.currentTarget.value); }}
            onBlur={() => commit(text)}
          />
        </label>
        <label class="field ed-group">
          <span class="field-label">Superset</span>
          <select class="text-input" value={ex.group ?? ''} aria-label={`Superset group for ${ex.name}`} onChange={(e) => { const v = e.currentTarget.value || null; onChange((x) => { x.group = v; }); }}>
            {GROUPS.map((g) => <option key={g} value={g}>{g || 'None'}</option>)}
          </select>
        </label>
      </div>
      {ex.group && <div class="field-hint">Superset {ex.group}: done back to back with the other {ex.group} exercises next to it. Rest comes after the last one.</div>}
      {ex.cellError
        ? <div class="field-msg">{ex.cellError}</div>
        : missing
          ? <div class="field-msg">Add sets and reps, like 3x8-10</div>
          : <div class="field-hint">{ex.steps?.length ? `Pyramid ${formatSteps(ex.steps)}` : formatTarget(ex.sets, ex.target)}</div>}
      {showNotes ? (
        <label class="field">
          <span class="field-label">Notes</span>
          <input class="text-input" value={ex.notes} maxLength={280} placeholder="e.g. Rest 2 min · slow on the way down" onInput={(e) => { const v = e.currentTarget.value; onChange((x) => { x.notes = v; }); }} />
        </label>
      ) : (
        <button class="link-btn" onClick={() => setShowNotes(true)}>+ Add a note (rest time, cues)</button>
      )}
    </div>
  );
}

// ---------- bring a plan in ----------

// Notes handed from the editor's "Let AI read it instead" (kept for this tab only).
const AI_HANDOFF = 'liftlog-ai-text';
const takeHandoff = () => { try { const t = sessionStorage.getItem(AI_HANDOFF); sessionStorage.removeItem(AI_HANDOFF); return t; } catch { return null; } };

export function ImportPlan() {
  const [handoff] = useState(takeHandoff);
  const [mode, setMode] = useState(handoff ? 'ai' : 'text');
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const openInEditor = async (draft, issues, source, name = '', sourceText = '') => {
    if (!draft.days.length) { setError(issues.map((i) => i.message).join(' ') || 'No exercises found.'); return; }
    await setMeta(draftKey('new'), { draft: { ...draft, name: draft.name || name }, issues, source, sourceText, fresh: true });
    go('edit', 'new');
  };

  const readText = async () => {
    setError('');
    if (!text.trim()) { setError('Type or paste your plan first'); return; }
    // A shared plan's link pasted here opens that plan.
    const shared = payloadIn(text);
    if (shared) { go('shared', shared); return; }
    if (lostLink(text)) { setError('The plan\'s link is missing here. Open the plan, tap "Copy link", and paste that.'); return; }
    const custom = await listCustomExercises();
    const { draft, issues } = draftFromText(text, custom);
    await openInEditor(draft, issues, 'text', '', text);
  };

  const readFile = async (file) => {
    setError('');
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { setError('That file is over 5 MB. A plan sheet is usually much smaller.'); return; }
    setBusy(true);
    try {
      const custom = await listCustomExercises();
      let rows;
      if (/\.csv$/i.test(file.name) || file.type === 'text/csv') {
        rows = rowsFromCsv(await file.text());
      } else if (/\.xlsx$/i.test(file.name)) {
        const { default: readAll } = await import('read-excel-file/browser');
        const sheet = pickPlanSheet(await readAll(file));
        rows = sheet?.data ?? [];
      } else {
        setError('Choose an .xlsx or .csv file. For a photo, use "Photo or messy notes".');
        return;
      }
      const { draft, issues } = draftFromRows(rows, custom);
      await openInEditor(draft, issues, 'spreadsheet', file.name.replace(/\.(xlsx|csv)$/i, '').replace(/^Lift[_ ]Log[_ ]plan[_ -]*/i, '').replace(/_/g, ' '));
    } catch (e) {
      console.error('[liftlog] import failed', e);
      setError("We couldn't read that file. Is it an Excel (.xlsx) or CSV file?");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main class="screen">
      <Header kicker="Bring your plan" title="Import" back={href('plans')} />
      <div class="segmented" role="tablist" aria-label="How to bring your plan">
        {[['text', 'text', 'Type or paste'], ['file', 'upload', 'Spreadsheet'], ['ai', 'sparkle', 'Photo or messy notes']].map(([k, icon, label]) => (
          <button key={k} role="tab" aria-selected={mode === k} class={mode === k ? 'on' : ''} onClick={() => { setMode(k); setError(''); if (k === 'file') loadTemplate().catch(() => {}); }}>
            <Icon name={icon} size={16} />{label}
          </button>
        ))}
      </div>

      {mode === 'text' && (
        <section class="card stack-3">
          <p class="muted body">One exercise per line, with its sets and reps. Put each day's name on its own line. Got a shared plan link? Paste it here.</p>
          <pre class="example">{'Monday – Upper\nIncline DB press 3x8-10 rest 2 min\nPull-ups 3 x AMRAP\nSquat 10,8,8,6\nCurl 3x12 + Pushdown 3x12\n\nDay 2:\nLeg press 4 sets of 10\nSuperset:\nLeg curl 3x12\nCalf raise 3x15'}</pre>
          <p class="muted small"><strong>Supersets</strong> (done back to back, rest after the last one): join them with “+” on one line, or write “Superset:” and list them underneath, then leave a blank line. Pyramids: reps per set with commas, like 10,8,8,6.</p>
          <label class="field">
            <span class="field-label">Your plan</span>
            <textarea class="text-input" value={text} aria-invalid={!!error} onInput={(e) => { setText(e.currentTarget.value); if (error) setError(''); }} />
            {error && <span class="field-msg">{error}</span>}
          </label>
          <button class="btn-primary" onClick={readText}>Read it</button>
          <p class="muted small">Read on your phone, nothing is sent anywhere. Anything unclear is listed for you to check.</p>
        </section>
      )}

      {mode === 'file' && (
        <section class="card stack-3">
          <p class="muted body">Use the Lift Log template, or any sheet with Exercise, Sets × reps and Notes columns.</p>
          <button class="btn-secondary" onClick={async () => {
            setError('');
            try { await saveFile('Lift Log plan template.xlsx', await loadTemplate()); } catch (e) { setError(e.message); }
          }}><Icon name="down" size={16} />Get the template</button>
          <label class={`btn-primary file-btn${busy ? ' disabled' : ''}`}>
            <Icon name="upload" size={18} />{busy ? 'Reading…' : 'Choose a file'}
            <input type="file" accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" disabled={busy} onChange={(e) => readFile(e.currentTarget.files?.[0])} />
          </label>
          {error && <span class="field-msg">{error}</span>}
          <p class="muted small">Read on your phone, nothing is uploaded.</p>
        </section>
      )}

      {mode === 'ai' && <AiImport initialText={handoff ?? ''} onDraft={(draft, issues) => openInEditor(draft, issues, 'ai')} />}
    </main>
  );
}
