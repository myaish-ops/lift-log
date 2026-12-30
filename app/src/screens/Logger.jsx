import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { useLive } from '../lib/useLive.js';
import { db, getMeta, setMeta, barWeights, gymPlates } from '../data/db.js';
import { BarAsk } from '../ui/BarWeight.jsx';
import {
  loadSession, exposuresFor, addSet, updateSet, removeSet, completeSet, uncompleteSet, addWarmups, finishSession, discardSession, swapExercise,
  addExercise, moveExercise, setSkipped, removeExercise,
} from '../data/sessions.js';
import { formatSteps, stepHint } from '../domain/pyramid.js';
import { ExercisePicker } from '../ui/ExercisePicker.jsx';
import { ExerciseOptions } from '../ui/ExerciseOptions.jsx';
import { loadExercisePrefs } from '../data/exercisePrefs.js';
import { formatTarget, restFromNotes, beatsLastTime, groupSupersets } from '../domain/workout.js';
import { whatToBeat } from '../domain/progression.js';
import { isComparable, countedSets } from '../domain/sets.js';
import { checkField, missingMessage } from '../domain/validate.js';
import { Icon } from '../ui/Icon.jsx';
import { go, href } from '../router.js';
import { platesFor, barTypeOf, barShown, barChoices, platesOwned } from '../domain/plates.js';
import { warmupSets } from '../domain/warmup.js';
import { fmtW, toShown, toKg } from '../domain/units.js';
import { useUnits, setExerciseUnit } from '../data/units.js';
import { liftFor } from '../data/progress.js';
import { useWakeLock } from '../lib/wakeLock.js';

const pastDay = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });

