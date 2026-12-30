// Progress: this week against last, the week streak, hard sets per muscle against a 10–20 target,
// and every lift you've logged with its own page (strength chart, records, "Same as…").
import { useState } from 'preact/hooks';
import { useLive } from '../lib/useLive.js';
import { db, getMeta } from '../data/db.js';
import { MUSCLES } from '../data/library.js';
import {
  loadTraining, liftsFrom, trendOf, setsLine, weekStreak, musclesFor, liftFor, getLinks, resolveKey, linkExercises, unlinkExercise,
} from '../data/progress.js';
import { muscleSetsByWeek, totalsByPeriod } from '../domain/analytics.js';
import { bestsOf } from '../domain/records.js';
import { countedSets, summarize } from '../domain/sets.js';
import { fmtWU, toShown } from '../domain/units.js';
import { loadUnits, setExerciseUnit } from '../data/units.js';
import { weekStartOf, addDays, localDateOf, monthOf, monthName } from '../domain/dates.js';
import { LineChart } from '../ui/LineChart.jsx';
import { CountUp } from '../ui/CountUp.jsx';
import { BodyMap } from '../ui/BodyMap.jsx';
import { drawLiftCard, shareCard } from '../lib/shareCard.js';
import { Icon } from '../ui/Icon.jsx';
import { ExercisePicker } from '../ui/ExercisePicker.jsx';
import { BodyWeight } from '../ui/BodyWeight.jsx';
import { stalledLift } from '../domain/stalled.js';
import { href, go } from '../router.js';

export const SET_TARGET = { min: 10, max: 20 };
const dayFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
const fmtDay = (d) => dayFmt.format(new Date(`${d}T12:00:00`));
const round1 = (n) => Math.round(n * 10) / 10;
const num = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0 });
/** A weight total in the shown unit: "8,450", "12.4k". */
const big = (n) => (n >= 10000 ? `${round1(n / 1000)}k` : num.format(Math.round(n)));

function Header({ kicker, title, back }) {
  return (
    <header class="row-gap-12">
      {back && <a class="icon-btn" href={back} aria-label="Back"><Icon name="back" size={20} /></a>}
      <div class="stack-1">
        <div class="kicker">{kicker}</div>
        <h1 class="title">{title}</h1>
      </div>
    </header>
  );
}

async function loadAll() {
  const [training, weekStart, custom, units] = await Promise.all([
    loadTraining(), getMeta('weekStart'), db.exercises.toArray(), loadUnits(),
  ]);
  return { training, weekStart: weekStart ?? 1, custom, units };
}

function hm(minutes) {
  if (!minutes) return ['0', 'min'];
  if (minutes < 60) return [String(minutes), 'min'];
  return [`${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}`, ''];
}

function Tile({ label, value, unit, delta, num, fmt }) {
  return (
    <div class="tile">
      <div class="tile-label">{label}</div>
      <div><span class="tile-num">{num !== undefined ? <CountUp value={num} format={fmt} /> : value}</span>{unit ? <span class="tile-unit"> {unit}</span> : null}</div>
      {delta && <div class="small muted">{delta}</div>}
    </div>
  );
}

const deltaText = (now, before, fmt = String) => {
  if (before === undefined) return null;
  const d = now - before;
  return d === 0 ? 'Same as last week' : `${d > 0 ? '+' : '−'}${fmt(Math.abs(d))} vs last week`;
};

