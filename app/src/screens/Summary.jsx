import { useLive } from '../lib/useLive.js';
import { loadSession, exposuresFor, setLightDay } from '../data/sessions.js';
import { sessionVerdict, previousComparable } from '../domain/progression.js';
import { detectRecords } from '../domain/records.js';
import { countedSets, fmtKg, summarize } from '../domain/sets.js';
import { round1 } from '../domain/e1rm.js';
import { Icon } from '../ui/Icon.jsx';
import { href } from '../router.js';
import { setsLine } from '../data/progress.js';
import { CountUp } from '../ui/CountUp.jsx';
import { drawWorkoutCard, shareCard } from '../lib/shareCard.js';
import { useState } from 'preact/hooks';
import { getMeta } from '../data/db.js';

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
    for (const ex of session.exercises) {
      const history = await exposuresFor(ex, { includeSessionId: id });
      const i = history.findIndex((h) => h.sessionId === id);
      if (i < 0) continue;
      const current = history[i];
      const before = history.slice(0, i);
      rows.push({
        ex,
        verdict: sessionVerdict(previousComparable(history, i), current),
        records: detectRecords(before, current),
        summary: summarize(current),
        counted: countedSets(current),
      });
    }
    return { session, rows };
  }, [id]);

  if (data === undefined) return <main class="screen" aria-busy="true" />;
  if (data === null) return <main class="screen"><p class="muted body">This session no longer exists.</p></main>;

  const { session, rows } = data;
  const sets = rows.reduce((n, r) => n + r.counted.length, 0);
  const planned = session.exercises.reduce((n, e) => n + e.sets.filter((s) => s.kind === 'working').length, 0);
  const mins = session.endedAt ? Math.round((Date.parse(session.endedAt) - Date.parse(session.startedAt)) / 60000) : null;
  const records = rows.flatMap((r) => r.records.map((rec) => ({ ...rec, name: r.ex.name, kind: r.ex.kind })));
  const counts = { progressed: 0, held: 0, dropped: 0 };
  for (const r of rows) if (r.verdict.verdict) counts[r.verdict.verdict] += 1;

  return (
    <main class="screen">
      <header class="stack-4">
        <div class="kicker">{session.dayName} · {dateLabel.format(new Date(`${session.localDate}T12:00:00`))}</div>
        <h1 class="title">{mode === 'summary' ? 'Workout complete' : 'Session'}</h1>
      </header>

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
        <div class="muted small">{counts.progressed} up · {counts.held} held · {counts.dropped} down</div>
      </div>
      <section class="card list">
        {rows.map((r) => (
          <div key={r.ex.id} class="list-row row-between">
            <div class="stack-1 shrink">
              <div class="name">{r.ex.name}</div>
              {r.counted.length > 0 && <div class="small">{setsLine(r.ex)}{extrasLine(r.ex)}</div>}
              <div class="muted small">{r.counted.length ? r.verdict.verdict ? r.verdict.reason : 'First time logged' : 'No sets done'}</div>
            </div>
            {r.counted.length ? <Pill verdict={r.verdict.verdict} /> : <span class="pill pill-new">Skipped</span>}
          </div>
        ))}
      </section>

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
      {session.lightDay && <p class="muted small">Light days are left out of comparisons, so a planned easy session never reads as a drop.</p>}
      {sets > 0 && <ShareWorkout session={session} rows={rows} records={records} sets={sets} mins={mins} />}
    </main>
  );
}

function recordValue(r, v) {
  if (r.type === 'reps-at-load') return `${v} reps at ${fmtKg(r.loadKg)} kg`;
  if (r.type === 'e1rm') return `~${round1(v).toFixed(1)} kg`;
  if (r.type === 'distance') return `${v} m`;
  if (r.type === 'duration') return `${Math.round(v / 60)} min`;
  return `${fmtKg(v)} kg`;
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

function ShareWorkout({ session, rows, records, sets, mins }) {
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
        volumeKg,
        minutes: mins,
        lines: rows.filter((r) => r.counted.length).map((r) => ({ name: r.ex.name, sets: setsLine(r.ex), loads: r.counted.map((x) => (r.ex.kind === 'time' ? x.durationS : r.ex.kind === 'distance' ? x.distanceM : (x.loadKg || 1) * x.reps)) })),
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
