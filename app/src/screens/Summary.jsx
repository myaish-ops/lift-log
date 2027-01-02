import { useLive } from '../lib/useLive.js';
import { loadSession, exposuresFor, setLightDay, setFeel, completedSessions, addToPlan, keepOutOfPlan } from '../data/sessions.js';
import { sessionVerdict, previousComparable, whatToBeat } from '../domain/progression.js';
import { headlineOf, milestonesCrossed, weekLine, feelHint, FEELS } from '../domain/afterWorkout.js';
import { detectRecords } from '../domain/records.js';
import { countedSets, summarize } from '../domain/sets.js';
import { fmtWU, toShown } from '../domain/units.js';
import { loadUnits } from '../data/units.js';
import { round1 } from '../domain/e1rm.js';
import { Icon } from '../ui/Icon.jsx';
import { href } from '../router.js';
import { WorkoutName } from '../ui/WorkoutName.jsx';
import { setsLine } from '../data/progress.js';
import { CountUp } from '../ui/CountUp.jsx';
import { drawWorkoutCard, shareCard } from '../lib/shareCard.js';
import { useState } from 'preact/hooks';
import { db, getMeta } from '../data/db.js';

const dateLabel = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
const RECORD_NAMES = {
  heaviest: 'Heaviest weight',
  'reps-at-load': 'Most reps at a weight',
  e1rm: 'Estimated max',
  volume: 'Exercise volume',
  distance: 'Longest distance',
  duration: 'Longest time',
};

