import { useEffect, useRef, useState } from 'preact/hooks';
import { useLive } from '../lib/useLive.js';
import { db, getMeta, setMeta } from '../data/db.js';
import {
  loadSession, exposuresFor, addSet, updateSet, removeSet, completeSet, uncompleteSet, finishSession, discardSession,
} from '../data/sessions.js';
import { formatTarget, restFromNotes, beatsLastTime } from '../domain/workout.js';
import { whatToBeat } from '../domain/progression.js';
import { isComparable, countedSets, fmtKg } from '../domain/sets.js';
import { parseNumber } from '../domain/parse.js';
import { Icon } from '../ui/Icon.jsx';
import { go, href } from '../router.js';

export function Logger({ id }) {
  const session = useLive(() => loadSession(id), [id]);
  const lastTimes = useLive(async () => {
    const s = await db.sessions.get(id);
    if (!s) return {};
    const ses = await db.sessionExercises.where('sessionId').equals(id).toArray();
    const out = {};
    for (const se of ses) {
      const history = (await exposuresFor(se.exerciseKey, { excludeSessionId: id })).filter(isComparable);
      out[se.id] = history.at(-1) ?? null;
    }
    return out;
  }, [id]);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  if (session === undefined || lastTimes === undefined) return <main class="screen" aria-busy="true" />;
  if (session === null) {
    return (
      <main class="screen">
        <p class="muted body">This workout no longer exists.</p>
        <a class="btn-secondary" href={href('today')}>Back to Today</a>
      </main>
    );
  }

  const done = session.exercises.flatMap((e) => e.sets).filter((s) => s.completed && s.kind === 'working').length;
  const total = session.exercises.flatMap((e) => e.sets).filter((s) => s.kind === 'working').length;
  const editingPast = session.status === 'completed';

  const finish = async () => {
    if (!editingPast) await finishSession(id);
    go('summary', id);
  };

  return (
    <main class="screen logger">
      <header class="logger-head">
        <a class="icon-btn" href={editingPast ? href('session', id) : href('today')} aria-label={editingPast ? 'Back to session' : 'Back to Today'}>
          <Icon name="back" size={20} />
        </a>
        <div class="logger-title">
          <div class="name">{session.dayName}</div>
          <div class="muted small">{editingPast ? 'Editing a past session' : <Elapsed since={session.startedAt} />} · {done}/{total} sets</div>
        </div>
        <button class="btn-light" onClick={finish}>{editingPast ? 'Done' : 'Finish'}</button>
      </header>

      {!editingPast && <RestTimer />}

      {session.exercises.map((ex) => (
        <ExerciseCard key={ex.id} ex={ex} last={lastTimes[ex.id]} />
      ))}

      {!editingPast && (
        <section class="stack-3">
          {!confirmDiscard ? (
            <button class="btn-ghost" onClick={() => setConfirmDiscard(true)}>Discard this workout</button>
          ) : (
            <div class="card stack-3" role="alert">
              <div class="body">Discard this workout? Its sets will be deleted. This can't be undone.</div>
              <div class="row-gap-8">
                <button class="btn-secondary grow" onClick={() => setConfirmDiscard(false)}>Keep it</button>
                <button class="btn-danger grow" onClick={async () => { await discardSession(id); go('today'); }}>Discard</button>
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
function beep() {
  try {
    if (!audioCtx) return;
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.frequency.value = 880;
    g.gain.setValueAtTime(0.0001, audioCtx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.3, audioCtx.currentTime + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.5);
    o.connect(g).connect(audioCtx.destination);
    o.start();
    o.stop(audioCtx.currentTime + 0.55);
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
      beep();
      navigator.vibrate?.([200, 100, 200]);
    }
  }, [now, rest]);

  if (!rest) return null;
  const left = Math.max(0, Math.ceil((rest.endAt - now) / 1000));
  const over = left === 0;
  const pct = Math.min(100, Math.max(0, 100 - (left / rest.totalS) * 100));
  const mmss = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;

  return (
    <section class={`card rest${over ? ' rest-over' : ''}`} role="timer" aria-live={over ? 'assertive' : 'off'} aria-label={over ? 'Rest over' : `Rest, ${mmss} left`}>
      <div class="grow stack-2">
        <div class="row-gap"><span class="kicker row-gap"><Icon name="timer" size={14} />Rest</span><span class="rest-time">{over ? 'Go' : mmss}</span></div>
        <div class="bar"><div class="bar-fill" style={{ width: `${pct}%` }} /></div>
      </div>
      {!over && (
        <button class="btn-small" onClick={() => setMeta('rest', { endAt: rest.endAt + 30000, totalS: rest.totalS + 30 })}>+30 s</button>
      )}
      <button class="btn-small" onClick={() => setMeta('rest', null)}>{over ? 'Close' : 'Skip'}</button>
    </section>
  );
}

// ---------- one exercise ----------

function ExerciseCard({ ex, last }) {
  const [showNotes, setShowNotes] = useState(false);
  const lastWorking = last ? countedSets(last) : [];
  const hint = last ? whatToBeat(last, ex.target, { kind: ex.kind }) : null;
  let n = 0;
  const rows = ex.sets.map((s) => {
    if (s.kind === 'working') n += 1;
    return { set: s, label: s.kind === 'warmup' ? 'W' : s.kind === 'drop' ? 'D' : String(n), workingIndex: s.kind === 'working' ? n - 1 : null };
  });
  const rest = restFromNotes(ex.notes, ex.kind === 'time' || ex.kind === 'distance' ? 90 : 120);

  const repeatLast = async () => {
    const working = ex.sets.filter((s) => s.kind === 'working');
    for (const [i, s] of working.entries()) {
      const l = lastWorking[i];
      if (!l || s.completed || s.reps !== null || s.loadKg !== null || s.durationS !== null || s.distanceM !== null) continue;
      await updateSet(s.id, { loadKg: l.loadKg ?? null, reps: l.reps ?? null, durationS: l.durationS ?? null, distanceM: l.distanceM ?? null });
    }
  };

  return (
    <section class="card exercise" aria-label={ex.name}>
      <div class="row-between">
        <div class="stack-1">
          <h2 class="h2">{ex.name}</h2>
          <div class="muted small">{formatTarget(ex.targetSets, ex.target)}{lastWorking.length > 0 ? ` · last ${lastText(ex.kind, lastWorking)}` : ''}</div>
        </div>
        {ex.notes && (
          <button class="icon-btn" aria-expanded={showNotes} aria-label={showNotes ? 'Hide notes' : 'Show notes'} onClick={() => setShowNotes(!showNotes)}>
            <Icon name="list" size={18} />
          </button>
        )}
      </div>
      {showNotes && <p class="notes">{ex.notes}</p>}
      {hint && <div class="chip chip-good"><Icon name="target" size={14} />{hint.text}</div>}

      <div class={`set-grid head kind-${ex.kind}`} aria-hidden="true">
        <div>Set</div>
        <div>{unitLabels(ex.kind)[0]}</div>
        <div>{unitLabels(ex.kind)[1]}</div>
        <div>Done</div>
      </div>
      {rows.map(({ set, label, workingIndex }) => (
        <SetRow
          key={set.id}
          set={set}
          kind={ex.kind}
          label={label}
          last={workingIndex !== null ? lastWorking[workingIndex] : null}
          rest={set.kind === 'warmup' ? 60 : rest}
          canRemove={!set.completed}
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

function unitLabels(kind) {
  if (kind === 'time') return ['kg', 'min'];
  if (kind === 'distance') return ['kg', 'm'];
  if (kind === 'bodyweight') return ['+kg', 'Reps'];
  if (kind === 'assisted') return ['Assist kg', 'Reps'];
  return ['kg', 'Reps'];
}

function lastText(kind, sets) {
  if (kind === 'time') return sets.map((s) => `${Math.round((s.durationS ?? 0) / 60)} min`).join(', ');
  if (kind === 'distance') return sets.map((s) => `${s.distanceM} m`).join(', ');
  return sets.map((s) => `${fmtKg(s.loadKg ?? 0)} × ${s.reps}`).join(', ');
}

// ---------- one set ----------

function fieldsFor(kind) {
  if (kind === 'time') return ['loadKg', 'durationS'];
  if (kind === 'distance') return ['loadKg', 'distanceM'];
  return ['loadKg', 'reps'];
}

const toText = (field, v) => (v === null || v === undefined ? '' : field === 'durationS' ? String(Math.round((v / 60) * 100) / 100) : String(v));
const fromText = (field, t) => {
  const n = parseNumber(t);
  if (n === null || n < 0) return null;
  if (field === 'durationS') return Math.round(n * 60);
  if (field === 'reps') return Number.isInteger(n) ? n : Math.round(n);
  return n;
};

function SetRow({ set, kind, label, last, rest, canRemove }) {
  const [a, b] = fieldsFor(kind);
  const [ta, setTa] = useState(toText(a, set[a]));
  const [tb, setTb] = useState(toText(b, set[b]));
  const [error, setError] = useState('');

  // Each field follows its own saved value, so saving one never wipes what's being typed in the other.
  useEffect(() => { setTa(toText(a, set[a])); }, [set[a]]);
  useEffect(() => { setTb(toText(b, set[b])); }, [set[b]]);

  const save = (field, text) => updateSet(set.id, { [field]: fromText(field, text) });

  const tick = async () => {
    unlockAudio();
    if (set.completed) { await uncompleteSet(set.id); return; }
    let va = fromText(a, ta);
    let vb = fromText(b, tb);
    if (vb === null && ta === '' && tb === '' && last) {
      // One tap on an empty row repeats last time's numbers for this set.
      va = last[a] ?? null;
      vb = last[b] ?? null;
    }
    if (vb === null || vb <= 0) {
      setError(b === 'reps' ? 'Enter reps first' : b === 'durationS' ? 'Enter minutes first' : 'Enter metres first');
      return;
    }
    setError('');
    await completeSet(set.id, { [a]: va ?? (kind === 'bodyweight' ? 0 : null), [b]: vb }, rest);
  };

  const beat = set.completed && set.kind === 'working' && beatsLastTime(kind, set, last);
  const ph = (field) => (last ? toText(field, last[field]) : '');
  const names = { loadKg: 'weight in kilograms', reps: 'reps', durationS: 'minutes', distanceM: 'metres' };

  return (
    <div class={`set-grid${set.completed ? ' done' : ''}${set.kind !== 'working' ? ' extra' : ''}`}>
      <div class="set-label">
        {label}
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
          onInput={(e) => setTa(e.currentTarget.value)}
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
          onInput={(e) => setTb(e.currentTarget.value)}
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
      {error && <div class="set-error" role="status">{error}</div>}
    </div>
  );
}