export function Progress() {
  const data = useLive(loadAll, []);
  const [which, setWhich] = useState('this');
  if (data === undefined) return <main class="screen" aria-busy="true" />;
  const { training, weekStart, custom, units } = data;
  const today = localDateOf(new Date(), Intl.DateTimeFormat().resolvedOptions().timeZone);

  if (training.length === 0) {
    return (
      <main class="screen">
        <Header kicker="Am I progressing?" title="Progress" />
        <section class="card stack-4">
          <p class="body">Finish a workout and your progress shows up here: this week's totals, sets per muscle and a chart for every lift.</p>
          <a class="btn-secondary" href={href('today')}>Go to today's workout</a>
        </section>
        <BodyWeight today={today} unit={units.app} />
      </main>
    );
  }

  const thisWeek = weekStartOf(today, weekStart);
  const lastWeek = addDays(thisWeek, -7);
  const totals = totalsByPeriod(training, { period: 'week', weekStart });
  const minutesByWeek = new Map();
  for (const s of training) {
    const wk = weekStartOf(s.date, weekStart);
    minutesByWeek.set(wk, (minutesByWeek.get(wk) ?? 0) + s.minutes);
  }
  const t = (wk) => totals.get(wk) ?? { workouts: 0, workingSets: 0, volumeByExercise: new Map() };
  const vol = (wk) => toShown([...t(wk).volumeByExercise.values()].reduce((a, b) => a + b, 0), units.app);
  const now = t(thisWeek);
  const before = t(lastWeek);
  const streak = weekStreak(training, today, weekStart);

  const muscleMap = new Map();
  for (const s of training) for (const ex of s.exercises) if (!muscleMap.has(ex.exerciseId)) muscleMap.set(ex.exerciseId, musclesFor(ex.exerciseId, custom));
  const byWeek = muscleSetsByWeek(training, muscleMap, weekStart);
  const shownWeek = which === 'this' ? thisWeek : lastWeek;
  const tally = byWeek.get(shownWeek) ?? new Map();
  // Muscles worked in the last 4 weeks are listed even at 0, so a gap is visible.
  const recent = new Set();
  for (let i = 0; i < 4; i += 1) for (const m of (byWeek.get(addDays(thisWeek, -7 * i)) ?? new Map()).keys()) recent.add(m);
  const rows = Object.keys(MUSCLES).filter((m) => recent.has(m) || tally.has(m)).map((m) => ({ muscle: m, sets: round1(tally.get(m) ?? 0) }));
  const notTrained = Object.keys(MUSCLES).filter((m) => !rows.some((r) => r.muscle === m));
  const unmatched = new Set();
  // Lifts the app doesn't know. Known cardio (a treadmill walk) works no muscles on purpose.
  const knownCardio = (id) => ['time', 'distance'].includes(liftFor(id, custom)?.kind);
  for (const s of training) for (const ex of s.exercises) if (muscleMap.get(ex.exerciseId)?.length === 0 && !knownCardio(ex.exerciseId) && countedSets(ex).length) unmatched.add(ex.name);

  const recapMonth = training.map((s) => monthOf(s.date)).filter((m) => m < monthOf(today)).at(-1) ?? monthOf(today);
  const lifts = liftsFrom(training, custom);
  const stalled = lifts.map((l) => ({ lift: l, stall: stalledLift(l, today, units.of(l.key)) })).filter((x) => x.stall);
  const [mins, minsUnit] = hm(minutesByWeek.get(thisWeek) ?? 0);

  return (
    <main class="screen">
      <Header kicker="Am I progressing?" title="Progress" />

      <section class="stack-4" aria-labelledby="week-h">
        <div class="row-between">
          <h2 class="h2" id="week-h">This week</h2>
          <span class="muted small">{fmtDay(thisWeek)} – {fmtDay(addDays(thisWeek, 6))}</span>
        </div>
        <div class="tiles tiles-2">
          <Tile label="Workouts" num={now.workouts} delta={deltaText(now.workouts, before.workouts)} />
          <Tile label="Working sets" num={now.workingSets} delta={deltaText(now.workingSets, before.workingSets)} />
          <Tile label="Volume" num={vol(thisWeek)} fmt={big} unit={units.app} delta={deltaText(vol(thisWeek), vol(lastWeek), big)} />
          <Tile label="Time trained" value={mins} unit={minsUnit} delta={deltaText(minutesByWeek.get(thisWeek) ?? 0, minutesByWeek.get(lastWeek) ?? 0, (m) => hm(m).join(' ').trim())} />
        </div>
        <div class="card streak">
          <Icon name="flame" size={22} />
          <div class="stack-1">
            <div class="name">{streak.current === 0 ? 'No streak yet' : `${streak.current} ${streak.current === 1 ? 'week' : 'weeks'} in a row`}</div>
            <div class="muted small">{streak.current === 0 ? 'Train this week to start one.' : 'Weeks with at least one workout.'}{streak.best > streak.current ? ` Best: ${streak.best} weeks.` : ''}</div>
          </div>
        </div>
      </section>

      <a class="card link-card row-between account-link" href={href('recap', recapMonth)}>
        <div class="row-gap-12">
          <Icon name="star" size={20} />
          <div class="stack-1">
            <div class="name">Monthly recap</div>
            <div class="muted small">{monthName(recapMonth)}{recapMonth === monthOf(today) ? ' so far' : ''}, with a picture to share</div>
          </div>
        </div>
        <Icon name="arrowRight" size={18} />
      </a>

      <section class="stack-4" aria-labelledby="muscle-h">
        <div class="row-between head-row">
          <h2 class="h2" id="muscle-h">Sets per muscle</h2>
          <div class="segmented segmented-2" role="tablist" aria-label="Week">
            {[['this', 'This week'], ['last', 'Last week']].map(([k, label]) => (
              <button key={k} role="tab" aria-selected={which === k} class={which === k ? 'on' : ''} onClick={() => setWhich(k)}>{label}</button>
            ))}
          </div>
        </div>
        <p class="muted small">Target: {SET_TARGET.min}–{SET_TARGET.max} working sets a week for each muscle. A set counts fully for the main muscle and half for muscles that help.</p>
        <div class="card">
          <BodyMap mode="sets" values={Object.fromEntries([...tally].map(([m, v]) => [m, round1(v)]))} label={`Working sets per muscle, ${which === 'this' ? 'this' : 'last'} week`} />
        </div>
        <MuscleBars rows={rows} />
        {notTrained.length > 0 && <p class="muted small">Not worked lately: {notTrained.map((m) => MUSCLES[m]).join(', ')}.</p>}
        {unmatched.size > 0 && <p class="muted small">Not counted (muscles unknown): {[...unmatched].join(', ')}. Use "Same as…" on the exercise to link it to a known lift.</p>}
      </section>

      {stalled.length > 0 && (
        <section class="stack-4" aria-labelledby="stall-h">
          <h2 class="h2" id="stall-h">Could use a push</h2>
          <div class="card list">
            {stalled.map(({ lift: l, stall }) => (
              <a key={l.key} class="list-row row-between link-row" href={href('exercise', encodeURIComponent(l.key))}>
                <div class="stack-1">
                  <div class="name">{l.name}</div>
                  <div class="muted small">No new best in {stall.weeks} weeks</div>
                  <div class="small">{stall.tip}</div>
                </div>
                <Icon name="arrowRight" size={18} />
              </a>
            ))}
          </div>
        </section>
      )}

      <section class="stack-4" aria-labelledby="lifts-h">
        <h2 class="h2" id="lifts-h">Your lifts</h2>
        <div class="card list">
          {lifts.map((l) => {
            const tr = trendOf(l, { unit: units.of(l.key) });
            const last = tr.points.at(-1);
            const prev = tr.points.at(-2);
            const diff = last && prev ? round1(last.value - prev.value) : 0;
            const better = tr.lowerIsBetter ? diff < 0 : diff > 0;
            return (
              <a key={l.key} class="list-row row-between link-row" href={href('exercise', encodeURIComponent(l.key))}>
                <div class="stack-1">
                  <div class="name">{l.name}</div>
                  <div class="muted small">{l.workouts} {l.workouts === 1 ? 'workout' : 'workouts'} · last {fmtDay(l.lastDate)}</div>
                </div>
                <div class="row-gap-8 lift-now">
                  {last && (
                    <div class="stack-1 right">
                      <div class="small strong">{round1(last.value)} {tr.unit}</div>
                      <div class="muted tiny">{tr.metric === 'e1rm' ? 'est. max' : tr.title.toLowerCase()}</div>
                    </div>
                  )}
                  {last && prev && (
                    <span class={`trend ${diff === 0 ? 'flat' : better ? 'up' : 'down'}`} title={diff === 0 ? 'Same as last time' : `${better ? 'Up' : 'Down'} ${Math.abs(diff)} ${tr.unit} since last time`}>
                      <Icon name={diff === 0 ? 'flat' : diff > 0 ? 'up' : 'down'} size={16} />
                      <span class="sr-only">{diff === 0 ? 'Same as last time' : `${better ? 'Up' : 'Down'} ${Math.abs(diff)} ${tr.unit} since last time`}</span>
                    </span>
                  )}
                  <Icon name="arrowRight" size={18} />
                </div>
              </a>
            );
          })}
        </div>
      </section>

      <BodyWeight today={today} unit={units.app} />
    </main>
  );
}

