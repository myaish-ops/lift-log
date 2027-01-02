// Adding workouts from the past: one you forgot to log, or all of them from another app.
import { useRef, useState } from 'preact/hooks';
import { useLive } from '../lib/useLive.js';
import { loadActivePlan, listCustomExercises } from '../data/plans.js';
import { rowsFromCsv } from '../data/planDraft.js';
import { startSession, lateSession, discardSession, completedSessions } from '../data/sessions.js';
import { matchAll, countNew, saveHistory, listImports, removeImport, SOURCES } from '../data/historyImport.js';
import { readHistory } from '../domain/historyImport.js';
import { localDateOf, addDays } from '../domain/dates.js';
import { repeatedDay, WEEKDAY } from '../domain/schedule.js';
import { AgainAsk } from '../ui/AgainAsk.jsx';
import { timeZone, getMeta } from '../data/db.js';
import { loadUnits } from '../data/units.js';
import { ExercisePicker } from '../ui/ExercisePicker.jsx';
import { Icon } from '../ui/Icon.jsx';
import { go, href } from '../router.js';

const long = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const fmt = (d) => long.format(new Date(`${d}T12:00:00`));
const num = (n) => n.toLocaleString('en-GB');
const plural = (n, word) => `${num(n)} ${word}${n === 1 ? '' : 's'}`;

/** "3 Mar 2025 to 20 Dec 2026", or one date */
function spanOf(workouts) {
  const d = workouts.map((w) => w.date).sort();
  return d[0] === d.at(-1) ? fmt(d[0]) : `${fmt(d[0])} to ${fmt(d.at(-1))}`;
}

function Head({ title, kicker }) {
  return (
    <header class="row-gap-12">
      <a class="icon-btn" href={href('history')} aria-label="Back to History"><Icon name="back" size={20} /></a>
      <div class="stack-1">
        <div class="kicker">{kicker}</div>
        <h1 class="title">{title}</h1>
      </div>
    </header>
  );
}

// ---------- one missed workout ----------

export function MissedWorkout() {
  const today = localDateOf(new Date(), timeZone());
  const data = useLive(async () => ({ plan: await loadActivePlan(), open: await lateSession(), done: await completedSessions(), weekStart: (await getMeta('weekStart')) ?? 1 }), []);
  const [again, setAgain] = useState(null); // a day already done that week, waiting for an answer
  const [date, setDate] = useState(addDays(today, -1));
  const [error, setError] = useState('');
  const busy = useRef(false);
  if (data === undefined) return <main class="screen" aria-busy="true" />;
  const { plan, open, done, weekStart } = data;
  const begin = async (day, extra) => {
    if (!date || date > today || date < '2000-01-01') { setError('Pick today or an earlier day'); return; }
    const weekday = day && extra === undefined ? repeatedDay({ planId: plan.id, days: plan.days, sessions: done, date, weekStart, position: day.position }) : null;
    if (weekday !== null) { setAgain({ day, weekday }); return; }
    if (busy.current) return;
    busy.current = true;
    go('log', await startSession(day ? plan : null, day, { date, extra: extra === true }));
  };
  return (
    <main class="screen">
      <Head title="Missed workout" kicker="Add to History" />
      {open ? (
        <section class="card card-accent stack-3">
          <div class="name">You're still adding one from {fmt(open.localDate)}</div>
          <a class="btn-primary" href={href('log', open.id)}>Carry on</a>
          <button class="btn-secondary" onClick={() => discardSession(open.id)}>Discard it</button>
        </section>
      ) : (
        <>
          <label class="field">
            <span class="field-label">When was it?</span>
            <input class="text-input" type="date" value={date} max={today} aria-invalid={!!error} onInput={(e) => { setDate(e.currentTarget.value); setError(''); setAgain(null); }} />
            {error && <span class="field-msg" role="alert">{error}</span>}
          </label>
          {again && <AgainAsk weekday={WEEKDAY[again.weekday]} onPick={(extra) => begin(again.day, extra)} />}
          <section class="stack-3" aria-labelledby="which-h">
            <h2 class="h2" id="which-h">What did you do?</h2>
            <div class="choices">
              {(plan?.days ?? []).map((d) => (
                <button key={d.id} class="choice" onClick={() => begin(d)}>
                  <span class="choice-name">{d.name}</span>
                  <span class="muted small">{plural(d.exercises.length, 'exercise')} from {plan.name}</span>
                </button>
              ))}
              <button class="choice" onClick={() => begin(null)}>
                <span class="choice-name">Something else</span>
                <span class="muted small">Not in your plan: other exercises, a run, a match</span>
              </button>
            </div>
          </section>
          <p class="muted small">Next, fill in your sets and tap Save. Your charts and records count it on that date.</p>
        </>
      )}
    </main>
  );
}

// ---------- everything from another app ----------