/** After finishing (mode 'summary') or opened from History (mode 'view'). */
export function Summary({ id, mode = 'summary' }) {
  const data = useLive(async () => {
    const session = await loadSession(id);
    if (!session) return null;
    const rows = [];
    const units = await loadUnits();
    for (const ex of session.exercises) {
      const history = await exposuresFor(ex, { includeSessionId: id });
      const i = history.findIndex((h) => h.sessionId === id);
      if (i < 0) continue;
      const current = history[i];
      const before = history.slice(0, i);
      const unit = units.of(ex.historyKey);
      rows.push({
        ex,
        unit,
        verdict: sessionVerdict(previousComparable(history, i), current, unit),
        records: detectRecords(before, current),
        summary: summarize(current),
        counted: countedSets(current),
        next: whatToBeat(current, ex.target, { kind: ex.kind, unit, steps: ex.steps, sets: ex.targetSets }),
      });
    }
    return { session, rows, appUnit: units.app, ...(await context(session)) };
  }, [id]);

  if (data === undefined) return <main class="screen" aria-busy="true" />;
  if (data === null) return <main class="screen"><p class="muted body">This workout no longer exists.</p></main>;

  const { session, rows, totals, dates, planned: planDays, weekStart, feels, appUnit } = data;
  const sets = rows.reduce((n, r) => n + r.counted.length, 0);
  const planned = session.exercises.reduce((n, e) => n + e.sets.filter((s) => s.kind === 'working' && (!e.skipped || s.completed)).length, 0);
  const mins = session.endedAt ? Math.round((Date.parse(session.endedAt) - Date.parse(session.startedAt)) / 60000) : null;
  const records = rows.flatMap((r) => r.records.map((rec) => ({ ...rec, name: r.ex.name, kind: r.ex.kind, unit: r.unit })));
  const counts = { progressed: 0, held: 0, dropped: 0 };
  for (const r of rows) if (r.verdict.verdict) counts[r.verdict.verdict] += 1;
  const headline = headlineOf(counts, records, { lightDay: session.lightDay, firstEver: totals?.index === 0, setsDone: sets });
  const milestones = mode === 'summary' && totals ? milestonesCrossed(totals.before, totals.after, appUnit) : [];
  const week = mode === 'summary' && dates.length ? weekLine(dates, session.localDate, planDays, weekStart) : null;
  const nextUp = rows.filter((r) => r.counted.length && r.next);
  const hint = feelHint(feels);

  return (
    <main class="screen">
      <header class="stack-4">
        <div class="kicker">{session.dayName} · {dateLabel.format(new Date(`${session.localDate}T12:00:00`))}</div>
        <h1 class="title">{mode === 'summary' ? 'Workout complete' : 'Workout'}</h1>
        <p class="headline" id="headline">{headline}</p>
      </header>

      {(week || milestones.length > 0) && (
        <section class="stack-3" aria-label="Your week">
          {week && <div class="week-line"><Icon name="flame" size={16} /><span>{week.text}</span></div>}
          {milestones.map((m) => <div key={m} class="milestone" role="status"><Icon name="star" size={16} /><span>{m}</span></div>)}
        </section>
      )}

      {!session.planId && <WorkoutName key={id} session={session} />}
      {mode === 'summary' && <ExtraLifts session={session} rows={rows} />}

      <div class="tiles">
        <div class="tile"><div class="tile-num"><CountUp value={sets} /><span class="tile-unit"> /{planned}</span></div><div class="tile-label"><Icon name="list" size={13} />Working sets</div></div>
        <div class="tile"><div class="tile-num">{mins ?? '–'}<span class="tile-unit"> min</span></div><div class="tile-label"><Icon name="timer" size={13} />Duration</div></div>
        <div class={`tile${records.length ? ' tile-good' : ''}`}><div class="tile-num"><CountUp value={records.length} /></div><div class="tile-label"><Icon name="star" size={13} />Records</div></div>
      </div>

      {records.length > 0 && mode === 'summary' && (
        <div class="record-moment" role="status">
          <span class="burst" aria-hidden="true">{Array.from({ length: 12 }, (_, i) => <i key={i} style={{ '--i': i }} />)}</span>
          <Icon name="star" size={20} />
          <span>{records.length === 1 ? 'New record!' : `${records.length} new records!`}</span>
        </div>
      )}

      {records.length > 0 && (
        <section class="card list">
          {records.map((r, i) => (
            <div key={i} class="list-row row-between">
              <div class="stack-1">
                <div class="name row-gap"><span class="good"><Icon name="star" size={14} /></span>{RECORD_NAMES[r.type]}</div>
                <div class="muted small">{r.name} · {r.measured ? 'measured' : 'estimated'} · was {recordValue(r, r.previous)}</div>
              </div>
              <div class={`record-value${r.measured ? '' : ' estimate'}`}>{recordValue(r, r.value)}</div>
            </div>
          ))}
        </section>
      )}

      <div class="row-between">
        <h2 class="h2">Against last time</h2>
        {counts.progressed + counts.held + counts.dropped > 0 && <div class="muted small">{counts.progressed} up · {counts.held} held · {counts.dropped} down</div>}
      </div>
      <section class="card list">
        {rows.map((r) => (
          <div key={r.ex.id} class="list-row row-between">
            <div class="stack-1 shrink">
              <div class="name">{r.ex.name}</div>
              {r.counted.length > 0 && <div class="small">{setsLine(r.ex, r.unit)}{extrasLine(r.ex)}</div>}
              <div class="muted small">{r.counted.length ? r.verdict.verdict ? r.verdict.reason : 'First time logged' : 'No sets done'}</div>
            </div>
            {r.counted.length ? <Pill verdict={r.verdict.verdict} /> : <span class="pill pill-new">Skipped</span>}
          </div>
        ))}
      </section>

      {sets > 0 && (session.lightDay ? (
        <p class="muted small card next-up">Next time: back to your usual weights.</p>
      ) : nextUp.length > 0 && (
        <section class="stack-3" aria-labelledby="next-h">
          <h2 class="h2" id="next-h">Next time</h2>
          <div class="card list">
            {nextUp.map((r) => (
              <div key={r.ex.id} class="list-row stack-1">
                <div class="name">{r.ex.name}</div>
                <div class="small next-aim">{r.next.text}</div>
              </div>
            ))}
          </div>
        </section>
      ))}

      {sets > 0 && (
        <section class="card stack-3" aria-labelledby="feel-h">
          <h2 class="h2" id="feel-h">How did it feel?</h2>
          <div class="segmented feel" role="radiogroup" aria-labelledby="feel-h">
            {FEELS.map(([k, label]) => (
              <button key={k} role="radio" aria-checked={session.feel === k} class={session.feel === k ? 'on' : ''}
                onClick={() => setFeel(id, session.feel === k ? null : k)}>{label}</button>
            ))}
          </div>
          {session.feel && <p class="muted small" role="status">{hint || 'Saved. The app looks at how this day felt the last few times.'}</p>}
        </section>
      )}

      <div class="row-gap-8">
        <button class="btn-secondary grow" aria-pressed={session.lightDay} onClick={() => setLightDay(id, !session.lightDay)}>
          {session.lightDay ? 'Light day ✓' : 'Tag as light day'}
        </button>
        {mode === 'view' ? (
          <a class="btn-secondary grow" href={href('log', id)}>Edit sets</a>
        ) : (
          <a class="btn-light grow" href={href('today')}>Done</a>
        )}
      </div>
      {session.lightDay && <p class="muted small">Light days are left out of comparisons, so a planned easy workout never reads as a drop.</p>}
      {sets > 0 && <ShareWorkout session={session} rows={rows} records={records} sets={sets} mins={mins} unit={appUnit} />}
    </main>
  );
}

