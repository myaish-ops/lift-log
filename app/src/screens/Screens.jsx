// Stage 0: the app shell. Each screen shows its real header and says what arrives when,
// so the preview is honest about what works.
import { Icon } from '../ui/Icon.jsx';
import { href } from '../router.js';

const dateLabel = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

function Header({ kicker, title }) {
  return (
    <header style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-1)' }}>
      <div class="kicker">{kicker}</div>
      <h1 class="title">{title}</h1>
    </header>
  );
}

function Coming({ stage, children }) {
  return (
    <section class="card" style={{ borderStyle: 'dashed', borderColor: 'var(--line-strong)' }}>
      <div class="kicker">Coming in stage {stage}</div>
      <p style={{ margin: 0, fontSize: '15px', lineHeight: 1.5 }} class="muted">{children}</p>
    </section>
  );
}

export function Today() {
  return (
    <main class="screen">
      <Header kicker={dateLabel.format(new Date())} title="Today" />
      <section class="card">
        <div class="kicker" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <Icon name="rotate" size={13} strokeWidth={2.2} />Next up
        </div>
        <div style={{ fontSize: '24px', fontWeight: 800 }}>No plan yet</div>
        <p class="muted" style={{ margin: 0, fontSize: '14px', lineHeight: 1.5 }}>
          Add your plan to see your next workout and what to beat.
        </p>
        <a class="btn-primary" href={href('plans')}>
          Add a plan <Icon name="arrowRight" size={18} strokeWidth={2.2} />
        </a>
      </section>
      <Coming stage="2">Logging workouts on this phone, with or without signal.</Coming>
    </main>
  );
}

export function History() {
  return (
    <main class="screen">
      <Header kicker="Every session, kept" title="History" />
      <Coming stage="2">Past sessions by date, exercise, plan and day, and editing a past session.</Coming>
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

export function Plans() {
  return (
    <main class="screen">
      <Header kicker="Your programme" title="Plans" />
      <Coming stage="3">Build a plan, start from an example, or bring yours as text, a photo or a spreadsheet.</Coming>
    </main>
  );
}