function MuscleBars({ rows }) {
  if (rows.length === 0) return <p class="muted body card">No sets counted for known muscles yet.</p>;
  const max = Math.max(SET_TARGET.max + 5, ...rows.map((r) => r.sets));
  const pct = (v) => `${(v / max) * 100}%`;
  const status = (v) => (v < SET_TARGET.min ? 'Below' : v > SET_TARGET.max ? 'Above' : 'In range');
  return (
    <div class="card muscle-bars" role="table" aria-label="Working sets per muscle">
      <div class="sr-only" role="row"><span role="columnheader">Muscle</span><span role="columnheader">Working sets</span></div>
      {rows.map((r) => (
        <div key={r.muscle} class="mb-row" role="row">
          <span class="mb-name" role="rowheader">{MUSCLES[r.muscle]}<span class={`mb-status ${status(r.sets) === 'In range' ? 'ok' : ''}`}>{status(r.sets)}</span></span>
          <span class="mb-track" aria-hidden="true">
            <span class="mb-band" style={{ left: pct(SET_TARGET.min), width: pct(SET_TARGET.max - SET_TARGET.min) }} />
            {r.sets > 0 && <span class="mb-bar" style={{ width: pct(r.sets) }} />}
            <span class="mb-ref" style={{ left: pct(SET_TARGET.min) }} />
            <span class="mb-ref" style={{ left: pct(SET_TARGET.max) }} />
          </span>
          <span class="mb-val" role="cell">{r.sets}<span class="sr-only">, {status(r.sets).toLowerCase()}</span></span>
        </div>
      ))}
      <div class="mb-row mb-scale-row" aria-hidden="true">
        <span />
        <span class="mb-scale">
          <span style={{ left: pct(SET_TARGET.min) }}>{SET_TARGET.min}</span>
          <span style={{ left: pct(SET_TARGET.max) }}>{SET_TARGET.max}</span>
        </span>
        <span />
      </div>
    </div>
  );
}

