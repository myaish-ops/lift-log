import { useEffect, useState } from 'preact/hooks';
import { useLive } from '../lib/useLive.js';
import { loadActivePlan } from '../data/plans.js';
import { startSession, completedSessions, inProgressSession, exposuresFor } from '../data/sessions.js';
import { formatTarget } from '../domain/workout.js';
import { todaysDay, repeatedDay, WEEKDAY } from '../domain/schedule.js';
import { formatSteps } from '../domain/pyramid.js';
import { whatToBeat } from '../domain/progression.js';
import { isComparable, countedSets } from '../domain/sets.js';
import { fmtW } from '../domain/units.js';
import { loadUnits } from '../data/units.js';
import { historyKey } from '../data/library.js';
import { musclesFor } from '../data/progress.js';
import { listCustomExercises } from '../data/plans.js';
import { dayTitle } from '../domain/focus.js';
import { cheersFor, pickCheer } from '../domain/cheers.js';
import { DayBody } from '../ui/BodyMap.jsx';
import { weekStartOf, addDays, dayOfWeek, localDateOf, monthOf, prevMonth, monthName } from '../domain/dates.js';
import { timeZone, getMeta, setMeta } from '../data/db.js';
import { breakable } from '../lib/breakable.js';
import { ACCOUNTS_ENABLED } from '../config.js';
import { useUser } from './Account.jsx';
import { Icon } from '../ui/Icon.jsx';
import { AgainAsk } from '../ui/AgainAsk.jsx';
import { go, href } from '../router.js';

const dateLabel = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
const DAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S']; // Monday first; rotated to the chosen week start

