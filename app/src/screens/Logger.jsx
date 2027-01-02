import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { nudge } from '../lib/press.js';
import { useLive } from '../lib/useLive.js';
import { db, getMeta, setMeta, barWeights, gymPlates } from '../data/db.js';
import { BarAsk } from '../ui/BarWeight.jsx';
import {
  loadSession, exposuresFor, addSet, updateSet, removeSet, completeSet, uncompleteSet, anySetDone, addWarmups, finishSession, discardSession, swapExercise,
  addExercise, moveExercise, setSkipped, removeExercise,
} from '../data/sessions.js';
import { formatSteps, stepHint } from '../domain/pyramid.js';
import { ExercisePicker } from '../ui/ExercisePicker.jsx';
import { ExerciseOptions } from '../ui/ExerciseOptions.jsx';
import { loadExercisePrefs } from '../data/exercisePrefs.js';
import { formatTarget, restFromNotes, beatsLastTime, groupSupersets } from '../domain/workout.js';
import { whatToBeat } from '../domain/progression.js';
import { isComparable, countedSets, compareLoad } from '../domain/sets.js';
import { checkField, missingMessage } from '../domain/validate.js';
import { LIBRARY } from '../data/library.js';
import { Icon } from '../ui/Icon.jsx';
import { WorkoutName } from '../ui/WorkoutName.jsx';
import { go, href } from '../router.js';
import { platesFor, barTypeOf, barShown, barChoices, platesOwned } from '../domain/plates.js';
import { warmupSets } from '../domain/warmup.js';
import { fmtW, fmtWU, toShown, toKg, stepWeight } from '../domain/units.js';
import { useUnits, setExerciseUnit } from '../data/units.js';
import { liftFor } from '../data/progress.js';
import { useWorkoutView, setWorkoutView, settleWorkoutView } from '../data/workoutView.js';
import { aimFor, coachLine, versusLast, afterFeel, setText } from '../domain/focus.js';
import { FEELS } from '../domain/afterWorkout.js';

import { useWakeLock } from '../lib/wakeLock.js';

const pastDay = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });

