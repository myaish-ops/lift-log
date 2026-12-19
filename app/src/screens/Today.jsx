import { useState } from 'preact/hooks';
import { useLive } from '../lib/useLive.js';
import { loadActivePlan, createPlanFromRows, EXAMPLE_PLANS } from '../data/plans.js';
import { startSession, completedSessions, inProgressSession, exposuresFor } from '../data/sessions.js';
import { nextDayPosition, formatTarget } from '../domain/workout.js';
import { whatToBeat } from '../domain/progression.js';
import { isComparable, countedSets } from '../domain/sets.js';
import { weekStartOf, addDays, localDateOf } from '../domain/dates.js';
import { timeZone, getMeta } from '../data/db.js';
import { Icon } from '../ui/Icon.jsx';
import { go } from '../router.js';

const dateLabel = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
const DAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S']; // Monday first; rotated to the chosen week start

export function Today() {
  const plan = useLive(loadActivePlan);
  const weekStartDay = useLive(async () => (await getMeta('weekStart')) ?? 1);
  const resume = useLive(inProgressSession);
  const done = useLive(completedSessions);
  const [picked, setPicked] = useState(null);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);

  const today = localDateOf(new Date(), timeZone());

  if (plan === undefined || done === undefined || weekStartDay === undefined) return <main class="screen" aria-busy="true" />;

  if (!plan) {
    return (
      <main class="screen">
        <Header />
        <section class="card">
          <div class="kicker">Get started</div>
          <div class="card-title">Choose a plan</div>
          <p class="muted body">Build your own, bring one as text, a spreadsheet or a photo, or start from the plan below.</p>
          <div class="row-gap-8">
            <a class="btn-secondary grow" href="#/edit/new"><Icon name="plus" size={16} strokeWidth={2.2} />Build</a>
            <a class="btn-secondary grow" href="#/import"><Icon name="upload" size={16} />Bring yours</a>
          </div>
          {EXAMPLE_PLANS.map((p) => (
            <button
              key={p.id}
              class="choice"
              disabled={busy}
              onClick={async () => { setBusy(true); try { await createPlanFromRows(p.name, p.rows); } finally { setBusy(false); } }}
            >
              <span class="choice-name">{p.name}</span>
              <span class="muted small">{p.blurb}</span>
            </button>
          ))}
        </section>
      </main>
    );
  }

  const lastForPlan = done.find((s) => s.planId === plan.id);
  const nextPos = nextDayPosition(plan.days.length, lastForPlan?.dayPosition ?? null);
  const day = plan.days[picked ?? nextPos];

  const start = async () => {
    setBusy(true);
    try { go('log', await startSession(plan, day)); } finally { setBusy(false); }
  };

  const weekStart = weekStartOf(today, weekStartDay);
  const weekDates = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const trainedDates = new Set(done.filter((s) => s.localDate >= weekStart).map((s) => s.localDate));
  const weekCount = done.filter((s) => s.localDate >= weekStart).length;

  return (
    <main class="screen">
      <Header />

      {resume && (
        <section class="card card-accent">
          <div class="kicker">In progress</div>
          <div class="card-title">{resume.dayName}</div>
          <a class="btn-primary" href={`#/log/${resume.id}`}>Resume workout <Icon name="arrowRight" size={18} strokeWidth={2.2} /></a>
        </section>
      )}

      <section class="card">
        <div class="row-between">
          <div class="kicker row-gap"><Icon name="rotate" size={13} strokeWidth={2.2} />{picked === null ? 'Next up' : 'Picked'} · Day {day.position + 1} of {plan.days.length}</div>
          <div class="muted small">{plan.name}</div>
        </div>
        <div class="card-title big">{day.name}</div>
        <div class="muted body">{day.exercises.length} exercises · {day.exercises.reduce((n, e) => n + e.sets, 0)} sets</div>
        {!resume && (
          <button class="btn-primary" disabled={busy} onClick={start}>
            Start workout <Icon name="arrowRight" size={18} strokeWidth={2.2} />
          </button>
        )}
        <button class="btn-secondary" aria-expanded={picking} onClick={() => setPicking(!picking)}>
          <Icon name="list" size={16} strokeWidth={2.2} />Pick another day
        </button>
        {picking && (
          <div class="choices" role="list">
            {plan.days.map((d) => (
              <button
                key={d.id}
                role="listitem"
                class={`choice${d.position === day.position ? ' choice-on' : ''}`}
                onClick={() => { setPicked(d.position === nextPos ? null : d.position); setPicking(false); }}
              >
                <span class="choice-name">{d.name}</span>
                <span class="muted small">{d.exercises.length} exercises{d.position === nextPos ? ' · next in rotation' : ''}</span>
              </button>
            ))}
          </div>
        )}
      </section>

      <ToBeat day={day} />

      <section class="card">
        <div class="row-between">
          <h2 class="h2">This week</h2>
          <div class="muted small">{weekCount} of {plan.days.length} sessions</div>
        </div>
        <div class="week">
          {weekDates.map((d, i) => (
            <div key={d} class="week-day">
              <div class={`week-dot${trainedDates.has(d) ? ' on' : ''}${d === today ? ' today' : ''}`} />
              <div class={`small ${d === today ? '' : 'muted'}`}>{DAY_LETTERS[((weekStartDay + 6) % 7 + i) % 7]}</div>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}

function Header() {
  return (
    <header class="stack-4">
      <div class="kicker">{dateLabel.format(new Date())}</div>
      <h1 class="title">Today</h1>
    </header>
  );
}

function ToBeat({ day }) {
  const hints = useLive(async () => {
    const out = [];
    for (const ex of day.exercises) {
      const history = (await exposuresFor(ex.exerciseKey)).filter(isComparable);
      const last = history.at(-1);
      if (!last) continue;
      const hint = whatToBeat(last, ex.target, { kind: ex.kind });
      const lastText = countedSets(last).map((s) => (ex.kind === 'time' ? `${Math.round(s.durationS / 60)} min` : ex.kind === 'distance' ? `${s.distanceM} m` : `${s.loadKg ?? 0} × ${s.reps}`)).join(', ');
      out.push({ ex, hint, lastText });
      if (out.length === 3) break;
    }
    return out;
  }, [day.id]);

  if (!hints) return null;
  return (
    <section class="stack-3">
      <div class="row-between">
        <h2 class="h2">What to beat today</h2>
        <div class="muted small">From last time</div>
      </div>
      {hints.length === 0 ? (
        <p class="muted body card">Nothing logged for this day yet. After your first session, Lift Log shows what to beat here.</p>
      ) : (
        <div class="card list">
          {hints.map(({ ex, hint, lastText }) => (
            <div key={ex.id} class="list-row stack-2">
              <div class="row-between"><div class="name">{ex.name}</div><div class="muted small">{formatTarget(ex.sets, ex.target)}</div></div>
              <div class="muted small">Last: {lastText}</div>
              {hint && <div class="chip chip-good"><Icon name="target" size={14} />{hint.text}</div>}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
