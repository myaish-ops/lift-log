// History, Plans and Progress. Progress fills in at Stage 5.
import { useLive } from '../lib/useLive.js';
import { completedSessions } from '../data/sessions.js';
import { loadActivePlan } from '../data/plans.js';
import { formatTarget } from '../domain/workout.js';
import { db } from '../data/db.js';
import { Icon } from '../ui/Icon.jsx';
import { href } from '../router.js';

const shortDate = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });

function Header({ kicker, title }) {
  return (
    <header class="stack-4">
      <div class="kicker">{kicker}</div>
      <h1 class="title">{title}</h1>
    </header>
  );
}

function Coming({ stage, children }) {
  return (
    <section class="card coming">
      <div class="kicker">Coming in stage {stage}</div>
      <p class="muted body">{children}</p>
    </section>
  );
}

export function History() {
  const list = useLive(async () => {
    const sessions = await completedSessions();
    const out = [];
    for (const s of sessions) {
      const n = await db.sets.where('sessionId').equals(s.id).filter((x) => x.completed && x.kind === 'working').count();
      out.push({ ...s, sets: n });
    }
    return out;
  }, []);
  if (list === undefined) return <main class="screen" aria-busy="true" />;
  return (
    <main class="screen">
      <Header kicker="Every session, kept" title="History" />
      {list.length === 0 ? (
        <p class="muted body card">No finished workouts yet. They'll appear here, newest first.</p>
      ) : (
        <section class="card list">
          {list.map((s) => (
            <a key={s.id} class="list-row row-between link-row" href={href('session', s.id)}>
              <div class="stack-1">
                <div class="name">{s.dayName}</div>
                <div class="muted small">{shortDate.format(new Date(`${s.localDate}T12:00:00`))} · {s.sets} sets{s.lightDay ? ' · light day' : ''}</div>
              </div>
              <Icon name="arrowRight" size={18} />
            </a>
          ))}
        </section>
      )}
      <Coming stage="5">Filters by exercise, plan and day.</Coming>
    </main>
  );
}

export function Plans() {
  const plan = useLive(loadActivePlan);
  if (plan === undefined) return <main class="screen" aria-busy="true" />;
  return (
    <main class="screen">
      <Header kicker="Your programme" title="Plans" />
      {!plan ? (
        <p class="muted body card">No plan yet. Choose one on the Today tab.</p>
      ) : (
        <>
          <div class="row-between"><h2 class="h2">{plan.name}</h2><span class="muted small">Active · version {plan.version.versionNo}</span></div>
          {plan.days.map((d) => (
            <section key={d.id} class="card list">
              <div class="list-row"><div class="kicker">Day {d.position + 1}</div><div class="name">{d.name}</div></div>
              {d.exercises.map((e) => (
                <div key={e.id} class="list-row stack-1">
                  <div class="row-between"><span>{e.name}</span><span class="muted small nowrap">{formatTarget(e.sets, e.target)}</span></div>
                  {e.notes && <div class="muted small">{e.notes}</div>}
                </div>
              ))}
            </section>
          ))}
        </>
      )}
      <Coming stage="3">Build a plan, edit this one, or bring yours as text, a photo or a spreadsheet.</Coming>
    </main>
  );
}

export function Progress() {
  return (
    <main class="screen">
      <Header kicker="Am I progressing?" title="Progress" />
      <Coming stage="5">Weekly review, sets per muscle, exercise trends and plateau flags.</Coming>
    </main>
  );
}