export function Today() {
  const plan = useLive(loadActivePlan);
  const weekStartDay = useLive(async () => (await getMeta('weekStart')) ?? 1);
  const resume = useLive(inProgressSession);
  const done = useLive(completedSessions);
  const draft = useLive(unsavedPlan);
  const answers = useLive(async () => (await getMeta('missedDays')) ?? null);
  const [picked, setPicked] = useState(null);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [again, setAgain] = useState(false);

  const today = localDateOf(new Date(), timeZone());

  if (plan === undefined || done === undefined || weekStartDay === undefined || answers === undefined) return <main class="screen" aria-busy="true" />;

  // Anything that isn't in the plan: an empty workout to fill in.
  const startOwn = async () => {
    setBusy(true);
    try { go('log', await startSession(null, null)); } finally { setBusy(false); }
  };
  const resumeCard = resume && (
    <section class="hero hero-resume" aria-label="In progress">
      <div class="kicker">In progress</div>
      <DayName name={resume.dayName} />
      <a class="btn-primary btn-big" href={`#/log/${resume.id}`}>Resume workout <Icon name="arrowRight" size={18} strokeWidth={2.2} /></a>
    </section>
  );

  if (!plan) {
    return (
      <main class="screen">
        <Header />
        <UnsavedPlan draft={draft} />
        {resumeCard}
        {!resume && <Guide step={1} />}
        <section class="card">
          <div class="kicker">Get started</div>
          <div class="card-title">Choose a plan</div>
          <p class="muted body">New to this? Start with a ready-made plan. Or build your own, or bring one you have as text, a spreadsheet or a photo.</p>
          <a class="btn-primary" href={href('starters')}>See starter plans <Icon name="arrowRight" size={18} strokeWidth={2.2} /></a>
          <div class="row-gap-8">
            <a class="btn-secondary grow" href="#/edit/new"><Icon name="plus" size={16} strokeWidth={2.2} />Build</a>
            <a class="btn-secondary grow" href="#/import"><Icon name="upload" size={16} />Bring yours</a>
          </div>
        </section>
        {!resume && <button class="btn-secondary" disabled={busy} onClick={startOwn}>Log a workout without a plan</button>}
      </main>
    );
  }

  const plansDay = todaysDay({
    planId: plan.id, days: plan.days, planFrom: localDateOf(plan.createdAt, timeZone()), sessions: done, today, weekStart: weekStartDay, answers,
  });
  // A workout already under way, or a day they picked themselves, comes before asking about a missed one.
  const ask = resume || picked !== null ? null : plansDay.ask;
  const missed = ask ? plansDay.missed[0] : null;
  const nextPos = plansDay.position;
  const day = plan.days[picked ?? missed?.position ?? nextPos];
  const answer = (what) => setMeta('missedDays', { ...(answers?.planId === plan.id ? answers : {}), planId: plan.id, [what]: today });

  const repeat = repeatedDay({ planId: plan.id, days: plan.days, sessions: done, date: today, weekStart: weekStartDay, position: day.position });
  const start = async (extra) => {
    if (repeat !== null && extra === undefined) { setAgain(true); return; }
    setBusy(true);
    try { go('log', await startSession(plan, day, { extra: extra === true })); } finally { setBusy(false); }
  };
  const tag = (d) => {
    if (!plansDay.byWeekday) return d.position === nextPos ? ' · next in rotation' : '';
    if (plansDay.isToday && d.position === nextPos) return ' · today';
    if (plansDay.missed.some((m) => m.position === d.position)) return ' · missed';
    if (plansDay.donePositions.includes(d.position)) return ' · done this week';
    return d.position === nextPos ? ' · next' : '';
  };

  const weekStart = weekStartOf(today, weekStartDay);
  const weekDates = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const trainedDates = new Set(done.filter((s) => s.localDate >= weekStart).map((s) => s.localDate));
  const weekCount = done.filter((s) => s.localDate >= weekStart).length;
  const daySets = day.exercises.reduce((n, e) => n + e.sets, 0);

  return (
    <main class="screen today">
      <Header quiet />
      <div class="week-strip">
        <div class="week">
          {weekDates.map((d, i) => (
            <div key={d} class={`week-day${trainedDates.has(d) ? ' on' : ''}${d === today ? ' today' : ''}`}>
              {DAY_LETTERS[((weekStartDay + 6) % 7 + i) % 7]}{trainedDates.has(d) && <span class="sr-only"> trained</span>}
            </div>
          ))}
        </div>
        <div class="muted small">{weekCount > plan.days.length ? `${weekCount} workouts` : `${weekCount} of ${plan.days.length} workouts`}</div>
      </div>
      <UnsavedPlan draft={draft} />
      {!resume && !ask && <Reminder done={done} today={today} />}
      {done.length === 0 && <Guide step={resume ? 3 : 2} />}

      {resumeCard}

      {!resume && <section class={`hero${ask ? ' hero-ask' : ''}`} aria-label={ask ? 'Missed workout' : 'Workout'}>
        <div class="hero-kick">
          <div class="kicker">{ask === 'missed' ? 'Missed' : ask === 'open' ? 'Open' : picked !== null ? 'Picked' : plansDay.isToday ? 'Today' : 'Next up'} · Day {day.position + 1} of {plan.days.length}</div>
          <button class="pick-day" aria-expanded={picking} onClick={() => setPicking(!picking)}>Pick another day</button>
        </div>
        {picking && (
          <div class="choices" role="list">
            {plan.days.map((d) => (
              <button
                key={d.id}
                role="listitem"
                class={`choice${d.position === day.position ? ' choice-on' : ''}`}
                onClick={() => { setAgain(false); setPicked(d.position === nextPos && !plansDay.ask ? null : d.position); setPicking(false); }}
              >
                <span class="choice-name">{d.name}</span>
                <span class="muted small">{d.exercises.length} {d.exercises.length === 1 ? 'exercise' : 'exercises'}{tag(d)}</span>
              </button>
            ))}
            <button role="listitem" class="choice" disabled={busy} onClick={startOwn}>
              <span class="choice-name">Something else</span>
              <span class="muted small">Not in your plan: other exercises, a run, a match</span>
            </button>
          </div>
        )}
        {!picking && <>
        <div class="hero-top">
          <div class="hero-text">
            <DayName name={day.name} />
            <div class="hero-count">{day.exercises.length} {day.exercises.length === 1 ? 'exercise' : 'exercises'} · {daySets} {daySets === 1 ? 'set' : 'sets'}</div>
          </div>
          <TodaysMuscles day={day} />
        </div>
        {!ask && <Cheer day={day} done={done} today={today} weekStart={weekStartDay} />}
        {ask === 'missed' && <p class="body">You missed {WEEKDAY[missed.weekday]}'s workout. Do it now, or go on to {WEEKDAY[dayOfWeek(today)]}'s? You can still catch up on a free day.</p>}
        {ask === 'open' && <p class="body">Nothing planned today, and {WEEKDAY[missed.weekday]}'s workout is still open this week. Do it today?</p>}
        {!ask && picked === null && plansDay.freeDay && <p class="muted body">Nothing planned today. This is your next one, or <button class="link-btn" disabled={busy} onClick={startOwn}>do something else</button>.</p>}
        {ask && (
          <div class="row-pair">
            <button class="btn-primary grow" disabled={busy} onClick={() => start()}>{ask === 'missed' ? 'Do it now' : 'Do it today'}</button>
            <button class="btn-secondary grow" onClick={() => answer(ask === 'missed' ? 'later' : 'dropped')}>{ask === 'missed' ? `Go to ${WEEKDAY[dayOfWeek(today)]}` : 'Skip for this week'}</button>
          </div>
        )}
        {!ask && <ToBeat day={day} />}
        {!ask && again && repeat !== null && <AgainAsk weekday={WEEKDAY[repeat]} busy={busy} onPick={start} />}
        {!ask && !(again && repeat !== null) && (
          <button class="btn-primary btn-big" disabled={busy} onClick={() => start()}>
            Start workout <Icon name="arrowRight" size={18} strokeWidth={2.2} />
          </button>
        )}
        </>}
      </section>}
    </main>
  );
}

const DAY_MS = 86_400_000;
/** One slim line at a time: last month's recap (first week of a month), or a nudge to back up. Each stays gone once closed. */
function Reminder({ done, today }) {
  const user = useUser();
  const seen = useLive(async () => (await getMeta('recapSeen')) ?? '');
  const quiet = useLive(async () => Math.max((await getMeta('backupLater')) ?? 0, (await getMeta('lastBackup')) ?? 0), []);
  if (seen === undefined || quiet === undefined) return null;
  const month = prevMonth(monthOf(today));
  if (seen !== month && Number(today.slice(8)) <= 7 && done.some((s) => monthOf(s.localDate) === month)) {
    return (
      <section class="nudge" aria-label="Monthly recap">
        <a href={href('recap', month)} onClick={() => setMeta('recapSeen', month)}>Your {monthName(month)} recap is ready<Icon name="next" size={16} /></a>
        <button class="icon-btn" aria-label="Close recap card" onClick={() => setMeta('recapSeen', month)}><Icon name="close" size={16} /></button>
      </section>
    );
  }
  // No account: after a few workouts, say they're only on this phone. Quiet for a month once closed.
  if (!ACCOUNTS_ENABLED || user !== null || done.length < 3 || Date.now() - quiet < 30 * DAY_MS) return null;
  return (
    <section class="nudge" aria-label="Backup reminder">
      <a href={href('account')}>Your {done.length} workouts are only on this phone. Keep them safe<Icon name="next" size={16} /></a>
      <button class="icon-btn" aria-label="Remind me next month" onClick={() => setMeta('backupLater', Date.now())}><Icon name="close" size={16} /></button>
    </section>
  );
}

/** A new plan left in the editor without saving (read from a photo, say, then closed). */
async function unsavedPlan() {
  const d = (await getMeta('draft:new'))?.draft;
  const exercises = (d?.days ?? []).reduce((n, day) => n + (day.exercises?.length ?? 0), 0);
  return exercises ? { name: d.name?.trim() ?? '', days: d.days.length, exercises } : null;
}

function UnsavedPlan({ draft }) {
  if (!draft) return null;
  return (
    <section class="card card-accent stack-3" aria-label="Unsaved plan">
      <div class="stack-1">
        <div class="name">{draft.name ? `"${draft.name}" isn't saved yet` : "Your plan isn't saved yet"}</div>
        <div class="muted small">{draft.days} {draft.days === 1 ? 'day' : 'days'}, {draft.exercises} {draft.exercises === 1 ? 'exercise' : 'exercises'}. Check it and tap Save plan.</div>
      </div>
      <a class="btn-primary" href={href('edit', 'new')}>Finish saving it <Icon name="arrowRight" size={18} strokeWidth={2.2} /></a>
    </section>
  );
}

const GUIDE = ['Add your plan and save it', 'Tap Start workout', 'Enter weight and reps, tick each set, then tap Finish'];

/** Three steps for a new person; gone after the first finished workout. */
function Guide({ step }) {
  return (
    <section class="card stack-3" aria-label="Getting started">
      <h2 class="h2">New here? Three steps</h2>
      <ol class="guide">
        {GUIDE.map((text, i) => {
          const state = i + 1 < step ? 'done' : i + 1 === step ? 'now' : 'next';
          return (
            <li key={text} class={state} aria-current={state === 'now' ? 'step' : undefined}>
              <span class="guide-dot" aria-hidden="true">{state === 'done' ? <Icon name="check" size={14} strokeWidth={3} /> : i + 1}</span>
              <span>{text}{state === 'done' && <span class="sr-only"> (done)</span>}</span>
            </li>
          );
        })}
      </ol>
      <a class="text-link small" href={href('help')}>How do I log dumbbells, supersets…? See Help</a>
    </section>
  );
}

function Header({ quiet = false }) {
  return (
    <header class="row-between today-head">
      <div class="stack-4">
        <div class="today-date">{dateLabel.format(new Date())}</div>
        <h1 class={quiet ? 'sr-only' : 'title'}>Today</h1>
      </div>
      <a class="icon-btn" href={href('settings')} aria-label="Settings"><Icon name="sliders" size={20} /></a>
    </header>
  );
}

/** "Monday – Upper (upper chest + lats)" as one big word and a quiet line. The full name is still read out. */
function DayName({ name }) {
  const { title, sub } = dayTitle(name);
  const size = title.length <= 9 ? 'xl' : title.length <= 18 ? 'l' : 'm';
  if (title === name && !sub) return <h2 class={`card-title big hero-name ${size}`}>{breakable(name)}</h2>;
  return (
    <div class="stack-1">
      <h2 class={`card-title big hero-name ${size}`}><span class="sr-only">{name}</span><span aria-hidden="true">{breakable(title)}</span></h2>
      {sub && <div class="hero-sub" aria-hidden="true">{breakable(sub)}</div>}
    </div>
  );
}

function TodaysMuscles({ day }) {
  const custom = useLive(listCustomExercises, []);
  if (!custom) return <div class="day-body" />;
  const roles = {};
  for (const ex of day.exercises) for (const { muscle, role } of musclesFor(historyKey(ex), custom)) if (roles[muscle] !== 'primary') roles[muscle] = role;
  return <DayBody roles={roles} />;
}

/** One true line from their own workouts. Never the same one twice in a month. */
function Cheer({ day, done, today, weekStart }) {
  const line = useLive(async () => {
    const units = await loadUnits();
    const lifts = [];
    for (const ex of day.exercises) lifts.push({ name: ex.name, key: historyKey(ex), kind: ex.kind, unit: units.of(historyKey(ex)), history: await exposuresFor(ex) });
    return pickCheer(cheersFor({ today, dates: done.map((s) => s.localDate), lifts, weekStart }), await getMeta('cheers'), today, day.id);
  }, [day.id, done.length, today]);
  // Remembered after it's on screen, outside the live query.
  useEffect(() => { if (line?.memory) setMeta('cheers', line.memory); }, [line?.line?.id]);
  return line?.line ? <p class="cheer">{line.line.text}</p> : null;
}

function ToBeat({ day }) {
  const hints = useLive(async () => {
    const out = [];
    const units = await loadUnits();
    for (const ex of day.exercises) {
      const unit = units.of(historyKey(ex));
      const history = (await exposuresFor(ex)).filter(isComparable);
      const last = history.at(-1);
      if (!last) continue;
      const hint = whatToBeat(last, ex.target, { kind: ex.kind, unit, steps: ex.steps, sets: ex.sets });
      const lastText = countedSets(last).map((s) => (ex.kind === 'time' ? `${Math.round(s.durationS / 60)} min` : ex.kind === 'distance' ? `${s.distanceM} m` : `${fmtW(s.loadKg, unit)} × ${s.reps}`)).join(', ');
      out.push({ ex, hint, lastText });
      if (out.length === 3) break;
    }
    return out;
  }, [day.id]);

  if (!hints?.length) return null;
  const top = hints.find((h) => h.hint) ?? hints[0];
  return (
    <details class="tobeat" key={day.id}>
      <summary>
        <span class="tobeat-text">
          <h2>What to beat today</h2>
          <span class="tobeat-first">{top.ex.name}: {top.hint ? top.hint.text : `last ${top.lastText}`}</span>
        </span>
        <Icon name="next" size={18} />
      </summary>
      <div class="list">
        {hints.map(({ ex, hint, lastText }) => (
          <div key={ex.id} class="list-row stack-2">
            <div class="row-between"><div class="name">{ex.name}</div><div class="muted small">{ex.steps?.length ? `Pyramid ${formatSteps(ex.steps)}` : formatTarget(ex.sets, ex.target)}</div></div>
            <div class="muted small">Last: {lastText}</div>
            {hint && <div class="chip chip-good"><Icon name="target" size={14} />{hint.text}</div>}
          </div>
        ))}
      </div>
    </details>
  );
}