export function Logger({ id }) {
  const session = useLive(() => loadSession(id), [id]);
  const lastTimes = useLive(async () => {
    const s = await db.sessions.get(id);
    if (!s) return {};
    const ses = await db.sessionExercises.where('sessionId').equals(id).toArray();
    const out = {};
    for (const se of ses) {
      const history = (await exposuresFor(se, { excludeSessionId: id, before: s.status === 'in_progress' ? undefined : s.startedAt })).filter(isComparable);
      out[se.id] = history.at(-1) ?? null;
    }
    return out;
  }, [id]);
  const prefs = useLive(loadExercisePrefs, []);
  const [adding, setAdding] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [confirmEmpty, setConfirmEmpty] = useState(false);
  const keepAwake = useLive(async () => (await getMeta('keepAwake')) ?? true, []);
  const bars = useLive(barWeights, []);
  const plates = useLive(gymPlates, []);
  const units = useUnits();
  useWakeLock(keepAwake === true && session?.status === 'in_progress');

  if (session === undefined || lastTimes === undefined || units === undefined || plates === undefined || prefs === undefined) return <main class="screen" aria-busy="true" />;
  if (session === null) {
    return (
      <main class="screen">
        <p class="muted body">This workout no longer exists.</p>
        <a class="btn-secondary" href={href('today')}>Back to Today</a>
      </main>
    );
  }

  const done = session.exercises.flatMap((e) => e.sets).filter((s) => s.completed && s.kind === 'working').length;
  // A skipped exercise only counts the sets done before it was skipped.
  const total = session.exercises.flatMap((e) => e.sets.filter((s) => s.kind === 'working' && (!e.skipped || s.completed))).length;
  const late = session.status === 'late';
  const editingPast = session.status === 'completed';
  const live = session.status === 'in_progress';
  // Each kind of bar is asked about once, on the first exercise that uses it.
  const askFor = new Set();
  if (bars && live) {
    const seen = new Set();
    for (const e of session.exercises) {
      const type = barTypeFor(e);
      if (type && bars[type] === undefined && !seen.has(type)) { seen.add(type); askFor.add(e.id); }
    }
  }

  const blocks = groupSupersets(session.exercises);
  const cardProps = (ex, block) => ({
    ex, last: lastTimes[ex.id], unit: units.of(ex.historyKey), gym: plates, bars: bars ?? {}, askBar: askFor.has(ex.id),
    machineNote: prefs.note(ex.historyKey), ownRest: prefs.rest(ex.historyKey), first: block === blocks[0], lastOne: block === blocks.at(-1),
  });

  const finish = async () => {
    if (!editingPast && done === 0 && !confirmEmpty) { setConfirmEmpty(true); document.querySelector('main')?.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    if (!editingPast) await finishSession(id);
    go('summary', id);
  };

  return (
    <main class="screen logger">
      <header class="logger-head">
        <a class="icon-btn" href={editingPast ? href('session', id) : href(late ? 'history' : 'today')} aria-label={editingPast ? 'Back to session' : late ? 'Back to History' : 'Back to Today'}>
          <Icon name="back" size={20} />
        </a>
        <div class="logger-title">
          <div class="name">{session.dayName}</div>
          <div class="muted small">{editingPast ? 'Editing a past session' : late ? `Missed, ${pastDay.format(new Date(`${session.localDate}T12:00:00`))}` : <Elapsed since={session.startedAt} />} · {done}/{total} sets</div>
        </div>
        <button class="btn-light" onClick={finish}>{editingPast ? 'Done' : late ? 'Save' : 'Finish'}</button>
      </header>

      {confirmEmpty && (
        <section class="card card-warn stack-3" role="alert">
          <div class="body">No sets are ticked yet. Finish anyway, or discard this workout?</div>
          <div class="row-gap-8">
            <button class="btn-secondary grow" onClick={() => setConfirmEmpty(false)}>Keep logging</button>
            <button class="btn-secondary grow" onClick={finish}>Finish anyway</button>
          </div>
          <button class="btn-ghost" onClick={async () => { await discardSession(id); go(late ? 'history' : 'today'); }}>Discard workout</button>
        </section>
      )}

      {live && <RestTimer />}

      {session.exercises.length === 0 && <p class="muted body card">Add the exercises you did, then your sets.</p>}

      {blocks.map((block) => (block.group ? (
        <section key={block.key} class="superset" aria-label={`Superset ${block.group}`}>
          <div class="kicker row-gap superset-label"><Icon name="link" size={13} strokeWidth={2.2} />Superset {block.group} · rest after the last one</div>
          {block.items.map((ex, i) => (
            <ExerciseCard key={ex.id} {...cardProps(ex, block)} noRest={i < block.items.length - 1} />
          ))}
        </section>
      ) : (
        <ExerciseCard key={block.key} {...cardProps(block.items[0], block)} />
      )))}

      <button class="btn-secondary" onClick={() => setAdding(true)}><Icon name="plus" size={16} strokeWidth={2.2} />Add an exercise</button>
      {adding && (
        <ExercisePicker
          title="Add an exercise"
          note={live && session.planId ? 'Added to this workout. At the end you can add it to your plan too.' : 'Added to this workout.'}
          onClose={() => setAdding(false)}
          onPick={async (ex) => {
            setAdding(false);
            const added = await addExercise(id, ex);
            setTimeout(() => document.getElementById(`log-${added}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 200);
          }}
        />
      )}

      {!editingPast && (
        <section class="stack-3">
          {!confirmDiscard ? (
            <button class="btn-ghost" onClick={() => setConfirmDiscard(true)}>Discard this workout</button>
          ) : (
            <div class="card stack-3" role="alert">
              <div class="body">Discard this workout? Its sets will be deleted. This can't be undone.</div>
              <div class="row-gap-8">
                <button class="btn-secondary grow" onClick={() => setConfirmDiscard(false)}>Keep it</button>
                <button class="btn-danger grow" onClick={async () => { await discardSession(id); go(late ? 'history' : 'today'); }}>Discard</button>
              </div>
            </div>
          )}
        </section>
      )}
    </main>
  );
}

function Elapsed({ since }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(t);
  }, []);
  const mins = Math.max(0, Math.floor((now - Date.parse(since)) / 60000));
  return <>{mins < 60 ? `${mins} min` : `${Math.floor(mins / 60)} h ${mins % 60} min`}</>;
}

// ---------- rest timer ----------

let audioCtx = null;
function unlockAudio() {
  try {
    audioCtx ??= new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
  } catch { /* no audio */ }
}
/** Three short rising pips: easy to hear over gym music, over in under a second. */
function beep() {
  try {
    if (!audioCtx) return;
    const t0 = audioCtx.currentTime;
    [[0, 784], [0.22, 988], [0.44, 1319]].forEach(([at, hz]) => {
      const o = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      o.frequency.value = hz;
      g.gain.setValueAtTime(0.0001, t0 + at);
      g.gain.exponentialRampToValueAtTime(0.35, t0 + at + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + 0.18);
      o.connect(g).connect(audioCtx.destination);
      o.start(t0 + at);
      o.stop(t0 + at + 0.2);
    });
  } catch { /* no audio */ }
}

function RestTimer() {
  const rest = useLive(() => getMeta('rest'), []);
  const [now, setNow] = useState(Date.now());
  const rang = useRef(null);

  useEffect(() => {
    if (!rest) return undefined;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [rest?.endAt]);

  useEffect(() => {
    if (rest && now >= rest.endAt && rang.current !== rest.endAt) {
      rang.current = rest.endAt;
      if (now - rest.endAt > 15_000) return; // back from another app long after the rest ended
      getMeta('restSound').then((on) => {
        if (on === false) return;
        beep();
        navigator.vibrate?.([200, 100, 200]);
      });
    }
  }, [now, rest]);

  if (!rest || now - rest.endAt > 10 * 60_000) return null;
  const left = Math.max(0, Math.ceil((rest.endAt - now) / 1000));
  const over = left === 0;
  const pct = Math.min(100, Math.max(0, 100 - (left / rest.totalS) * 100));
  const mmss = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;

  return (
    <section class={`card rest${over ? ' rest-over' : ''}`} role="timer" aria-live={over ? 'assertive' : 'off'} aria-label={over ? 'Rest over' : `Rest, ${mmss} left`}>
      <div class="rest-ring" aria-hidden="true">
        <svg class="ring" viewBox="0 0 48 48" width="48" height="48">
          <circle class="rest-ring-track" cx="24" cy="24" r="20" />
          <circle class="rest-ring-fill" cx="24" cy="24" r="20" pathLength="100" style={{ strokeDashoffset: `${over ? 0 : pct}` }} />
        </svg>
        <Icon name="timer" size={16} />
      </div>
      <div class="grow stack-1">
        <span class="kicker">Rest</span>
        <span class="rest-time">{over ? 'Go' : mmss}</span>
      </div>
      {!over && (
        <button class="btn-small" onClick={() => setMeta('rest', { endAt: rest.endAt + 30000, totalS: rest.totalS + 30 })}>+30 s</button>
      )}
      <button class="btn-small" onClick={() => setMeta('rest', null)}>{over ? 'Close' : 'Skip'}</button>
    </section>
  );
}

// ---------- one exercise ----------

/** The kind of bar this exercise loads, or null. */
const barTypeFor = (ex) => (ex.kind === 'weighted' && ex.libKey ? barTypeOf(liftFor(`k:${ex.libKey}`)) : null);

/** Saves a box still being typed in: on iPhone, tapping a button doesn't always close the keyboard. */
const saveTyping = () => document.activeElement?.blur?.();

function ExerciseCard({ ex, last, noRest = false, unit, gym, bars, askBar = false, machineNote, ownRest, first, lastOne }) {
  const [options, setOptions] = useState(false);
  const [changingBar, setChangingBar] = useState(false);
  const [showNotes, setShowNotes] = useState(false);
  const [swapping, setSwapping] = useState(false);
  const lastWorking = last ? countedSets(last) : [];
  const steps = ex.steps?.length ? ex.steps : null;
  const hint = last && !steps ? whatToBeat(last, ex.target, { kind: ex.kind, unit }) : null;
  const other = unit === 'lb' ? 'kg' : 'lb';
  let n = 0;
  const rows = ex.sets.map((s) => {
    if (s.kind === 'working') n += 1;
    return { set: s, label: s.kind === 'warmup' ? 'W' : s.kind === 'drop' ? 'D' : String(n), workingIndex: s.kind === 'working' ? n - 1 : null };
  });
  const planRest = restFromNotes(ex.notes, ex.kind === 'time' || ex.kind === 'distance' ? 90 : 120);
  const rest = noRest ? 0 : ownRest ?? planRest;
  const anyDone = ex.sets.some((s) => s.completed);
  const lift = ex.libKey ? liftFor(`k:${ex.libKey}`) : null;
  // Plate helper: the weight of the next set to do (typed, or last time's), else the last one done.
  let plateKg = null;
  const barType = barTypeFor(ex);
  if (barType) {
    const open = rows.find((r) => r.set.kind === 'working' && !r.set.completed);
    plateKg = open ? open.set.loadKg ?? lastWorking[open.workingIndex]?.loadKg ?? null : null;
    if (plateKg === null) plateKg = [...ex.sets].reverse().find((x) => x.completed && x.loadKg)?.loadKg ?? null;
  }
  const bar = barType ? (bars[barType] === undefined ? barChoices(barType, unit).standard : barShown(bars[barType], unit)) : 0;
  const owned = platesOwned(gym[unit], unit);
  // Dumbbells are logged as the weight of one dumbbell.
  const each = ex.kind === 'weighted' && (lift?.equipment === 'dumbbell' || (!lift && /\b(dumb+ell|db)\b/i.test(ex.name)));
  const plateW = plateKg ? toShown(plateKg, unit) : null;
  const plates = plateW ? platesFor(plateW, bar, owned) : null;
  // Warm-ups on request: from the first working weight (typed, last time's, or the plan's).
  const canWarm = ex.kind === 'weighted' && !anyDone && !ex.sets.some((s) => s.kind === 'warmup');
  const firstWork = rows.find((r) => r.set.kind === 'working');
  const workKg = firstWork ? firstWork.set.loadKg ?? lastWorking[0]?.loadKg ?? ex.stepLoads?.[0] ?? null : null;
  const warm = canWarm && workKg ? warmupSets(toShown(workKg, unit), { unit, bar: barType ? bar : null, plates: owned }) : [];

  const repeatLast = async () => {
    const working = ex.sets.filter((s) => s.kind === 'working');
    for (const [i, s] of working.entries()) {
      const l = lastWorking[i];
      if (!l || s.completed || s.reps !== null || s.loadKg !== null || s.durationS !== null || s.distanceM !== null) continue;
      await updateSet(s.id, { loadKg: l.loadKg ?? null, reps: l.reps ?? null, durationS: l.durationS ?? null, distanceM: l.distanceM ?? null });
    }
  };

  if (ex.skipped) {
    const kept = ex.sets.filter((s) => s.completed && s.kind === 'working').length;
    return (
      <section class="card row-between skipped" aria-label={ex.name} id={`log-${ex.id}`}>
        <div class="stack-1">
          <h2 class="h2">{ex.name}</h2>
          <div class="muted small">Skipped today{kept ? ` · ${kept} ${kept === 1 ? 'set' : 'sets'} kept` : ''}</div>
        </div>
        <button class="btn-small" aria-label={`Bring back ${ex.name}`} onClick={() => setSkipped(ex.id, false)}>Undo</button>
      </section>
    );
  }

  return (
    <section class="card exercise" aria-label={ex.name} id={`log-${ex.id}`}>
      <div class="row-between">
        <div class="stack-1">
          <h2 class="h2">{ex.name}</h2>
          <div class="muted small">
            {steps ? `Pyramid ${formatSteps(steps)}` : formatTarget(ex.targetSets, ex.target)}
            {lastWorking.length > 0 ? ` · last ${lastText(ex.kind, lastWorking, unit)}` : ''}
          </div>
          {ex.swappedFrom && <div class="muted small">Swapped from {ex.swappedFrom}</div>}
          {plates && (
            <div class="plates" aria-live="polite">
              {plates.underBar ? <span class="muted small">{plateW} {unit} is under the {bar} {unit} bar. Enter the total, bar included.</span> : (
                <>
                  <span class="plate-stack" aria-hidden="true">
                    {plates.perSide.map((p, i) => <i key={i} class={`plate ${unit === 'lb' ? 'lb' : 'p'}${String(p).replace('.', '_')}`} />)}
                  </span>
                  <span class="small">
                    {plates.perSide.length ? <>Each side: <strong>{plates.perSide.join(' + ')}</strong></> : 'Just the bar'}
                    <span class="muted"> · {plates.shortBy ? plates.below : plateW} {unit} {bar ? `on ${/^(8|11|18)(\D|$)/.test(String(bar)) ? 'an' : 'a'} ${bar} ${unit} bar` : 'of plates, bar not counted'}</span>
                    {plates.shortBy > 0 && <span class="nearest">Your plates can't make {plateW}. Closest: {plates.below}{plates.above ? ` or ${plates.above}` : ''} {unit}.</span>}
                  </span>
                </>
              )}
            </div>
          )}
        </div>
        <div class="row-gap-8">
          {ex.notes && (
            <button class="icon-btn" aria-expanded={showNotes} aria-label={showNotes ? 'Hide notes' : 'Show notes'} onClick={() => setShowNotes(!showNotes)}>
              <Icon name="note" size={18} />
            </button>
          )}
          <button class="icon-btn" aria-label={`Options for ${ex.name}`} onClick={() => { saveTyping(); setOptions(true); }}><Icon name="more" size={18} strokeWidth={3} /></button>
        </div>
      </div>
      {machineNote && (
        <button type="button" class="machine-note" aria-label={`Machine note: ${machineNote}. Tap to change`} onClick={() => setOptions(true)}><Icon name="edit" size={13} /><span>{machineNote}</span></button>
      )}
      {showNotes && <p class="notes">{ex.notes}</p>}
      {options && (
        <ExerciseOptions
          ex={ex} note={machineNote} rest={ownRest} planRest={planRest} first={first} last={lastOne}
          onClose={() => setOptions(false)}
          onSwap={() => setSwapping(true)}
          onMove={(where) => moveExercise(ex.sessionId, ex.id, where)}
          onSkip={() => setSkipped(ex.id, true)}
          onRemove={ex.added && !anyDone ? () => removeExercise(ex.id) : undefined}
        />
      )}
      {askBar || changingBar
        ? <BarAsk type={barType} unit={unit} current={bars[barType]} onDone={() => setChangingBar(false)} />
        : plates && <button type="button" class="text-link small bar-change" onClick={() => setChangingBar(true)}>Change bar weight</button>}
      {hint && <div class="chip chip-good"><Icon name="target" size={14} />{hint.text}</div>}
      {steps && last && <div class="chip chip-good"><Icon name="target" size={14} />Each set: one more rep, or more weight once you hit the top</div>}
      {swapping && (
        <ExercisePicker
          title={`Swap ${ex.name}`}
          note={anyDone ? 'Sets you have ticked move with it.' : 'Only this workout changes. Your plan stays the same.'}
          onClose={() => setSwapping(false)}
          onPick={async (picked) => { await swapExercise(ex.id, picked); setSwapping(false); }}
        />
      )}

      {warm.length > 0 && (
        <button type="button" class="btn-small warm-btn" onClick={() => { saveTyping(); addWarmups(ex, warm.map((w) => ({ loadKg: toKg(w.load, unit), reps: w.reps }))); }}>
          <Icon name="flame" size={14} />Suggest warm-ups <span class="muted">{warm.map((w) => w.load).join(', ')} {unit}</span>
        </button>
      )}

      <div class={`set-grid head kind-${ex.kind}`}>
        <div aria-hidden="true">Set</div>
        <div>
          <button type="button" class="unit-btn" aria-label={`Weights in ${unit}. Switch ${ex.name} to ${other}`} onClick={() => { saveTyping(); setExerciseUnit(ex.historyKey, other); }}>
            {unitLabels(ex.kind, unit, each)[0]}<Icon name="swap" size={12} strokeWidth={2.4} />
          </button>
        </div>
        <div aria-hidden="true">{unitLabels(ex.kind, unit)[1]}</div>
        <div aria-hidden="true">Done</div>
      </div>
      {rows.map(({ set, label, workingIndex }) => (
        <SetRow
          key={set.id}
          set={set}
          kind={ex.kind}
          label={label}
          last={workingIndex !== null ? lastWorking[workingIndex] : null}
          step={steps && workingIndex !== null ? steps[workingIndex] ?? null : null}
          suggestedKg={steps && workingIndex !== null ? ex.stepLoads?.[workingIndex] ?? null : null}
          rest={set.kind === 'warmup' ? (noRest ? 0 : 60) : rest}
          canRemove={!set.completed}
          each={each}
          unit={unit}
        />
      ))}

      <div class="actions">
        <button class="action" onClick={repeatLast} disabled={lastWorking.length === 0}><Icon name="repeat" size={18} />Repeat</button>
        <button class="action" onClick={() => addSet(ex, 'working')}><Icon name="plus" size={18} />Add set</button>
        <button class="action" onClick={() => addSet(ex, 'warmup')}><Icon name="flame" size={18} />Warm-up</button>
        <button class="action" onClick={() => addSet(ex, 'drop')}><Icon name="drop" size={18} />Drop set</button>
      </div>
    </section>
  );
}

function unitLabels(kind, unit, each = false) {
  if (kind === 'time') return [unit, 'min'];
  if (kind === 'distance') return [unit, 'm'];
  if (kind === 'bodyweight') return [`+${unit}`, 'Reps'];
  if (kind === 'assisted') return [`Assist ${unit}`, 'Reps'];
  return [each ? `${unit} each` : unit, 'Reps'];
}

function lastText(kind, sets, unit) {
  if (kind === 'time') return sets.map((s) => `${Math.round((s.durationS ?? 0) / 60)} min`).join(', ');
  if (kind === 'distance') return sets.map((s) => `${s.distanceM} m`).join(', ');
  return sets.map((s) => `${fmtW(s.loadKg, unit)} × ${s.reps}`).join(', ');
}

// ---------- one set ----------

function fieldsFor(kind) {
  if (kind === 'time') return ['loadKg', 'durationS'];
  if (kind === 'distance') return ['loadKg', 'distanceM'];
  return ['loadKg', 'reps'];
}

const toText = (field, v, unit) => (v === null || v === undefined ? '' : field === 'loadKg' ? fmtW(v, unit) : field === 'durationS' ? String(Math.round((v / 60) * 100) / 100) : String(v));

function SetRow({ set, kind, label, last, step, suggestedKg, rest, canRemove, each = false, unit }) {
  const [a, b] = fieldsFor(kind);
  const [ta, setTa] = useState(toText(a, set[a], unit));
  const [tb, setTb] = useState(toText(b, set[b]));
  // One light message per field (error or warning) and one for the tick.
  const [msg, setMsg] = useState({ [a]: null, [b]: null, tick: null });

  // Each field follows its own saved value, so saving one never wipes what's being typed in the other.
  // Done before the screen is drawn, so it can never land on top of the next thing typed.
  useLayoutEffect(() => { setTa(toText(a, set[a], unit)); }, [set[a], unit]);
  useLayoutEffect(() => { setTb(toText(b, set[b])); }, [set[b]]);
  // The box is rewritten in the new unit, so a message about the old text goes too.
  useEffect(() => { if (a === 'loadKg') note(a, null); }, [unit]);

  const note = (key, m) => setMsg((prev) => (prev[key] === m ? prev : { ...prev, [key]: m }));

  // A box showing the saved weight keeps that exact weight: 60 kg seen as 132.3 lb stays 60 kg.
  const read = (field, text) => (field === 'loadKg' && set[field] !== null && text.trim() === toText(field, set[field], unit)
    ? { ok: true, value: set[field] } : checkField(field, text, unit));

  const typing = (field, text, setText) => {
    setText(text);
    // Clear a message as soon as the box is fixed; never nag mid-typing.
    if (msg[field]?.level === 'error' && read(field, text).ok) note(field, null);
    if (msg.tick) note('tick', null);
  };

  const save = async (field, text) => {
    const r = read(field, text);
    if (!r.ok) { note(field, { level: 'error', text: r.error }); return; }
    note(field, r.warning ? { level: 'warn', text: r.warning } : null);
    if (r.value !== set[field]) await updateSet(set.id, { [field]: r.value });
  };

  const tick = async () => {
    unlockAudio();
    if (set.completed) { await uncompleteSet(set.id); return; }
    const ra = read(a, ta);
    const rb = read(b, tb);
    if (!ra.ok || !rb.ok) {
      if (!ra.ok) note(a, { level: 'error', text: ra.error });
      if (!rb.ok) note(b, { level: 'error', text: rb.error });
      return;
    }
    let va = ra.value;
    let vb = rb.value;
    if (vb === null && ta.trim() === '' && tb.trim() === '' && last) {
      // One tap on an empty row repeats last time's numbers for this set.
      va = last[a] ?? null;
      vb = last[b] ?? null;
    }
    if (vb === null || vb <= 0) { note('tick', missingMessage(b)); return; }
    setMsg({ [a]: null, [b]: null, tick: null });
    await completeSet(set.id, { [a]: va ?? (kind === 'bodyweight' ? 0 : null), [b]: vb }, rest);
  };

  const shown = [msg[a], msg[b], msg.tick ? { level: 'error', text: msg.tick } : null].find(Boolean);
  const beat = set.completed && set.kind === 'working' && beatsLastTime(kind, set, last);
  const ph = (field) => {
    if (last) return toText(field, last[field], unit);
    if (step && field === 'reps') return String(step.min);
    if (suggestedKg !== null && suggestedKg !== undefined && field === 'loadKg') return toText(field, suggestedKg, unit);
    return '';
  };
  const aim = step && set.kind === 'working' && !set.completed ? stepHint(step, last, { kind, unit }) : null;
  const weightName = unit === 'lb' ? 'weight in pounds' : 'weight in kilograms';
  const names = { loadKg: each ? `${weightName}, each dumbbell` : weightName, reps: 'reps', durationS: 'minutes', distanceM: 'metres' };

  return (
    <div class={`set-grid${set.completed ? ' done' : ''}${set.kind !== 'working' ? ' extra' : ''}`}>
      <div class="set-label">
        <span>{label}</span>
        {step && <span class="step">{step.min === step.max ? step.min : `${step.min}–${step.max}`}</span>}
        {canRemove && set.kind !== 'working' && (
          <button class="mini-x" aria-label={`Remove ${set.kind === 'warmup' ? 'warm-up' : 'drop'} set`} onClick={() => removeSet(set.id)}>
            <Icon name="close" size={12} strokeWidth={2.5} />
          </button>
        )}
      </div>
      <div class="cell">
        <input
          class="num"
          inputmode="decimal"
          aria-label={`Set ${label} ${names[a]}`}
          placeholder={ph(a)}
          value={ta}
          disabled={set.completed}
          aria-invalid={msg[a]?.level === 'error'}
          onInput={(e) => typing(a, e.currentTarget.value, setTa)}
          onBlur={() => save(a, ta)}
        />
        {beat && <span class="beat">+</span>}
      </div>
      <div class="cell">
        <input
          class="num"
          inputmode={b === 'reps' ? 'numeric' : 'decimal'}
          aria-label={`Set ${label} ${names[b]}`}
          placeholder={ph(b)}
          value={tb}
          disabled={set.completed}
          aria-invalid={msg[b]?.level === 'error'}
          onInput={(e) => typing(b, e.currentTarget.value, setTb)}
          onBlur={() => save(b, tb)}
        />
      </div>
      <button
        class={`tick${set.completed ? ' on' : ''}`}
        aria-pressed={set.completed}
        aria-label={set.completed ? `Set ${label} done. Tap to undo` : `Mark set ${label} done`}
        onClick={tick}
      >
        <Icon name="check" size={20} strokeWidth={2.5} />
      </button>
      {shown
        ? <div class={`set-msg ${shown.level}`} role="status">{shown.text}</div>
        : aim && <div class="set-msg aim">Aim {fmtW(aim.loadKg, unit)} {unit} × {aim.reps}{aim.up ? ' (heavier)' : ''}</div>}
    </div>
  );
}