/** Totals before and after this workout, the dates for the week line, and how this day felt lately. */
async function context(session) {
  const order = (await completedSessions()).sort((a, b) => (a.startedAt < b.startedAt ? -1 : 1));
  const index = order.findIndex((s) => s.id === session.id);
  if (index < 0) return { totals: null, dates: [], planned: 0, weekStart: 1, feels: [session.feel] };
  const upTo = order.slice(0, index + 1);
  const ids = new Set(upTo.map((s) => s.id));
  const [sets, exercises, weekStart, days] = await Promise.all([
    db.sets.toArray(),
    db.sessionExercises.toArray(),
    getMeta('weekStart'),
    session.planVersionId ? db.planDays.filter((d) => d.versionId === session.planVersionId).count() : 0,
  ]);
  const kindOf = new Map(exercises.map((e) => [e.id, e.kind]));
  const add = (t, x) => ({ ...t, sets: t.sets + 1, kg: t.kg + (kindOf.get(x.sessionExerciseId) === 'weighted' ? (x.loadKg ?? 0) * (x.reps ?? 0) : 0) });
  let before = { workouts: index, sets: 0, kg: 0 };
  let mine = { sets: 0, kg: 0 };
  for (const x of sets) {
    if (!x.completed || x.kind !== 'working' || !ids.has(x.sessionId)) continue;
    if (x.sessionId === session.id) mine = add(mine, x); else before = add(before, x);
  }
  const after = { workouts: index + 1, sets: before.sets + mine.sets, kg: before.kg + mine.kg };
  const sameDay = upTo.filter((s) => (session.planDayId ? s.planDayId === session.planDayId : s.dayName === session.dayName));
  return { totals: { index, before, after }, dates: upTo.map((s) => s.localDate), planned: days, weekStart: weekStart ?? 1, feels: sameDay.map((s) => s.feel) };
}

/** Exercises added during this workout: into the plan too, or just today? */
function ExtraLifts({ session, rows }) {
  const [error, setError] = useState('');
  const [added, setAdded] = useState([]);
  const extras = rows.filter((r) => r.ex.added === 'new' && r.counted.length);
  if (!session.planId || (extras.length === 0 && added.length === 0)) return null;
  const add = async (r) => {
    setError('');
    try { await addToPlan(session, r.ex, r.counted); setAdded((a) => (a.includes(r.ex.name) ? a : [...a, r.ex.name])); } catch (e) { setError(e.message); }
  };
  return (
    <section class="card card-accent stack-3" aria-label="Added exercises">
      {extras.length > 0 && <div class="name">Add {extras.length === 1 ? 'it' : 'them'} to your plan too?</div>}
      {extras.map((r) => (
        <div key={r.ex.id} class="row-between">
          <div class="stack-1"><div>{r.ex.name}</div><div class="muted small">Every {session.dayName}, {r.counted.length} {r.counted.length === 1 ? 'set' : 'sets'}</div></div>
          <button class="btn-small" aria-label={`Add ${r.ex.name} to the plan`} onClick={() => add(r)}><Icon name="plus" size={14} strokeWidth={2.2} />Add</button>
        </div>
      ))}
      {extras.length > 0 && <button class="btn-secondary" onClick={() => keepOutOfPlan(session.id)}>Just today</button>}
      {added.length > 0 && <p class="small" role="status">{added.join(', ')} added to {session.dayName} in your plan.</p>}
      {error && <p class="field-error" role="alert">{error}</p>}
    </section>
  );
}

