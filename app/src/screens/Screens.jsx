// History of finished workouts.
import { useLive } from '../lib/useLive.js';
import { useEffect, useState } from 'preact/hooks';
import { loadTraining, liftsFrom, getLinks, resolveKey, setsLine } from '../data/progress.js';
import { lateSession } from '../data/sessions.js';
import { countedSets } from '../domain/sets.js';
import { loadUnits } from '../data/units.js';
import { Icon } from '../ui/Icon.jsx';
import { href, go } from '../router.js';

const shortDate = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
const monthLabel = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' });

function Header({ kicker, title }) {
  return (
    <header class="stack-4">
      <div class="kicker">{kicker}</div>
      <h1 class="title">{title}</h1>
    </header>
  );
}


export function History({ filter = null }) {
  const late = useLive(lateSession, []);
  const data = useLive(async () => {
    const [training, links, units] = await Promise.all([loadTraining(), getLinks(), loadUnits()]);
    return { training: [...training].reverse(), lifts: liftsFrom(training), links, units };
  }, []);
  const [picking, setPicking] = useState(false);
  if (data === undefined) return <main class="screen" aria-busy="true" />;
  const { training, lifts, links, units } = data;
  const key = filter ? resolveKey(filter, links) : null;
  const lift = key ? lifts.find((l) => l.key === key) : null;
  const shown = key ? training.filter((s) => s.exercises.some((e) => e.exerciseId === key && countedSets(e).length)) : training;
  // Grouped by month, newest first.
  const months = [];
  for (const s of shown) {
    const m = monthLabel.format(new Date(`${s.date}T12:00:00`));
    if (months.at(-1)?.[0] !== m) months.push([m, []]);
    months.at(-1)[1].push(s);
  }
  const working = (s) => s.exercises.reduce((n, e) => n + countedSets(e).length, 0);

  return (
    <main class="screen">
      <Header kicker="Every workout, kept" title="History" />
      {late && !filter && (
        <a class="card card-accent link-card row-between" href={href('log', late.id)}>
          <div class="stack-1"><div class="name">Finish adding {shortDate.format(new Date(`${late.localDate}T12:00:00`))}</div><div class="muted small">A missed workout you started, not saved yet</div></div>
          <Icon name="arrowRight" size={18} />
        </a>
      )}
      {!filter && (
        <div class="row-pair">
          <a class="btn-secondary grow" href={href('missed')}><Icon name="plus" size={16} strokeWidth={2.2} />Missed workout</a>
          <a class="btn-secondary grow" href={href('bring')}><Icon name="upload" size={16} />From another app</a>
        </div>
      )}
      {training.length === 0 ? (
        <p class="muted body card">No finished workouts yet. They'll appear here, newest first.</p>
      ) : (
        <>
          <div class="row-gap-8 filter-row">
            {lift ? (
              <>
                <button class="chip on filter-chip" onClick={() => setPicking(true)} aria-label={`Showing ${lift.name}. Change exercise`}>{lift.name}</button>
                <a class="icon-btn small" href={href('history')} aria-label="Show all workouts"><Icon name="close" size={16} /></a>
              </>
            ) : (
              <button class="btn-secondary filter-btn" onClick={() => setPicking(true)}><Icon name="search" size={16} />Filter by exercise</button>
            )}
          </div>
          {lift && (
            <div class="row-between">
              <span class="muted small">{shown.length} {shown.length === 1 ? 'workout' : 'workouts'} with {lift.name}</span>
              <a class="text-link small" href={href('exercise', encodeURIComponent(lift.key))}>See progress</a>
            </div>
          )}
          {filter && !lift && <p class="muted body card">No finished workouts with that exercise. <a class="text-link" href={href('history')}>Show all</a></p>}
          {months.map(([m, list]) => (
            <section key={m} class="stack-3" aria-label={m}>
              <h2 class="month">{m}</h2>
              <div class="card list">
                {list.map((s) => {
                  const ex = key ? s.exercises.find((e) => e.exerciseId === key && countedSets(e).length) : null;
                  return (
                    <a key={s.id} class="list-row row-between link-row" href={href('session', s.id)}>
                      <div class="stack-1">
                        <div class="name">{s.dayName}</div>
                        <div class="muted small">{shortDate.format(new Date(`${s.date}T12:00:00`))} · {ex ? setsLine(ex, units.of(key)) : `${working(s)} ${working(s) === 1 ? 'set' : 'sets'}`}{s.lightDay ? ' · light day' : ''}</div>
                      </div>
                      <Icon name="arrowRight" size={18} />
                    </a>
                  );
                })}
              </div>
            </section>
          ))}
        </>
      )}
      {picking && <LiftFilter lifts={lifts} onClose={() => setPicking(false)} onPick={(l) => { setPicking(false); go('history', encodeURIComponent(l.key)); }} />}
    </main>
  );
}

function LiftFilter({ lifts, onPick, onClose }) {
  const [q, setQ] = useState('');
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const list = lifts.filter((l) => words.every((w) => l.names.join(' ').toLowerCase().includes(w)));
  return (
    <div class="sheet-backdrop" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div class="sheet picker" role="dialog" aria-modal="true" aria-label="Filter by exercise">
        <div class="row-between">
          <h2 class="h2">Filter by exercise</h2>
          <button class="icon-btn" aria-label="Close" onClick={onClose}><Icon name="close" size={18} /></button>
        </div>
        <label class="search">
          <Icon name="search" size={18} />
          <input type="search" aria-label="Search your exercises" placeholder="Search your exercises" value={q} onInput={(e) => setQ(e.currentTarget.value)} />
        </label>
        <div class="sheet-list" role="list">
          {list.map((l) => (
            <button key={l.key} role="listitem" class="choice" onClick={() => onPick(l)}>
              <span class="choice-name">{l.name}</span>
              <span class="muted small">{l.workouts} {l.workouts === 1 ? 'workout' : 'workouts'} · last {shortDate.format(new Date(`${l.lastDate}T12:00:00`))}</span>
            </button>
          ))}
          {list.length === 0 && <p class="muted body">Nothing matches.</p>}
        </div>
      </div>
    </div>
  );
}
