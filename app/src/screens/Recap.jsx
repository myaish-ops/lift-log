// A month of training on one screen, with a story-sized picture to share.
import { useState } from 'preact/hooks';
import { useLive } from '../lib/useLive.js';
import { db, getMeta } from '../data/db.js';
import { MUSCLES } from '../data/library.js';
import { loadTraining, liftsFrom, musclesFor } from '../data/progress.js';
import { loadUnits } from '../data/units.js';
import { monthRecap, recapRoles } from '../domain/recap.js';
import { monthOf, monthName, localDateOf } from '../domain/dates.js';
import { toShown } from '../domain/units.js';
import { drawRecapCard, shareCard } from '../lib/shareCard.js';
import { BodyMap } from '../ui/BodyMap.jsx';
import { Icon } from '../ui/Icon.jsx';
import { href } from '../router.js';

const num = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0 });
const r1 = (n) => Math.round(n * 10) / 10;
const time = (m) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}`);
const pct = (share) => `+${share < 0.095 ? r1(share * 100) : Math.round(share * 100)}%`;
const versus = (now, before, was, fmt = String) => (before === 0 || was === 0 ? null : now === before ? 'Same as the month before' : `${now > before ? '+' : '−'}${fmt(Math.abs(now - before))} vs the month before`);

export function Recap({ month }) {
  const data = useLive(async () => {
    const [training, custom, units] = await Promise.all([loadTraining(), db.exercises.toArray(), loadUnits()]);
    return { training, custom, units };
  }, []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (data === undefined) return <main class="screen" aria-busy="true" />;
  const { training, custom, units } = data;
  const thisMonth = monthOf(localDateOf(new Date(), Intl.DateTimeFormat().resolvedOptions().timeZone));
  const months = [...new Set(training.map((s) => monthOf(s.date)))];
  const i = months.indexOf(month);

  if (i < 0) {
    return (
      <main class="screen">
        <Head title="Monthly recap" />
        <p class="muted body card">No finished workouts in that month.{months.length > 0 && <> <a class="text-link" href={href('recap', months.at(-1))}>See {monthName(months.at(-1))}</a></>}</p>
      </main>
    );
  }

  const r = monthRecap(training, liftsFrom(training, custom), month, (key) => musclesFor(key, custom));
  const soFar = month === thisMonth;
  const unit = units.app;
  const volume = toShown(r.kg, unit);
  const up = r.improved;
  const upUnit = up ? (up.kind === 'weighted' ? units.of(up.key) : 'reps') : '';
  const val = (n) => (up.kind === 'weighted' ? r1(toShown(n, upUnit)) : n);
  const roles = recapRoles(r.muscles);
  const top = r.muscles.slice(0, 5).map((m) => ({ name: MUSCLES[m.muscle], sets: r1(m.sets) }));

  const share = async () => {
    setBusy(true); setError('');
    try {
      const card = await drawRecapCard({
        month: monthName(month), year: month.slice(0, 4), soFar, workouts: r.workouts, volume, unit, records: r.records, sets: r.sets, time: time(r.minutes),
        improved: up ? { name: up.name, change: pct(up.share), detail: `${val(up.from)} → ${val(up.to)} ${up.kind === 'weighted' ? `${upUnit} estimated max` : 'reps in a set'}` } : null,
        roles, muscles: top, handle: (await getMeta('shareName')) ?? '',
      });
      await shareCard(card, `Lift Log ${monthName(month)} ${month.slice(0, 4)}.png`);
    } catch (e) { setError('The picture could not be made. Try again.'); console.error(e); }
    setBusy(false);
  };

  return (
    <main class="screen">
      <Head title={`${monthName(month)}${soFar ? ' so far' : ''}`} kicker={`Monthly recap · ${month.slice(0, 4)}`} />
      <div class="tiles tiles-2">
        <Tile label="Workouts" value={r.workouts} note={soFar ? null : versus(r.workouts, r.before.workouts, r.before.workouts)} />
        <Tile label="Volume" value={num.format(volume)} unit={unit} note={soFar ? null : versus(Math.round(volume), Math.round(toShown(r.before.kg, unit)), r.before.kg, (n) => num.format(n))} />
        <Tile label="New bests" value={r.records} note="Once per exercise per workout" />
        <Tile label="Time trained" value={time(r.minutes)} note={`${r.sets} working sets`} />
      </div>

      {up && (
        <section class="card stack-2 recap-improved" aria-labelledby="up-h">
          <h2 class="h2" id="up-h">Most improved</h2>
          <div class="row-between">
            <div class="stack-1">
              <div class="name">{up.name}</div>
              <div class="muted small">{val(up.from)} → {val(up.to)} {up.kind === 'weighted' ? `${upUnit} estimated max` : 'reps in a set'}</div>
            </div>
            <span class="tile-num">{pct(up.share)}</span>
          </div>
        </section>
      )}

      {top.length > 0 && (
        <section class="card stack-4" aria-labelledby="mus-h">
          <h2 class="h2" id="mus-h">Most trained</h2>
          <BodyMap mode="roles" values={roles} names={['Most trained', 'Also trained']} label={`Muscles trained in ${monthName(month)}`} />
          <ul class="recap-list">
            {top.map((m) => <li key={m.name} class="row-between"><span>{m.name}</span><span class="muted small">{m.sets} {m.sets === 1 ? 'set' : 'sets'}</span></li>)}
          </ul>
        </section>
      )}

      <button class="btn-primary" disabled={busy} onClick={share}><Icon name="upload" size={18} />{busy ? 'Making the picture…' : 'Share this recap'}</button>
      {error && <p class="field-error" role="alert">{error}</p>}

      {months.length > 1 && (
        <nav class="recap-nav" aria-label="Other months">
          {i > 0 ? <a class="btn-secondary" href={href('recap', months[i - 1])}><Icon name="back" size={16} />{monthName(months[i - 1])}</a> : <span />}
          {i < months.length - 1 && <a class="btn-secondary" href={href('recap', months[i + 1])}>{monthName(months[i + 1])}<Icon name="arrowRight" size={16} /></a>}
        </nav>
      )}
    </main>
  );
}

function Head({ title, kicker = 'Progress' }) {
  return (
    <header class="row-gap-12">
      <a class="icon-btn" href={href('progress')} aria-label="Back to Progress"><Icon name="back" size={20} /></a>
      <div class="stack-1">
        <div class="kicker">{kicker}</div>
        <h1 class="title">{title}</h1>
      </div>
    </header>
  );
}

function Tile({ label, value, unit, note }) {
  return (
    <div class="tile">
      <div class="tile-label">{label}</div>
      <div><span class="tile-num">{value}</span>{unit && <span class="tile-unit"> {unit}</span>}</div>
      {note && <div class="small muted">{note}</div>}
    </div>
  );
}