function recordValue(r, v) {
  if (r.type === 'reps-at-load') return `${v} reps at ${fmtWU(r.loadKg, r.unit)}`;
  if (r.type === 'e1rm') return `~${round1(toShown(v, r.unit)).toFixed(1)} ${r.unit}`;
  if (r.type === 'distance') return `${v} m`;
  if (r.type === 'duration') return `${Math.round(v / 60)} min`;
  return fmtWU(v, r.unit);
}

function Pill({ verdict }) {
  if (!verdict) return <span class="pill pill-new">New</span>;
  const map = { progressed: ['pill-good', 'up', 'Progressed'], held: ['pill-held', 'flat', 'Held'], dropped: ['pill-drop', 'down', 'Dropped'] };
  const [cls, icon, text] = map[verdict];
  return <span class={`pill ${cls}`}><Icon name={icon} size={13} strokeWidth={2.6} />{text}</span>;
}

/** Warm-up and drop sets, which don't count towards progress, noted after the working sets. */
function extrasLine(ex) {
  const done = (ex.sets ?? []).filter((x) => x.completed);
  const w = done.filter((x) => x.kind === 'warmup').length;
  const d = done.filter((x) => x.kind === 'drop').length;
  const parts = [w ? `${w} warm-up` : '', d ? `${d} drop` : ''].filter(Boolean);
  return parts.length ? ` · plus ${parts.join(', ')}` : '';
}

const fileName = (t) => `${t}.png`.replace(/[^\p{L}\p{N} ._-]+/gu, ' ').replace(/\s+/g, ' ');

function ShareWorkout({ session, rows, records, sets, mins, unit }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const share = async () => {
    setBusy(true); setError('');
    try {
      const volumeKg = rows.reduce((t, r) => t + (r.ex.kind === 'weighted' ? r.counted.reduce((a, x) => a + (x.loadKg ?? 0) * x.reps, 0) : 0), 0);
      const card = await drawWorkoutCard({
        dayName: session.dayName,
        date: dateLabel.format(new Date(`${session.localDate}T12:00:00`)),
        sets,
        volume: toShown(volumeKg, unit),
        unit,
        minutes: mins,
        lines: rows.filter((r) => r.counted.length).map((r) => ({ name: r.ex.name, sets: setsLine(r.ex, r.unit), loads: r.counted.map((x) => (r.ex.kind === 'time' ? x.durationS : r.ex.kind === 'distance' ? x.distanceM : (x.loadKg || 1) * x.reps)) })),
        records: records.map((r) => ({ name: r.name, label: RECORD_NAMES[r.type].toLowerCase(), value: recordValue(r, r.value) })),
        handle: (await getMeta('shareName')) ?? '',
      });
      await shareCard(card, fileName(`Lift Log ${session.localDate} ${session.dayName}`));
    } catch (e) { setError('The picture could not be made. Try again.'); console.error(e); }
    setBusy(false);
  };
  return (
    <>
      <button class="btn-secondary" disabled={busy} onClick={share}><Icon name="upload" size={16} />{busy ? 'Making the picture…' : 'Share this workout'}</button>
      {error && <p class="field-error" role="alert">{error}</p>}
    </>
  );
}