// ---------- one exercise ----------

/** Up to three records for the share picture, by how the lift is logged. */
function cardRecords(lift, bests, bestVolume, unit) {
  const sets = lift.exposures.flatMap((e) => countedSets(e));
  const out = [];
  const most = (f) => Math.max(0, ...sets.map((x) => x[f] ?? 0));
  if (lift.kind === 'weighted') {
    const top = sets.filter((x) => x.loadKg != null).sort((a, b) => (b.loadKg - a.loadKg) || (b.reps - a.reps))[0];
    if (top) out.push({ label: 'Heaviest set', value: `${fmtWU(top.loadKg, unit)} × ${top.reps}` });
    if (bests.e1rm !== null) out.push({ label: 'Best est. max', value: `${round1(toShown(bests.e1rm, unit))} ${unit}` });
    if (bestVolume > 0) out.push({ label: 'Best workout', value: `${big(toShown(bestVolume, unit))} ${unit}` });
  } else if (lift.kind === 'bodyweight') {
    out.push({ label: 'Most reps in a set', value: String(most('reps')) });
    const bestTotal = Math.max(0, ...lift.exposures.map((e) => countedSets(e).reduce((t, x) => t + (x.reps ?? 0), 0)));
    if (bestTotal) out.push({ label: 'Most reps in a workout', value: String(bestTotal) });
  } else if (lift.kind === 'assisted') {
    if (bests.heaviest !== null) out.push({ label: 'Least assistance', value: fmtWU(bests.heaviest, unit) });
    out.push({ label: 'Most reps in a set', value: String(most('reps')) });
  } else if (lift.kind === 'time' && bests.duration !== null) {
    out.push({ label: 'Longest', value: bests.duration <= 180 ? `${bests.duration} s` : `${round1(bests.duration / 60)} min` });
  } else if (lift.kind === 'distance' && bests.distance !== null) {
    out.push({ label: 'Longest', value: `${bests.distance} m` });
  }
  out.push({ label: 'Workouts', value: String(lift.workouts) });
  return out.slice(0, 3);
}