export function BringHistory() {
  const today = localDateOf(new Date(), timeZone());
  const imports = useLive(listImports, []);
  const [rows, setRows] = useState(null);
  const [answers, setAnswers] = useState({ unit: null, order: null });
  const [matches, setMatches] = useState(null);
  const [fresh, setFresh] = useState(0);
  const [picking, setPicking] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(null);
  const [removing, setRemoving] = useState(null);
  const saving = useRef(false);

  const read = (data, a) => readHistory(data, { unit: a.unit ?? undefined, order: a.order ?? undefined, today });
  const history = rows ? read(rows, answers) : null;
  const orderOpen = !!history?.ok && history.needsOrder && !answers.order;
  const questions = Number(!!orderOpen) + Number(!!history?.ok && !!history.needsUnit && !answers.unit);
  const waiting = questions > 0;

  const load = async (data, a) => {
    const r = read(data, a);
    if (!r.ok) return r;
    setFresh(await countNew(r.workouts));
    return r;
  };

  const choose = async (file) => {
    setError(''); setDone(null); setRows(null); setAnswers({ unit: null, order: null });
    if (!file) return;
    if (file.size > 25 * 1024 * 1024) { setError('That file is over 25 MB. An export is usually much smaller.'); return; }
    setBusy('Reading…');
    try {
      let sheets;
      if (/\.xlsx$/i.test(file.name)) {
        const { default: readAll } = await import('read-excel-file/browser');
        sheets = (await readAll(file)).map((s) => s.data);
      } else if (/\.(csv|txt)$/i.test(file.name) || /text\/(csv|plain)/.test(file.type)) sheets = [rowsFromCsv(await file.text())];
      else { setError('Choose the .csv file you exported, or an .xlsx sheet.'); return; }
      let best = null;
      for (const data of sheets) { const r = await load(data, {}); if (r.ok) { best = { data, r }; break; } best ??= { data: null, r }; }
      if (!best?.data) { setError(best?.r.error ?? 'That file is empty.'); return; }
      setMatches(matchAll(best.r.names, await listCustomExercises()));
      setRows(best.data);
    } catch (e) {
      console.error('[liftlog] history file', e);
      setError("We couldn't read that file. Export it again and try once more.");
    } finally { setBusy(''); }
  };

  const answer = (k, v) => { const a = { ...answers, [k]: v }; setAnswers(a); load(rows, a); };

  const save = async () => {
    if (saving.current) return;
    saving.current = true; setBusy('Adding…'); setError('');
    try {
      const r = await saveHistory(history, matches);
      const inLb = history.workouts.some((w) => w.exercises.some((e) => e.sets.some((s) => s.load !== null && s.unit === 'lb')));
      setDone({ ...r, inLb: r.added > 0 && inLb && (await loadUnits()).app === 'kg' }); setRows(null);
      document.querySelector('main')?.scrollTo({ top: 0 });
    } catch (e) {
      console.error('[liftlog] history import', e);
      setError('Nothing was added: the phone could not save it. Check the free space on your phone and try again.');
    } finally { saving.current = false; setBusy(''); }
  };

  return (
    <main class="screen">
      <Head title="Bring your history" kicker="From another app" />

      {done && (
        <section class="card card-accent stack-3" role="status">
          <div class="name">{done.added ? `${plural(done.added, 'workout')} added` : 'Nothing new to add'}</div>
          <p class="muted small">{done.added ? `${plural(done.sets, 'set')}. Your charts, records and grey hints use them from now on.` : 'Every workout in that file is already here.'}{done.added && done.alreadyHere ? ` ${plural(done.alreadyHere, 'workout')} already here, left as they were.` : ''}</p>
          {done.inLb && <p class="small">Your file was in pounds, and the app shows kilograms. To see pounds, go to Settings and pick Pounds under Settings.</p>}
          <a class="btn-primary" href={href('history')}>See History</a>
        </section>
      )}

      {!history && (
        <section class="card stack-3">
          <p class="muted body">Bring your old workouts from Strong, Hevy or your own spreadsheet, so your records and charts carry on.</p>
          <ol class="faq-steps">
            <li>Strong: in its settings, look for Export data.</li>
            <li>Hevy: in its settings, look for Export &amp; Import Data, then export your workouts.</li>
            <li>Your own sheet: one row per set, with columns called Date, Exercise, Weight and Reps.</li>
          </ol>
          <label class={`btn-primary file-btn${busy ? ' disabled' : ''}`}>
            <Icon name="upload" size={18} />{busy || 'Choose the file'}
            <input type="file" accept=".csv,.xlsx,.txt,text/csv,text/plain,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" disabled={!!busy} onChange={(e) => { choose(e.currentTarget.files?.[0]); e.currentTarget.value = ''; }} />
          </label>
          {error && <span class="field-msg" role="alert">{error}</span>}
          <p class="muted small">Read on your phone. Nothing is added until you say so.</p>
        </section>
      )}

      {history?.ok && (
        <>
          <section class="card stack-3" aria-label="What we found">
            <div class="card-title">{plural(history.workouts.length, 'workout')}</div>
            <div class="muted small">From {SOURCES[history.source]} · {spanOf(history.workouts)} · {plural(history.names.length, 'exercise')}</div>
            {!orderOpen && fresh < history.workouts.length && <p class="small">{plural(history.workouts.length - fresh, 'workout')} already here. {fresh ? `${num(fresh)} will be added.` : 'Nothing new to add.'}</p>}
            {history.skipped > 0 && <p class="muted small">{plural(history.skipped, 'row')} left out: no date, no reps, or in the future.</p>}
            {history.needsUnit && (orderOpen || fresh > 0) && (
              <div class="field">
                <span class="field-label" id="hu">The file doesn't say. Were your weights in kg or lb?</span>
                <div class="segmented segmented-2" role="radiogroup" aria-labelledby="hu">
                  {['kg', 'lb'].map((u) => <button key={u} role="radio" aria-checked={answers.unit === u} class={answers.unit === u ? 'on' : ''} onClick={() => answer('unit', u)}>{u}</button>)}
                </div>
              </div>
            )}
            {history.needsOrder && (
              <div class="field">
                <span class="field-label" id="ho">How are the dates written?</span>
                <div class="segmented segmented-2" role="radiogroup" aria-labelledby="ho">
                  {[['dmy', 'Day/month/year'], ['mdy', 'Month/day/year']].map(([o, label]) => <button key={o} role="radio" aria-checked={answers.order === o} class={answers.order === o ? 'on' : ''} onClick={() => answer('order', o)}>{label}</button>)}
                </div>
              </div>
            )}
          </section>

          <section class="stack-3" aria-labelledby="names-h">
            <h2 class="h2" id="names-h">Check the exercises</h2>
            <p class="muted small">The arrow shows which lift each one joins, so its history carries on there. Tap any that's wrong.</p>
            <div class="card list">
              {history.names.map((n) => {
                const lib = matches.get(n.name)?.lib;
                return (
                  <button key={n.name} class="list-row match-row" onClick={() => setPicking(n.name)}>
                    <span class="stack-1">
                      <span>{n.name}</span>
                      <span class="muted small">{lib ? <>→ {lib.name}</> : 'Kept as your own exercise'} · {plural(n.count, 'workout')}</span>
                    </span>
                    <Icon name={lib ? 'check' : 'edit'} size={16} />
                  </button>
                );
              })}
            </div>
          </section>
          {waiting && fresh > 0 && <p class="small" role="status">Answer {questions === 1 ? 'the question' : 'the questions'} at the top first.</p>}
          {error && <p class="field-error" role="alert">{error}</p>}
          <div class="row-gap-8">
            <button class="btn-secondary grow" onClick={() => setRows(null)}>Cancel</button>
            <button class="btn-primary grow" disabled={!!busy || waiting || fresh === 0} onClick={save}>{busy || `Add ${plural(fresh, 'workout')}`}</button>
          </div>
        </>
      )}

      {picking && (
        <ExercisePicker
          title={`"${picking}" is…`}
          note="Pick the lift it really is, or add it as your own."
          onClose={() => setPicking(null)}
          onPick={(ex) => { setMatches(new Map(matches).set(picking, { lib: ex, like: null })); setPicking(null); }}
        />
      )}

      {!history && imports?.length > 0 && (
        <section class="stack-3" aria-labelledby="past-h">
          <h2 class="h2" id="past-h">Brought in before</h2>
          <div class="card list">
            {imports.map((x) => (
              <div key={x.id} class="list-row stack-3">
                <div class="row-between">
                  <div class="stack-1">
                    <div>{plural(x.workouts, 'workout')} from {SOURCES[x.from] ?? 'a file'}</div>
                    <div class="muted small">{x.first === x.last ? fmt(x.first) : `${fmt(x.first)} to ${fmt(x.last)}`}</div>
                  </div>
                  {removing !== x.id && <button class="btn-small" onClick={() => setRemoving(x.id)}>Undo</button>}
                </div>
                {removing === x.id && (
                  <div class="stack-3" role="alert">
                    <p class="small">Take {x.workouts === 1 ? 'this workout' : `these ${num(x.workouts)} workouts`} back out? Workouts you logged in Lift Log stay.</p>
                    <div class="row-gap-8">
                      <button class="btn-secondary grow" onClick={() => setRemoving(null)}>Keep {x.workouts === 1 ? 'it' : 'them'}</button>
                      <button class="btn-danger grow" onClick={async () => { await removeImport(x.id); setRemoving(null); setDone(null); }}>Take {x.workouts === 1 ? 'it' : 'them'} out</button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