export function Logger({ id }) {
  const session = useLive(() => loadSession(id), [id]);
  const pastOf = useLive(async () => {
    const s = await db.sessions.get(id);
    if (!s) return {};
    const ses = await db.sessionExercises.where('sessionId').equals(id).toArray();
    const out = {};
    for (const se of ses) {
      const history = (await exposuresFor(se, { excludeSessionId: id, before: s.status === 'in_progress' ? undefined : s.startedAt })).filter(isComparable);
      out[se.id] = { last: history.at(-1) ?? null, tops: history.map((e) => topSet(e, se.kind)).filter(Boolean) };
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
  const view = useWorkoutView();
  const focusHint = useLive(async () => (await getMeta('focusHint')) ?? false, []);
  const [atId, setAtId] = useState(null);
  const startAt = useRef(null);
  useEffect(() => { settleWorkoutView(); }, []);
  useWakeLock(keepAwake === true && session?.status === 'in_progress');

  if (session === undefined || pastOf === undefined || units === undefined || plates === undefined || prefs === undefined || view === undefined) return <main class="screen" aria-busy="true" />;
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
    ex, last: pastOf[ex.id]?.last ?? null, tops: pastOf[ex.id]?.tops ?? [], unit: units.of(ex.historyKey), gym: plates, bars: bars ?? {}, askBar: askFor.has(ex.id),
    machineNote: prefs.note(ex.historyKey), ownRest: prefs.rest(ex.historyKey), first: block === blocks[0], lastOne: block === blocks.at(-1),
  });

  // Focus: one exercise on screen, starting at the first one with something left to do.
  const focus = view === 'focus' && session.exercises.length > 0;
  const all = session.exercises;
  const open = (e) => !e.skipped && e.sets.some((x) => !x.completed && x.kind === 'working');
  // Settled once, so ticking the last set doesn't jump ahead on its own.
  if (!all.some((e) => e.id === (atId ?? startAt.current))) startAt.current = (all.find(open) ?? all.at(-1))?.id ?? null;
  const at = Math.max(0, all.findIndex((e) => e.id === (all.some((x) => x.id === atId) ? atId : startAt.current)));
  const show = (e) => { saveTyping(); setAtId(e.id); document.querySelector('main')?.scrollTo(0, 0); };

  const finish = async () => {
    if (!editingPast && !confirmEmpty && done === 0 && !(await anySetDone(id))) { setConfirmEmpty(true); document.querySelector('main')?.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    if (!editingPast) await finishSession(id);
    go('summary', id);
  };

  return (
    <main class={`screen logger${focus ? ' focus' : ''}`}>
      {!focus && <header class="logger-head">
        <a class="icon-btn" href={editingPast ? href('session', id) : href(late ? 'history' : 'today')} aria-label={editingPast ? 'Back to the workout' : late ? 'Back to History' : 'Back to Today'}>
          <Icon name="back" size={20} />
        </a>
        <div class="logger-title">
          <div class="name">{session.dayName}</div>
          <div class="muted small">{editingPast ? 'Editing a past workout' : late ? `Missed, ${pastDay.format(new Date(`${session.localDate}T12:00:00`))}` : <Elapsed since={session.startedAt} />} · {done}/{total} sets</div>
        </div>
        {session.exercises.length > 0 && (
          <button class="icon-btn view-btn" aria-label="Show one exercise at a time" onClick={() => { saveTyping(); setMeta('focusHint', true); setWorkoutView('focus'); }}><Icon name="focus" size={18} /></button>
        )}
        <button class="btn-light" onClick={finish}>{editingPast ? 'Done' : late ? 'Save' : 'Finish'}</button>
      </header>}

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

      {live && !focus && <RestTimer />}

      {!focus && live && all.length > 0 && done === 0 && focusHint === false && (
        <section class="card card-accent stack-3" aria-label="New workout view">
          <div class="stack-1"><div class="name">New: one exercise at a time</div><div class="muted small">Bigger buttons, less typing, and it adjusts your next set to how the last one felt.</div></div>
          <div class="row-pair">
            <button class="btn-primary grow" onClick={() => { setMeta('focusHint', true); setWorkoutView('focus'); }}>Try it</button>
            <button class="btn-secondary grow" onClick={() => setMeta('focusHint', true)}>Keep the list</button>
          </div>
        </section>
      )}

      {!focus && !session.planId && <WorkoutName key={id} session={session} />}
      {session.exercises.length === 0 && (
        <section class="card stack-3" aria-label="What did you do">
          <p class="muted body">Add what you {live ? 'do' : 'did'}: any exercise, a run, a swim, a match. Not in the list? Add it as your own.</p>
          <button class="btn-primary" onClick={() => setAdding(true)}><Icon name="plus" size={16} strokeWidth={2.2} />Add an exercise</button>
        </section>
      )}

      {!focus && blocks.map((block) => (block.group ? (
        <section key={block.key} class="superset" aria-label={`Superset ${block.group}`}>
          <div class="kicker row-gap superset-label"><Icon name="link" size={13} strokeWidth={2.2} />Superset {block.group} · rest after the last one</div>
          {block.items.map((ex, i) => (
            <ExerciseCard key={ex.id} {...cardProps(ex, block)} noRest={i < block.items.length - 1} />
          ))}
        </section>
      ) : (
        <ExerciseCard key={block.key} {...cardProps(block.items[0], block)} />
      )))}

      {focus && confirmDiscard && (
        <div class="card stack-3" role="alert">
          <div class="body">Discard this workout? Its sets will be deleted. This can't be undone.</div>
          <div class="row-gap-8">
            <button class="btn-secondary grow" onClick={() => setConfirmDiscard(false)}>Keep it</button>
            <button class="btn-danger grow" onClick={async () => { await discardSession(id); go(late ? 'history' : 'today'); }}>Discard</button>
          </div>
        </div>
      )}
      {focus && (
        <FocusPage
          session={session} at={at} show={show} open={open} blocks={blocks} cardProps={cardProps} live={live} finish={finish} finishText={editingPast ? 'Done' : late ? 'Save workout' : 'Finish workout'}
          back={editingPast ? href('session', id) : href(late ? 'history' : 'today')} onAdd={() => setAdding(true)} own={!session.planId}
          onList={() => { setMeta('focusHint', true); setWorkoutView('list'); }} onDiscard={editingPast ? null : () => { setConfirmDiscard(true); document.querySelector('main')?.scrollTo(0, 0); }}
        />
      )}

      {!focus && session.exercises.length > 0 && <button class="btn-secondary" onClick={() => setAdding(true)}><Icon name="plus" size={16} strokeWidth={2.2} />Add an exercise</button>}
      {adding && (
        <ExercisePicker
          title="Add an exercise"
          note={live && session.planId ? 'Added to this workout. At the end you can add it to your plan too.' : 'Added to this workout.'}
          onClose={() => setAdding(false)}
          onPick={async (ex) => {
            setAdding(false);
            const added = await addExercise(id, ex);
            setAtId(added);
            if (!focus) setTimeout(() => document.getElementById(`log-${added}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 200);
          }}
        />
      )}

      {!editingPast && !focus && (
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

function RestTimer({ slim = false }) {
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

  if (!rest || now - rest.endAt > (slim ? 20_000 : 10 * 60_000)) return null;
  const left = Math.max(0, Math.ceil((rest.endAt - now) / 1000));
  const over = left === 0;
  const pct = Math.min(100, Math.max(0, 100 - (left / rest.totalS) * 100));
  const mmss = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;

  return (
    <section class={`card rest${slim ? ' slim' : ''}${over ? ' rest-over' : ''}`} role="timer" aria-live={over ? 'assertive' : 'off'} aria-label={over ? 'Rest over' : `Rest, ${mmss} left`}>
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

/** The numbers behind one exercise: its rows, aims, rest, plates and warm-ups. Shared by both views. */
function modelOf({ ex, last, noRest = false, unit, gym, bars, ownRest }) {
  const lastWorking = last ? countedSets(last) : [];
  const steps = ex.steps?.length ? ex.steps : null;
  const hint = last ? whatToBeat(last, ex.target, { kind: ex.kind, unit, steps, sets: ex.targetSets }) : null;
  const other = unit === 'lb' ? 'kg' : 'lb';
  let n = 0;
  const rows = ex.sets.map((s) => {
    if (s.kind === 'working') n += 1;
    return { set: s, label: s.kind === 'warmup' ? 'W' : s.kind === 'drop' ? 'D' : String(n), workingIndex: s.kind === 'working' ? n - 1 : null };
  });
  const sport = (ex.kind === 'time' || ex.kind === 'distance') && LIBRARY.find((l) => `k:${l.key}` === ex.historyKey)?.equipment === 'cardio';
  const planRest = restFromNotes(ex.notes, sport ? 0 : ex.kind === 'time' || ex.kind === 'distance' ? 90 : 120); // nobody rests after a run unless the plan says so
  const rest = noRest ? 0 : ownRest ?? planRest;
  const anyDone = ex.sets.some((s) => s.completed);
  const lift = ex.libKey ? liftFor(`k:${ex.libKey}`) : null;
  const aims = aimsFor({ ex, rows, lastWorking, hint, steps, unit });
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

  return { lastWorking, steps, hint, other, rows, planRest, rest, anyDone, aims, plateKg, barType, bar, owned, each, plateW, plates, warm, repeatLast };
}

function ExerciseCard({ ex, last, noRest = false, unit, gym, bars, askBar = false, machineNote, ownRest, first, lastOne }) {
  const [options, setOptions] = useState(false);
  const [changingBar, setChangingBar] = useState(false);
  const [showNotes, setShowNotes] = useState(false);
  const [swapping, setSwapping] = useState(false);
  const { lastWorking, steps, hint, other, rows, planRest, rest, anyDone, barType, bar, each, plateW, plates, warm, repeatLast } = modelOf({ ex, last, noRest, unit, gym, bars, ownRest });

  const options_ = options && (
    <ExerciseOptions
      ex={ex} noRest={noRest} note={machineNote} rest={ownRest} planRest={planRest} first={first} last={lastOne}
      onClose={() => setOptions(false)}
      onSwap={() => setSwapping(true)}
      onMove={(where) => moveExercise(ex.sessionId, ex.id, where)}
      onSkip={() => setSkipped(ex.id, true)}
      onRemove={ex.added && !anyDone ? () => removeExercise(ex.id) : undefined}
    />
  );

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
          <PlatesLine plates={plates} plateW={plateW} unit={unit} bar={bar} />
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
      {options_}
      {askBar || changingBar
        ? <BarAsk type={barType} unit={unit} current={bars[barType]} onDone={() => setChangingBar(false)} />
        : plates && <button type="button" class="text-link small bar-change" onClick={() => setChangingBar(true)}>Change bar weight</button>}
      {hint && <div class="chip chip-good"><Icon name="target" size={14} />{hint.text}</div>}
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
          {!noLoad(ex, rows, lastWorking) && <button type="button" class="unit-btn" aria-label={`Weights in ${unit}. Switch ${ex.name} to ${other}`} onClick={() => { saveTyping(); setExerciseUnit(ex.historyKey, other); }}>
            {unitLabels(ex.kind, unit, each)[0]}<Icon name="swap" size={12} strokeWidth={2.4} />
          </button>}
        </div>
        <div aria-hidden="true">{unitLabels(ex.kind, unit)[1]}</div>
        <div aria-hidden="true">Done</div>
      </div>
      {rows.map(({ set, label, workingIndex }) => (
        <SetRow
          key={set.id}
          set={set}
          kind={ex.kind} bare={noLoad(ex, rows, lastWorking)}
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

/** A run or a match has no weight to enter (unless one was saved before, like a weighted vest). */
function noLoad(ex, rows, last) {
  if (ex.kind !== 'time' && ex.kind !== 'distance') return false;
  return LIBRARY.find((l) => `k:${l.key}` === ex.historyKey)?.equipment === 'cardio' && ![...rows.map((r) => r.set), ...last].some((s) => s?.loadKg > 0);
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

function PlatesLine({ plates, plateW, unit, bar }) {
  if (!plates) return null;
  return (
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
  );
}

// ---------- one set ----------

function fieldsFor(kind) {
  if (kind === 'time') return ['loadKg', 'durationS'];
  if (kind === 'distance') return ['loadKg', 'distanceM'];
  return ['loadKg', 'reps'];
}

const toText = (field, v, unit) => (v === null || v === undefined ? '' : field === 'loadKg' ? fmtW(v, unit) : field === 'durationS' ? String(Math.round((v / 60) * 100) / 100) : String(v));

/** One set's two boxes: what's typed, checking it, saving it and ticking it. Used by both workout views. */
function useSet({ set, kind, last, rest, unit }) {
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
      return false;
    }
    let va = ra.value;
    let vb = rb.value;
    if (vb === null && ta.trim() === '' && tb.trim() === '' && last) {
      // One tap on an empty row repeats last time's numbers for this set.
      va = last[a] ?? null;
      vb = last[b] ?? null;
    }
    if (vb === null || vb <= 0) { note('tick', missingMessage(b)); return false; }
    setMsg({ [a]: null, [b]: null, tick: null });
    await completeSet(set.id, { [a]: va ?? (kind === 'bodyweight' ? 0 : null), [b]: vb }, rest);
    return true;
  };
  return { a, b, ta, tb, setTa, setTb, msg, note, read, typing, save, tick };
}

function SetRow({ set, kind, bare = false, label, last, step, suggestedKg, rest, canRemove, each = false, unit }) {
  const { a, b, ta, tb, setTa, setTb, msg, typing, save, tick } = useSet({ set, kind, last, rest, unit });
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
        {!bare && <input
          class="num"
          inputmode="decimal"
          aria-label={`Set ${label} ${names[a]}`}
          placeholder={ph(a)}
          value={ta}
          disabled={set.completed}
          aria-invalid={msg[a]?.level === 'error'}
          onInput={(e) => typing(a, e.currentTarget.value, setTa)}
          onBlur={() => save(a, ta)}
        />}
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

// ---------- Focus: one exercise at a time ----------

// The next button appears where the last one was: a double tap must not log the next set or finish early.
let lastTap = -1e9;
/** How long the finished exercise stays before the next one comes. */
const MOVE_ON_MS = 6000;
const tooSoon = () => performance.now() - lastTap < 600;
const tapped = () => { lastTap = performance.now(); };

const isReps = (kind) => kind !== 'time' && kind !== 'distance';
/** The heaviest set of a past workout (most reps when equal), for the little chart. */
function topSet(exposure, kind) {
  if (!isReps(kind)) return null;
  const top = countedSets(exposure).reduce((m, s) => (!m || better(kind, s, m) ? s : m), null);
  return top && { date: exposure.date, loadKg: top.loadKg ?? 0, reps: top.reps };
}
const better = (kind, x, y) => { const c = compareLoad(kind, x.loadKg ?? 0, y.loadKg ?? 0); return c > 0 || (c === 0 && x.reps > y.reps); };

/** What each unticked set starts with: last time's numbers, moved on a step where they earned it. */
function aimsFor({ ex, rows, lastWorking, hint, steps, unit }) {
  const out = new Map();
  let prev = null;
  let prevPlan = null; // what the set before was meant to be, before anything was done today
  for (const { set, workingIndex: i } of rows) {
    if (i === null) {
      out.set(set.id, { loadKg: set.kind === 'drop' ? prev?.loadKg ?? null : null, reps: null });
      continue;
    }
    const about = {
      kind: ex.kind, unit, target: ex.target, last: lastWorking[i] ?? null, hint: hint?.sets?.[i] ?? null, step: steps?.[i] ?? null, planKg: ex.stepLoads?.[i] ?? null,
    };
    out.set(set.id, aimFor({ ...about, prev, prevAim: prevPlan }));
    if (set.completed) { prev = set; prevPlan = aimFor(about); }
  }
  return out;
}

function FocusPage({ session, at, show, open, blocks, cardProps, live, finish, finishText, back, onAdd, own, onList, onDiscard }) {
  const all = session.exercises;
  const ex = all[at];
  const block = blocks.find((b) => b.items.some((x) => x.id === ex.id));
  const inBlock = block.items.findIndex((x) => x.id === ex.id);
  const before = all[at - 1];
  const after = all[at + 1];
  const ticked = (e) => e.sets.filter((s) => s.completed && s.kind === 'working').length;
  // A set is done: in a superset, on to the partner whose turn it is.
  const onDone = (set, label) => {
    setSaved({ id: set.id, exId: ex.id, label: block.group ? `${ex.name}, ${label.toLowerCase()}` : label, at: Date.now() });
    if (!block.group) return;
    const order = [...block.items.slice(inBlock + 1), ...block.items.slice(0, inBlock)].filter(open);
    const next = order.find((x) => ticked(x) <= ticked(ex) + 1) ?? null; // ex as it was before this set
    if (next) show(next);
  };
  const later = [...all.slice(at + 1), ...all.slice(0, at)].filter(open);
  // A swipe goes to the exercise before or after. Not from the edge (that's the phone's own "back") or a box.
  const touch = useRef(null);
  const begin = (e) => { const t = e.touches[0]; touch.current = e.touches.length === 1 && t.clientX > 28 && t.clientX < window.innerWidth - 28 && !e.target.closest('input, .stepper button, .bar-chips, [role="dialog"]') ? [t.clientX, t.clientY] : null; };
  const end = (e) => {
    if (!touch.current) return;
    const dx = e.changedTouches[0].clientX - touch.current[0];
    const dy = e.changedTouches[0].clientY - touch.current[1];
    touch.current = null;
    if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 2) return;
    const to = dx < 0 ? after : before;
    if (to) show(to);
  };
  const [options, setOptions] = useState(false);
  const [saved, setSaved] = useState(null);
  useEffect(() => { if (!saved) return undefined; const t = setTimeout(() => setSaved(null), 5000); return () => clearTimeout(t); }, [saved]);
  const undo = async () => { const was = saved; setSaved(null); const e = all.find((x) => x.id === was.exId); if (e && e.id !== ex.id) show(e); await uncompleteSet(was.id); await setMeta('rest', null); };
  const auto = useLive(async () => (await getMeta('autoNext')) ?? true, []);
  // The next exercise outside this superset, so its machine can be grabbed early.
  const upNext = later.find((e) => !block.items.some((x) => x.id === e.id)) ?? null;
  return (
    <div class="focus-page" onTouchStart={begin} onTouchEnd={end}>
      <header class="focus-head">
        <a class="icon-btn" href={back} aria-label="Leave the workout open and go back"><Icon name="back" size={20} /></a>
        <div class="focus-where">
          {live && <RestTimer slim />}
          <span class="focus-count">{at + 1} of {all.length}{block.group ? ` · superset ${block.group}` : ''}</span>
          <span class="focus-dots" aria-hidden="true">{all.map((e, i) => <i key={e.id} class={i === at ? 'here' : e.skipped ? 'skip' : open(e) ? '' : 'full'} />)}</span>
        </div>
        <button type="button" class="icon-btn" aria-label={`Options for ${ex.name}`} onClick={() => { saveTyping(); setOptions(true); }}><Icon name="more" size={18} strokeWidth={3} /></button>
      </header>
      <FocusExercise
        key={ex.id} {...cardProps(ex, block)} noRest={!!block.group && inBlock < block.items.length - 1} options={options} closeOptions={() => setOptions(false)}
        onDone={onDone} saved={saved} undo={undo} auto={auto === true && live} upNext={upNext} later={later} show={show} live={live} finish={finish} onAdd={onAdd} own={own} onList={onList} onDiscard={onDiscard}
        before={before} after={after} finishText={finishText}
      />
    </div>
  );
}

/** What fits in a set's little box. */
const shortSet = (kind, s, unit) => (isReps(kind) ? (kind === 'bodyweight' && !(s.loadKg > 0) ? `× ${s.reps}` : `${fmtW(s.loadKg, unit)} × ${s.reps}`) : setText(kind, s, unit));

function FocusExercise(props) {
  const { ex, tops, noRest, unit, bars, askBar, machineNote, ownRest, first, lastOne, options, closeOptions, onDone, later, show, live, finish, onAdd, own, onList, onDiscard, before, after, finishText, saved, undo, auto, upNext } = props;
  const m = modelOf(props);
  const { lastWorking, steps, rows, aims, rest, planRest, anyDone, barType, bar, owned, each, other, warm } = m;
  const [felt, setFelt] = useState(null); // { id: the set it's about, feel, text }
  const [past, setPast] = useState(false);
  const [notes, setNotes] = useState(false);
  const [changingBar, setChangingBar] = useState(false);
  const [swapping, setSwapping] = useState(false);

  const current = rows.find((r) => !r.set.completed) ?? null;
  const working = rows.filter((r) => r.workingIndex !== null);
  const did = working.filter((r) => r.set.completed).at(-1) ?? null;
  const vs = did && versusLast(ex.kind, did.set, lastWorking[did.workingIndex], unit);
  const best = tops.reduce((b, t) => (!b || better(ex.kind, t, b) ? t : b), null);
  const isBest = did && best && isReps(ex.kind) && better(ex.kind, did.set, best)
    && working.every((r) => r === did || !r.set.completed || better(ex.kind, did.set, r.set));
  const next = current && current.workingIndex !== null ? current : null;
  const said = felt && did && felt.id === did.set.id ? felt : null;
  const asking = !!(did && next && isReps(ex.kind) && !steps && live && !said);
  const result = isBest ? <div key={did.set.id} class={`did-line best${saved?.id === did.set.id ? ' fresh' : ''}`}><span class="burst" aria-hidden="true">{Array.from({ length: 12 }, (_, i) => <i key={i} style={{ '--i': i }} />)}</span>New best: {setText(ex.kind, did.set, unit)}!</div> : vs && <div class={`did-line ${vs.tone}`}>{vs.text}</div>;
  const feel = async (f) => {
    const n = afterFeel(f, { kind: ex.kind, unit, target: ex.target, done: did.set, aim: aims.get(next.set.id), last: lastWorking[next.workingIndex] ?? null });
    setFelt({ id: did.set.id, feel: f, text: n.text });
    await updateSet(next.set.id, { loadKg: n.loadKg, reps: n.reps });
  };
  const flip = () => { saveTyping(); setExerciseUnit(ex.historyKey, other); };
  const name = (r) => (r.set.kind === 'warmup' ? 'Warm-up' : r.set.kind === 'drop' ? 'Drop set' : `Set ${r.label}`);
  // The last set was just done: on to the next exercise after a few seconds, unless they stay.
  const [leaving, setLeaving] = useState(false);
  const seen = useRef(current ? null : saved?.id ?? null); // coming back to a finished exercise doesn't start it
  const target = later[0] ?? null;
  useEffect(() => {
    if (current) { setLeaving(false); return; }
    if (!saved || saved.exId !== ex.id || seen.current === saved.at || seen.current === saved.id) return;
    seen.current = saved.at;
    if (auto && target) setLeaving(true);
  }, [!!current, saved?.at]);
  useEffect(() => { if (options || past || swapping) setLeaving(false); }, [options, past, swapping]);
  useEffect(() => {
    if (!leaving || !target) return undefined;
    const t = setTimeout(() => show(target), MOVE_ON_MS);
    return () => clearTimeout(t);
  }, [leaving, target?.id]);
  const left = working.filter((x) => !x.set.completed).length;
  const slot = (
    <div class="focus-slot">
      {saved ? <><span role="status">{saved.label} saved</span><button type="button" class="slot-btn" onClick={undo}>Undo</button></>
        : current && left <= 2 && upNext ? <span>Up next: {upNext.name}</span> : null}
    </div>
  );
  const fresh = did && saved?.id === did.set.id;
  const onward = () => { if (tooSoon()) return; tapped(); if (later[0]) show(later[0]); else finish(); };
  // The plates for the weight in the box, which may only be the aim so far.
  const boxKg = barType && next ? next.set.loadKg ?? aims.get(next.set.id)?.loadKg ?? null : null;
  const boxW = boxKg ? toShown(boxKg, unit) : null;
  const plates = boxW ? platesFor(boxW, bar, owned) : null;
  // "Rest 2 min" on its own is left out: the rest timer already uses it.
  const plan = (ex.notes ?? '').split(/\s*[·;\n]\s*/).filter((x) => x && !/^rest:?\s*[\d½.\-–to\s]+(s|sec|secs|seconds?|m|mins?|minutes?)?\.?$/i.test(x)).join(' · ');
  const note = [machineNote, plan].filter(Boolean).join(' · ');

  const title = (
    <div class="focus-title">
      <button type="button" class="focus-step" disabled={!before} aria-label="Previous exercise" onClick={() => show(before)}><Icon name="back" size={20} /></button>
      <h2 class={`h2 focus-name${ex.name.length > 26 ? ' long' : ''}`}>{ex.name}</h2>
      <button type="button" class="focus-step" disabled={!after} aria-label="Next exercise" onClick={() => show(after)}><Icon name="next" size={20} /></button>
    </div>
  );
  const sheet = options && (
    <ExerciseOptions
      ex={ex} noRest={noRest} note={machineNote} rest={ownRest} planRest={planRest} first={first} last={lastOne}
      onClose={closeOptions} onSwap={() => setSwapping(true)} onMove={(where) => moveExercise(ex.sessionId, ex.id, where)} onSkip={() => setSkipped(ex.id, true)}
      onRemove={ex.added && !anyDone ? () => removeExercise(ex.id) : undefined}
      onAddSet={(kind) => addSet(ex, kind)} workout={{ onAdd, onList, onDiscard, onFinish: finish, finishText }}
    />
  );

  if (ex.skipped) {
    return (
      <section class="exercise focus-ex" aria-label={ex.name} id={`log-${ex.id}`}>
        {title}
        <div class="focus-now"><p class="coach">Skipped today.</p><button type="button" class="btn-secondary" aria-label={`Bring back ${ex.name}`} onClick={() => setSkipped(ex.id, false)}>Bring it back</button></div>
        <div class="focus-cta">
          <button type="button" class="btn-primary btn-big" onClick={onward}><span class="cta-text">{later[0] ? `Next: ${later[0].name}` : 'Finish workout'}</span></button>
        </div>
        {sheet}
      </section>
    );
  }

  return (
    <section class="exercise focus-ex" aria-label={ex.name} id={`log-${ex.id}`}>
      <div class="focus-top">
        {title}
        {best ? (
          <button type="button" class="focus-sub" aria-expanded={past} aria-label={`Your best is ${setText(ex.kind, best, unit)}. ${past ? 'Hide' : 'Show'} past workouts`} onClick={() => setPast(!past)}>
            {steps ? formatSteps(steps) : formatTarget(ex.targetSets, ex.target)} · best {setText(ex.kind, best, unit)}<Icon name="progress" size={16} />
          </button>
        ) : <div class="focus-sub">{steps ? formatSteps(steps) : formatTarget(ex.targetSets, ex.target)}</div>}
        {note && (!did || notes) && <button type="button" class={`focus-note${notes ? ' whole' : ''}`} aria-expanded={notes} onClick={() => setNotes(!notes)}><span>{note}</span></button>}
        {ex.swappedFrom && <div class="muted small">Swapped from {ex.swappedFrom}</div>}
      </div>
      {past && <PastChart kind={ex.kind} tops={tops} best={best} rows={working} aim={next ? { ...aims.get(next.set.id), ...(next.set.loadKg !== null ? { loadKg: next.set.loadKg } : {}), ...(next.set.reps !== null ? { reps: next.set.reps } : {}) } : null} unit={unit} />}
      {(askBar || changingBar) && <BarAsk type={barType} unit={unit} current={bars[barType]} onDone={() => setChangingBar(false)} />}

      {current ? (
        <FocusSet
          key={current.set.id} set={current.set} label={current.label} name={name(current)} kind={ex.kind} bare={noLoad(ex, rows, lastWorking)} unit={unit} each={each} flip={flip}
          last={current.workingIndex !== null ? lastWorking[current.workingIndex] ?? null : null} aim={aims.get(current.set.id)}
          rest={current.set.kind === 'warmup' ? (noRest ? 0 : 60) : rest} onDone={onDone} slot={slot} fresh={!!fresh} above={<>
            <Pills kind={ex.kind} rows={rows} current={current} name={name} unit={unit} />
            {asking ? (
              <div class="did" role="status">
                {result || <div class="did-line">How did that feel?</div>}
                <div class="feel-row" role="group" aria-label="How did that set feel?">
                  {FEELS.map(([f, label]) => <button key={f} type="button" class="feel" onClick={() => feel(f)}>{label}</button>)}
                </div>
              </div>
            ) : (
              <div class="focus-say">
                {steps && result}
                {current.workingIndex !== null && !askBar && (
                  <p class="coach">
                    {said ? said.text : coachLine({ kind: ex.kind, unit, last: lastWorking[current.workingIndex] ?? null, aim: aims.get(current.set.id), first: lastWorking.length === 0 && current.workingIndex === 0 })}
                    {said && <button type="button" class="coach-undo" onClick={() => setFelt(null)}>Change</button>}
                  </p>
                )}
                {warm.length > 0 && !said && <button type="button" class="coach-undo" onClick={() => { saveTyping(); addWarmups(ex, warm.map((w) => ({ loadKg: toKg(w.load, unit), reps: w.reps }))); }}>Warm up first? {warm.map((w) => w.load).join(', ')} {unit}</button>}
                {current.set.kind !== 'working' && <button type="button" class="coach-undo" onClick={() => removeSet(current.set.id)}>Remove this {current.set.kind === 'warmup' ? 'warm-up' : 'drop set'}</button>}
              </div>
            )}
          </>}
          under={plates && !askBar && !asking && <button type="button" class="focus-plates" aria-label="Change bar weight" onClick={() => setChangingBar(!changingBar)}><PlatesLine plates={plates} plateW={boxW} unit={unit} bar={bar} /></button>}
        />
      ) : (
        <>
          <div class="focus-now">
            <Pills kind={ex.kind} rows={rows} current={null} name={name} unit={unit} />
            <div class="focus-say"><div class="focus-set-name">{working.length === 1 ? 'Done' : `All ${working.length} sets done`}</div>{result}</div>
          </div>
          <div class="focus-cta">
            {leaving ? <div class="focus-slot"><span role="status">Moving on in a moment</span><button type="button" class="slot-btn" onClick={() => setLeaving(false)}>Stay here</button></div> : slot}
            {own && !later[0] && <button type="button" class="btn-secondary" onClick={onAdd}><Icon name="plus" size={16} strokeWidth={2.2} />Add another exercise</button>}
            <button type="button" class={`btn-primary btn-big${leaving ? ' leaving' : ''}`} style={{ '--move-on': `${MOVE_ON_MS}ms` }} onClick={onward}><span class="cta-text">{later[0] ? `Next: ${later[0].name}` : live ? 'Finish workout' : 'Save workout'}</span></button>
          </div>
        </>
      )}
      {sheet}
      {swapping && (
        <ExercisePicker
          title={`Swap ${ex.name}`}
          note={anyDone ? 'Sets you have ticked move with it.' : 'Only this workout changes. Your plan stays the same.'}
          onClose={() => setSwapping(false)}
          onPick={async (picked) => { await swapExercise(ex.id, picked); setSwapping(false); }}
        />
      )}
    </section>
  );
}

/** Every set at a glance: done ones with their numbers (tap to undo), then what's left. */
function Pills({ kind, rows, current, name, unit }) {
  return (
    <div class="pills">
      {rows.map((r) => (r.set.completed
        ? <button key={r.set.id} type="button" class="pill done" aria-label={`${name(r)} done. Tap to undo`} onClick={() => uncompleteSet(r.set.id)}>{shortSet(kind, r.set, unit)}</button>
        : <span key={r.set.id} class={`pill${r === current ? ' now' : ''}`}>{name(r)}</span>))}
    </div>
  );
}

function FocusSet({ set, label, name, kind, bare = false, unit, each, flip, last, aim, rest, onDone, slot, fresh, above, under: below }) {
  const { a, b, ta, tb, setTa, setTb, msg, note, read, typing, save, tick } = useSet({ set, kind, last, rest, unit });
  const [busy, setBusy] = useState(false);
  // Empty boxes start with the aim, ready to change. After the hook's own reset, so it can't be wiped.
  useLayoutEffect(() => {
    if (set[a] === null && aim?.[a] !== null && aim?.[a] !== undefined && (kind !== 'bodyweight' || aim[a] > 0)) setTa(toText(a, aim[a], unit));
  }, [set.id, set[a], aim?.[a], unit]);
  useLayoutEffect(() => { if (set[b] === null && aim?.[b]) setTb(toText(b, aim[b])); }, [set.id, set[b], aim?.[b]]);

  // What the boxes say right now, so holding a button can step many times between two redraws.
  const now = useRef({});
  now.current = { [a]: ta, [b]: tb };
  const step = (field, setText_, dir, el) => {
    const r = read(field, now.current[field]);
    const was = r.ok && r.value !== null ? r.value : 0;
    const to = field === 'loadKg' ? stepWeight(was, unit, dir) : field === 'durationS' ? Math.max(15, was + dir * (was + dir < 120 ? 15 : 60)) : field === 'distanceM' ? Math.max(0, was + dir * 5) : Math.max(1, was + dir);
    const t = toText(field, to, unit);
    if (t === now.current[field]) return;
    now.current[field] = t;
    setText_(t);
    nudge(el, dir);
  };
  // A tap is one step. Holding keeps stepping, faster after a moment; it saves when let go.
  const hold = useRef(null);
  const letGo = (field) => {
    const h = hold.current;
    if (!h) return;
    clearTimeout(h.timer);
    hold.current = null;
    if (h.steps) { save(field, now.current[field]); lastHold.current = performance.now(); }
  };
  const lastHold = useRef(-1e9);
  useEffect(() => () => clearTimeout(hold.current?.timer), []);
  const press = (field, setText_, dir) => ({
    onPointerDown: (e) => {
      if (e.button) return;
      clearTimeout(hold.current?.timer);
      const el = e.currentTarget.parentElement.querySelector('input');
      const h = { steps: 0, timer: 0 };
      hold.current = h;
      const again = () => { h.steps += 1; step(field, setText_, dir, el); h.timer = setTimeout(again, h.steps > 8 ? 70 : 140); };
      h.timer = setTimeout(again, 420);
    },
    onPointerUp: () => letGo(field), onPointerCancel: () => letGo(field), onPointerLeave: () => letGo(field),
    onContextMenu: (e) => e.preventDefault(),
    onClick: (e) => {
      if (performance.now() - lastHold.current < 400) return; // the click that ends a hold
      step(field, setText_, dir, e.currentTarget.parentElement.querySelector('input'));
      save(field, now.current[field]);
    },
  });
  const doneIt = async () => {
    if (busy || tooSoon()) return;
    if ((kind === 'weighted' || kind === 'assisted') && ta.trim() === '') { note('tick', 'Add the weight first. Just your body? Enter 0.'); return; }
    saveTyping();
    setBusy(true);
    try { if (await tick()) { tapped(); if (set.kind === 'working') onDone(set, name); } } finally { setBusy(false); }
  };
  const weightName = unit === 'lb' ? 'weight in pounds' : 'weight in kilograms';
  const names = { loadKg: each ? `${weightName}, each dumbbell` : weightName, reps: 'reps', durationS: 'minutes', distanceM: 'metres' };
  const words = { loadKg: ['Less weight', 'More weight'], reps: ['One rep less', 'One rep more'], durationS: ['Less time', 'More time'], distanceM: ['5 metres less', '5 metres more'] };
  const shown = [msg[a], msg[b], msg.tick ? { level: 'error', text: msg.tick } : null].find(Boolean);
  const title = { loadKg: kind === 'assisted' ? 'Assist' : kind === 'bodyweight' ? 'Added' : 'Weight', reps: 'Reps', durationS: 'Time', distanceM: 'Distance' };
  const box = (field, text, setText_, mode, side) => (
    <div class="stepper">
      {side}
      <button type="button" aria-label={words[field][0]} {...press(field, setText_, -1)}><Icon name="minus" size={18} strokeWidth={2.4} /></button>
      <div class="stepper-mid" onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.querySelector('input').focus(); }}>
        <input
          class="step-num" style={{ width: `${Math.max(text.replace(/[.,]/g, '').length + (/[.,]/.test(text) ? 0.55 : 0), 1) + 0.2}ch` }} inputmode={mode} aria-label={`Set ${label} ${names[field]}`} value={text} placeholder="–"
          aria-invalid={msg[field]?.level === 'error'} onFocus={(e) => e.currentTarget.select()}
          onInput={(e) => typing(field, e.currentTarget.value, setText_)} onBlur={() => save(field, text)}
        />
      </div>
      <button type="button" aria-label={words[field][1]} {...press(field, setText_, 1)}><Icon name="plus" size={18} strokeWidth={2.4} /></button>
    </div>
  );
  return (
    <>
      <div class="focus-now">
        {above}
        <div class="steppers">
          {!bare && box(a, ta, setTa, 'decimal', (
            <button type="button" class="stepper-name" aria-label={`Weights in ${unit}. Switch to ${unit === 'lb' ? 'kg' : 'lb'}`} onClick={flip}>
              <span>{title[a]}</span><span class="stepper-unit">{unitLabels('weighted', unit, each)[0]}<Icon name="swap" size={12} strokeWidth={2.2} /></span>
            </button>
          ))}
          {box(b, tb, setTb, b === 'reps' ? 'numeric' : 'decimal', <div class="stepper-name" aria-hidden="true"><span>{title[b]}</span>{b !== 'reps' && <span class="stepper-unit">{b === 'durationS' ? 'min' : 'm'}</span>}</div>)}
        </div>
        {shown && <div class={`set-msg ${shown.level}`} role="status">{shown.text}</div>}
        {below}
      </div>
      <div class="focus-cta">
        {slot}
        <button type="button" class={`btn-primary btn-big${fresh ? ' fresh' : ''}`} disabled={busy} onClick={doneIt}>{name} done</button>
      </div>
    </>
  );
}

const chartDay = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });

/** The best set of the last five workouts beside today's: weight, or reps when there's no weight. */
function PastChart({ kind, tops, best, rows, aim, unit }) {
  if (!isReps(kind) || kind === 'assisted' || !best) return null;
  const byReps = kind === 'bodyweight' && best.loadKg === 0;
  const val = (t) => (byReps ? t.reps : t.loadKg);
  const past = tops.slice(-5);
  const did = rows.filter((r) => r.set.completed).map((r) => r.set);
  const now = did.reduce((m, x) => (!m || better(kind, x, m) ? x : m), null);
  const coming = aim && aim.reps && (byReps || aim.loadKg) ? { loadKg: aim.loadKg ?? 0, reps: aim.reps } : null;
  const today = now && (!coming || !better(kind, coming, now)) ? now : coming ?? now;
  const nums = [...past.map(val), ...(today ? [val(today)] : [])];
  const hi = Math.max(...nums);
  const lo = Math.min(...nums);
  const floor = Math.max(0, lo - Math.max((hi - lo) * 0.6, hi * 0.08));
  const height = (v) => `${Math.round(8 + (hi > floor ? (v - floor) / (hi - floor) : 1) * 40)}px`;
  const show = (t) => (byReps ? String(t.reps) : fmtW(t.loadKg, unit));
  const beats = today && better(kind, today, best);
  const gap = !byReps && today && best.loadKg > today.loadKg ? toShown(best.loadKg, unit) - toShown(today.loadKg, unit) : 0;
  const line = !today ? '' : beats ? (now && today === now ? "That's your best yet." : 'That would be your best yet.')
    : gap > 0 && gap <= (unit === 'lb' ? 10 : 5) ? `${Math.round(gap * 100) / 100} ${unit} more would match it.` : '';
  return (
    <section class="past" aria-label="Your best here">
      <div class="row-between"><span class="muted small">{byReps ? 'Your most here' : 'Your heaviest here'}</span><strong>{setText(kind, best, unit)}</strong></div>
      <div class="past-bars" role="img" aria-label={`Best set in your last ${past.length === 1 ? 'workout' : `${past.length} workouts`}: ${past.map((t) => (byReps ? t.reps : fmtWU(t.loadKg, unit))).join(', ')}`}>
        {past.map((t, i) => <div key={i}><span>{show(t)}</span><i style={{ height: height(val(t)) }} /><span>{chartDay.format(new Date(`${t.date}T12:00:00`))}</span></div>)}
        {today && <div class="now"><span>{show(today)}</span><i style={{ height: height(val(today)) }} /><span>Today</span></div>}
      </div>
      {line && <div class={`small ${beats ? 'up' : 'muted'}`}>{line}</div>}
    </section>
  );
}
