// Opened from a shared link: a look at the plan, and one button to use it.
import { useEffect, useRef, useState } from 'preact/hooks';
import { decodePlan, encodePlan, planUrl, shareMessage } from '../lib/planLink.js';
import { liftFor } from '../data/progress.js';
import { savePlan, listPlans, loadPlan, planToDraft } from '../data/plans.js';
import { useLive } from '../lib/useLive.js';
import { getMeta } from '../data/db.js';
import { formatTarget } from '../domain/workout.js';
import { formatSteps } from '../domain/pyramid.js';
import { breakable } from '../lib/breakable.js';
import { count, countOnce } from '../lib/count.js';
import { hashText } from '../data/syncCore.js';
import { Icon } from '../ui/Icon.jsx';
import { go, href } from '../router.js';

/** The plan already saved from this link, if it is still exactly the same. */
async function sameAs(draft) {
  const want = await encodePlan(draft);
  for (const p of await listPlans()) {
    if (p.name !== draft.name) continue;
    const plan = await loadPlan(p.id);
    if (plan && (await encodePlan(planToDraft(plan))) === want) return p.id;
  }
  return null;
}

const isIphoneBrowser = () => /iPhone|iPad|iPod/.test(navigator.userAgent) && !navigator.standalone;

export function SharedPlan({ payload }) {
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const activeId = useLive(async () => (await getMeta('activePlanId')) ?? null, []);
  const saving = useRef(false);
  useEffect(() => {
    let alive = true;
    (async () => {
      const r = await decodePlan(payload, (k) => !!liftFor(`k:${k}`));
      const have = r.ok ? await sameAs(r.draft).catch(() => null) : null;
      if (alive) setResult({ ...r, have });
      if (r.ok) countOnce('link_open', hashText(payload));
    })();
    return () => { alive = false; };
  }, [payload]);

  if (!result || activeId === undefined) return <main class="screen" aria-busy="true" />;
  const head = (title) => (
    <header class="stack-1">
      <div class="kicker">Shared with you</div>
      <h1 class="title">{title}</h1>
    </header>
  );
  if (!result.ok) {
    return (
      <main class="screen">
        {head("Can't open this plan")}
        <p class="body card" role="alert">{result.error}</p>
        <a class="btn-secondary" href={href('plans')}>Go to Plans</a>
      </main>
    );
  }
  const { draft } = result;
  const total = draft.days.reduce((n, d) => n + d.exercises.length, 0);
  const use = async () => {
    if (saving.current) return; // a double tap
    saving.current = true;
    setBusy(true); setError('');
    try {
      const { planId } = await savePlan(draft, { source: 'shared' });
      count('link_use');
      go('plan', planId);
    } catch (e) {
      console.error('[liftlog] shared plan', e);
      setError("The plan couldn't be saved. Try again.");
      saving.current = false;
      setBusy(false);
    }
  };
  return (
    <main class="screen">
      {head(breakable(draft.name))}
      {result.have ? (
        <section class="card card-accent stack-3">
          <p class="small">You already have this plan.</p>
          <a class="btn-primary" href={href('plan', result.have)}>Open it</a>
        </section>
      ) : (
        <section class="card card-accent stack-3">
          <p class="small">{draft.days.length} {draft.days.length === 1 ? 'day' : 'days'}, {total} {total === 1 ? 'exercise' : 'exercises'}. You get your own copy: change it as you like.{activeId ? ' Your current plan stays saved, and this one becomes the active plan.' : ''}</p>
          <button class="btn-primary" disabled={busy} onClick={use}>{busy ? 'Saving…' : 'Use this plan'}</button>
          {error && <span class="field-msg" role="alert">{error}</span>}
        </section>
      )}
      {isIphoneBrowser() && (
        <section class="card stack-3">
          <p class="muted small">Already have Lift Log on your Home Screen? On iPhone that app keeps its own data, so add the plan there: copy this link, open Lift Log, then go to Plans, Bring yours, and paste it.</p>
          <button class="btn-secondary" onClick={async () => { try { await navigator.clipboard.writeText(planUrl(payload)); setCopied(true); } catch { setError('Copying was blocked. Copy the address from the browser bar.'); } }}>{copied ? 'Copied' : 'Copy the link'}</button>
        </section>
      )}
      <PlanDays draft={draft} />
    </main>
  );
}

/** Every day of a plan, to read before using it. */
export function PlanDays({ draft }) {
  return (
    <>
      {draft.days.map((d, i) => (
        <section key={i} class="card list" aria-label={d.name}>
          <div class="list-row"><div class="kicker">Day {i + 1}</div><div class="name">{d.name}</div></div>
          {d.exercises.map((e, j) => (
            <div key={j} class="list-row stack-1">
              <div class="row-between">
                <span>{e.group ? <span class="tag tag-left">{e.group}</span> : null}{e.name}</span>
                <span class="muted small nowrap">{e.steps?.length ? formatSteps(e.steps) : formatTarget(e.sets, e.target)}</span>
              </div>
              {e.notes && <div class="muted small">{e.notes}</div>}
            </div>
          ))}
        </section>
      ))}
    </>
  );
}

/** On a plan's page: the share sheet on phones, and "Copy link" everywhere. */
export function SharePlanButton({ makeDraft, name }) {
  const [note, setNote] = useState('');
  const [link, setLink] = useState('');
  const draft = JSON.stringify(makeDraft());
  const ready = useRef('');
  // Made before the tap: iPhones only allow copying straight after one.
  useEffect(() => {
    let live = true;
    ready.current = '';
    encodePlan(JSON.parse(draft)).then((p) => { if (live) ready.current = planUrl(p); });
    return () => { live = false; };
  }, [draft]);
  const makeUrl = async () => ready.current || planUrl(await encodePlan(JSON.parse(draft)));
  const canShare = !!navigator.share && window.matchMedia?.('(pointer: coarse)').matches;

  const copy = async () => {
    const url = ready.current || await makeUrl();
    try { await navigator.clipboard.writeText(url); setLink(''); setNote('Link copied. Paste it in a message.'); } catch { setLink(url); setNote('Copy this link:'); }
  };
  const share = async () => {
    setNote('');
    const url = ready.current || await makeUrl();
    // The link goes inside the message. Given separately, "Copy" in the iPhone's share sheet kept the
    // words and dropped the link.
    try { await navigator.share({ text: shareMessage(name, url) }); } catch (e) { if (e?.name !== 'AbortError') await copy(); }
  };
  return (
    <div class="stack-3">
      <div class="row-pair">
        {canShare && <button class="btn-secondary grow" onClick={share}><Icon name="upload" size={16} />Share this plan</button>}
        <button class="btn-secondary grow" onClick={copy}><Icon name="link" size={16} />{canShare ? 'Copy link' : 'Copy plan link'}</button>
      </div>
      <p class="muted small" role="status">{note || 'Sends a link with the plan and its notes. The workouts you\'ve logged are never included.'}</p>
      {link && <input class="text-input" readOnly value={link} aria-label="Plan link" onFocus={(e) => e.currentTarget.select()} />}
    </div>
  );
}
