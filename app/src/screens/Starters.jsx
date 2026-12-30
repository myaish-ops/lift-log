// Ready-made plans: pick one, look it over, start.
import { useRef, useState } from 'preact/hooks';
import { STARTERS, starterDraft } from '../data/starters.js';
import { savePlan } from '../data/plans.js';
import { useLive } from '../lib/useLive.js';
import { getMeta } from '../data/db.js';
import { count } from '../lib/count.js';
import { PlanDays } from './SharedPlan.jsx';
import { Icon } from '../ui/Icon.jsx';
import { go, href } from '../router.js';

function Head({ title, kicker, back }) {
  return (
    <header class="row-gap-12">
      <a class="icon-btn" href={back} aria-label="Back"><Icon name="back" size={20} /></a>
      <div class="stack-1">
        <div class="kicker">{kicker}</div>
        <h1 class="title">{title}</h1>
      </div>
    </header>
  );
}

export function Starters({ id }) {
  const activeId = useLive(async () => (await getMeta('activePlanId')) ?? null, []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const saving = useRef(false);
  const s = STARTERS.find((x) => x.id === id);
  if (!s) {
    return (
      <main class="screen">
        <Head title="Starter plans" kicker="Ready to go" back={href('plans')} />
        <p class="muted body">Pick the one that fits your week. It becomes your own copy, so change anything you like.</p>
        <section class="stack-3" aria-label="Starter plans">
          {STARTERS.map((x) => (
            <a key={x.id} class="card link-card" href={href('starters', x.id)}>
              <div class="row-between">
                <div class="stack-1">
                  <div class="card-title">{x.name}</div>
                  <div class="small starter-who">{x.who}</div>
                  <div class="muted small">{x.about}</div>
                </div>
                <Icon name="arrowRight" size={18} />
              </div>
            </a>
          ))}
        </section>
      </main>
    );
  }
  const draft = starterDraft(s.id);
  const use = async () => {
    if (saving.current) return;
    saving.current = true; setBusy(true); setError('');
    try {
      const { planId } = await savePlan(draft, { source: 'starter' });
      count('starter_use');
      go('plan', planId);
    } catch (e) {
      console.error('[liftlog] starter plan', e);
      setError("The plan couldn't be saved. Try again.");
      saving.current = false; setBusy(false);
    }
  };
  return (
    <main class="screen">
      <Head title={s.name} kicker={s.who} back={href('starters')} />
      <section class="card card-accent stack-3">
        <p class="small">{s.about} You get your own copy: change it as you like.{activeId ? ' Your current plan stays saved, and this one becomes the active plan.' : ''}</p>
        <button class="btn-primary" disabled={busy} onClick={use}>{busy ? 'Saving…' : 'Use this plan'}</button>
        {error && <span class="field-msg" role="alert">{error}</span>}
      </section>
      <p class="muted small">For your first workout, pick weights you could lift for 2 more reps. From then on, the app shows what to beat. If something hurts, stop and swap it; with an injury or a health condition, check with a doctor first.</p>
      <PlanDays draft={draft} />
    </main>
  );
}