export function ExerciseProgress({ id }) {
  const data = useLive(async () => ({ ...(await loadAll()), links: await getLinks() }), []);
  const [metric, setMetric] = useState(null);
  const [linking, setLinking] = useState(false);
  const [confirm, setConfirm] = useState(null);
  const [picking, setPicking] = useState(false);
  const [pickNote, setPickNote] = useState('');
  if (data === undefined) return <main class="screen" aria-busy="true" />;
  const { training, custom, links, units } = data;
  const key = resolveKey(id, links);
  const unit = units.of(key);
  const lifts = liftsFrom(training, custom);
  const lift = lifts.find((l) => l.key === key);
  if (!lift) {
    return (
      <main class="screen">
        <Header kicker="Exercise" title="Not found" back={href('progress')} />
        <p class="muted body card">No finished workouts with this exercise yet.</p>
      </main>
    );
  }

  const lib = liftFor(key, custom);
  const muscles = musclesFor(key, custom).filter((m) => m.role === 'primary').map((m) => MUSCLES[m.muscle]);
  const canSwitch = (lift.kind === 'weighted') && lift.exposures.some((e) => summarize(e)?.bestE1rm !== null);
  const tr = trendOf(lift, { metric: canSwitch ? metric ?? 'e1rm' : undefined, unit });
  const bests = bestsOf(lift.exposures);
  const bestVolume = Math.max(0, ...lift.exposures.map((e) => summarize(e)?.volume ?? 0));
  const linked = [...new Set(training.flatMap((s) => s.exercises).filter((e) => e.exerciseId === key && e.rawKey !== key && links[e.rawKey]).map((e) => e.rawKey))]
    .map((k) => ({ key: k, name: training.flatMap((s) => s.exercises).filter((e) => e.rawKey === k).at(-1)?.name ?? k }));
  const others = lifts.filter((l) => l.key !== key);
  const recent = [...lift.exposures].reverse().slice(0, 8);
  const stall = stalledLift(lift, localDateOf(new Date(), Intl.DateTimeFormat().resolvedOptions().timeZone), unit);

  return (
    <main class="screen">
      <Header kicker={muscles.length ? muscles.join(' · ') : 'Exercise'} title={lift.name} back={href('progress')} />
      {lift.names.some((n) => n !== lift.name) && <p class="muted small">Also logged as: {lift.names.filter((n) => n !== lift.name).join(', ')}.</p>}

      {stall && (
        <section class="card stack-2" aria-label="Stalled">
          <div class="name">No new best in {stall.weeks} weeks</div>
          <p class="muted small">{stall.workouts} workouts since your best on {fmtDay(stall.since)}. {stall.tip}</p>
        </section>
      )}

      <section class="card stack-4" aria-labelledby="trend-h">
        <div class="row-between head-row">
          <h2 class="h2" id="trend-h">{tr.title}</h2>
          {canSwitch && (
            <div class="segmented segmented-2" role="tablist" aria-label="Chart shows">
              {[['e1rm', 'Est. max'], ['heaviest', 'Heaviest']].map(([k, label]) => (
                <button key={k} role="tab" aria-selected={tr.metric === k} class={tr.metric === k ? 'on' : ''} onClick={() => setMetric(k)}>{label}</button>
              ))}
            </div>
          )}
        </div>
        {tr.points.length === 0
          ? <p class="muted body">Only light days so far. Charts use your normal workouts.</p>
          : <LineChart points={tr.points} unit={tr.unit} title={tr.title} lowerIsBetter={tr.lowerIsBetter} />}
        {tr.metric === 'e1rm' && <p class="muted tiny">Estimated max is worked out from your best set of up to 12 reps. It's an estimate, not a weight you lifted.</p>}
        {tr.lowerIsBetter && <p class="muted tiny">Less assistance is better.</p>}
        {tr.points.length > 0 && (
          <button class="btn-secondary" onClick={async () => {
            const roles = Object.fromEntries(musclesFor(key, custom).map((m) => [m.muscle, m.role]));
            const card = await drawLiftCard({
              name: lift.name, title: tr.title, unit: tr.unit, points: tr.points, lowerIsBetter: tr.lowerIsBetter,
              muscles: roles, muscleNames: muscles, records: cardRecords(lift, bests, bestVolume, unit),
              handle: (await getMeta('shareName')) ?? '',
            });
            await shareCard(card, `Lift Log ${lift.name} progress.png`.replace(/[^\p{L}\p{N} ._-]+/gu, ' ').replace(/\s+/g, ' '));
          }}><Icon name="upload" size={16} />Share progress</button>
        )}
      </section>

      <section class="stack-4" aria-labelledby="rec-h">
        <h2 class="h2" id="rec-h">Records</h2>
        <div class="tiles tiles-2">
          {lift.kind === 'time' && bests.duration !== null && <Tile label="Longest set" value={round1(bests.duration / 60)} unit="min" />}
          {lift.kind === 'distance' && bests.distance !== null && <Tile label="Longest set" value={bests.distance} unit="m" />}
          {['weighted', 'assisted'].includes(lift.kind) && bests.heaviest !== null && <Tile label={lift.kind === 'assisted' ? 'Least assistance' : 'Heaviest set'} value={toShown(bests.heaviest, unit)} unit={unit} />}
          {lift.kind === 'bodyweight' && <Tile label="Most reps in a set" value={Math.max(0, ...lift.exposures.flatMap((e) => countedSets(e).map((x) => x.reps)))} />}
          {bests.e1rm !== null && lift.kind === 'weighted' && <Tile label="Best estimated max" value={round1(toShown(bests.e1rm, unit))} unit={unit} delta="Estimate" />}
          {lift.kind === 'weighted' && bestVolume > 0 && <Tile label="Most volume in a workout" value={big(toShown(bestVolume, unit))} unit={unit} />}
          <Tile label="Workouts" value={lift.workouts} delta={`Since ${fmtDay(lift.exposures[0].date)}`} />
        </div>
      </section>

      {musclesFor(key, custom).length > 0 && (
        <section class="card body-compact" aria-label="Muscles worked">
          <BodyMap mode="roles" values={Object.fromEntries(musclesFor(key, custom).map((m) => [m.muscle, m.role]))} label={`Muscles ${lift.name} works`} />
        </section>
      )}

      <section class="stack-4" aria-labelledby="recent-h">
        <div class="row-between">
          <h2 class="h2" id="recent-h">Recent workouts</h2>
          {lift.workouts > 8 && <a class="text-link small" href={href('history', encodeURIComponent(key))}>See all {lift.workouts}</a>}
        </div>
        <div class="card list">
          {recent.map((e) => (
            <a key={e.sessionId} class="list-row row-between link-row" href={href('session', e.sessionId)}>
              <div class="stack-1">
                <div class="name">{fmtDay(e.date)}{e.lightDay ? ' · light day' : ''}</div>
                <div class="muted small">{setsLine(e, unit) || 'No finished sets'}</div>
              </div>
              <Icon name="arrowRight" size={18} />
            </a>
          ))}
        </div>
      </section>

      {['weighted', 'assisted', 'bodyweight'].includes(lift.kind) && (
        <section class="card row-between" aria-labelledby="unit-h">
          <div class="stack-1">
            <h2 class="h2" id="unit-h">Weights in</h2>
            <p class="muted small">Just for this exercise.</p>
          </div>
          <div class="segmented segmented-2 unit-pick" role="radiogroup" aria-labelledby="unit-h">
            {['kg', 'lb'].map((u) => <button key={u} role="radio" aria-checked={unit === u} class={unit === u ? 'on' : ''} onClick={() => setExerciseUnit(key, u)}>{u}</button>)}
          </div>
        </section>
      )}

      <section class="card stack-4" aria-labelledby="same-h">
        <h2 class="h2" id="same-h">Same as another exercise?</h2>
        <p class="muted small">If you've logged this lift under another name (or it's {lib ? 'the same as one of your other lifts' : 'one the app didn\'t recognise'}), combine them so they share one history. You can undo this.</p>
        {linked.length > 0 && (
          <ul class="issues">
            {linked.map((l) => (
              <li key={l.key} class="row-between">
                <span>Includes "{l.name}"</span>
                <button class="btn-small" onClick={() => unlinkExercise(l.key)}>Separate</button>
              </li>
            ))}
          </ul>
        )}
        {confirm ? (
          <div class="confirm stack-4">
            <div class="body">Combine "{lift.name}" with "{confirm.name}"? Their workouts will show as one history under "{confirm.name}".</div>
            <div class="row-gap-8">
              <button class="btn-secondary grow" onClick={() => setConfirm(null)}>Cancel</button>
              <button class="btn-primary grow" onClick={async () => { await linkExercises(key, confirm.key); setConfirm(null); setLinking(false); go('exercise', encodeURIComponent(resolveKey(confirm.key, links))); }}>Combine</button>
            </div>
          </div>
        ) : linking ? (
          <div class="stack-3">
            {others.length > 0 && (
              <>
                <h3 class="sheet-section">Your lifts</h3>
                <div class="list" role="list" aria-label="Your other lifts">
                  {others.map((o) => (
                    <button key={o.key} role="listitem" class="choice" onClick={() => setConfirm(o)}>
                      <span class="choice-name">{o.name}</span>
                      <span class="muted small">{o.workouts} {o.workouts === 1 ? 'workout' : 'workouts'} · last {fmtDay(o.lastDate)}</span>
                    </button>
                  ))}
                </div>
              </>
            )}
            <button class="btn-secondary" onClick={() => { setPickNote(''); setPicking(true); }}><Icon name="search" size={16} />Search all exercises</button>
            {pickNote && <p class="muted small" role="status">{pickNote}</p>}
            <button class="btn-small" onClick={() => setLinking(false)}>Cancel</button>
          </div>
        ) : (
          <button class="btn-secondary" onClick={() => setLinking(true)}><Icon name="link" size={16} />Same as…</button>
        )}
      </section>
      {picking && (
        <ExercisePicker
          title="Same as which lift?"
          note={`Pick the lift "${lift.name}" really is. Its sets will count for that lift's muscles.`}
          onClose={() => setPicking(false)}
          onPick={(ex) => {
            setPicking(false);
            const target = `k:${ex.key}`;
            if (resolveKey(target, links) === key) { setPickNote(`"${lift.name}" is already ${ex.name}.`); return; }
            setConfirm({ key: target, name: ex.name });
          }}
        />
      )}
    </main>
  );
}
