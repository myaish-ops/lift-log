// Sample mode, on the test site only: made-up workouts in a database of their own, with accounts, sync
// and visit counts switched off. The person's own data isn't opened, so nothing can mix or reach the live app.
const host = globalThis.location?.hostname ?? '';
export const CAN_DEMO = host === 'v2--lift-log-v2.netlify.app' || host === 'localhost' || host === '127.0.0.1';
const FLAG = 'liftlog-demo';

function read() {
  if (!CAN_DEMO) return false;
  try {
    // A link ending in ?demo turns it on.
    if (/[?&]demo\b/.test(location.search)) {
      localStorage.setItem(FLAG, 'on');
      history.replaceState(null, '', location.pathname + (location.hash || '#/today'));
    }
    return localStorage.getItem(FLAG) === 'on';
  } catch { return false; }
}
export const DEMO = read();
export const DB_NAME = DEMO ? 'liftlog-demo' : 'liftlog';

const reopen = () => { location.hash = '#/today'; location.reload(); };
export function enterDemo() {
  if (!CAN_DEMO) return;
  try { localStorage.setItem(FLAG, 'on'); reopen(); } catch { /* private mode: no sample data */ }
}
/** Deletes the sample database and goes back to the person's own data. */
export async function exitDemo() {
  if (!DEMO) return;
  const { db } = await import('../data/db.js');
  await db.delete();
  try { for (const k of [FLAG, 'liftlog-accent-demo', 'liftlog-look-demo']) localStorage.removeItem(k); } catch { /* already off */ }
  reopen();
}
