// App updates without surprises. A new version downloads in the background and waits;
// it is switched on at a safe moment: when you leave the workout or plan editor, or when
// the app goes to the background on another screen. Never in the middle of a set.
// Settings also has "Check for updates", and a small "Update" pill shows once one is ready.
import { registerSW } from 'virtual:pwa-register';
import { parseRoute } from '../router.js';

export const BUSY_SCREENS = new Set(['log', 'edit']);
let pending = false;
let registration = null;
let reloading = false;
const listeners = new Set();

const safeNow = () => !BUSY_SCREENS.has(parseRoute().name);

function setPending(value) {
  pending = value;
  listeners.forEach((fn) => fn(pending));
}

/** True once a new version has downloaded and is waiting. */
export const updateReady = () => pending;

/** Calls fn(ready) whenever that changes. Returns an unsubscribe function. */
export function onUpdateReady(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Switches to the waiting version now (the page reloads). */
export function applyUpdate() {
  const waiting = registration?.waiting;
  if (!waiting) return false;
  setPending(false);
  // Reload once the new version has taken over. Done here rather than by the plugin,
  // because the plugin only reloads for updates it found itself.
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading) return;
    reloading = true;
    window.location.reload();
  }, { once: true });
  waiting.postMessage({ type: 'SKIP_WAITING' });
  return true;
}

function tryApply() {
  if (pending && safeNow()) applyUpdate();
}

// Waits for a downloading version to finish (or give up).
function installed(worker, ms) {
  return new Promise((resolve) => {
    if (worker.state === 'installed' || worker.state === 'activated') return resolve(true);
    const done = (ok) => { clearTimeout(timer); worker.removeEventListener('statechange', onChange); resolve(ok); };
    const onChange = () => {
      if (worker.state === 'installed') done(true);
      else if (worker.state === 'redundant') done(false);
    };
    const timer = setTimeout(() => done(false), ms);
    worker.addEventListener('statechange', onChange);
  });
}

/**
 * "Check for updates". Resolves to:
 * 'updating' (a new version is switching on; the page reloads), 'latest', 'offline',
 * 'unavailable' (no offline support in this browser) or 'error'.
 */
export async function checkForUpdates() {
  if (!registration) return 'unavailable';
  if (navigator.onLine === false) return 'offline';
  try {
    await registration.update();
  } catch {
    return navigator.onLine === false ? 'offline' : 'error';
  }
  const incoming = registration.installing;
  if (incoming && !(await installed(incoming, 30000))) return 'error';
  if (registration.waiting) return applyUpdate() ? 'updating' : 'error';
  // The new version can already be installed while this page is still the old one: open it again.
  if (await pageIsOld()) { window.location.reload(); return 'updating'; }
  return 'latest';
}

const mainScript = (html) => html.match(/assets\/index-[\w-]+\.js/)?.[0] ?? null;

/** Whether the installed version would load a different app than the one on screen. */
async function pageIsOld() {
  try {
    const mine = mainScript(document.querySelector('script[src*="assets/index-"]')?.src ?? '');
    const installed = mainScript(await (await fetch('/index.html')).text());
    return !!mine && !!installed && mine !== installed;
  } catch {
    return false;
  }
}

export function startUpdates() {
  if (!('serviceWorker' in navigator)) return;
  registerSW({
    immediate: true,
    onNeedRefresh() {
      setPending(true);
      if (document.visibilityState === 'hidden') tryApply();
    },
    onRegisteredSW(_url, reg) { registration = reg ?? null; },
  });
  window.addEventListener('hashchange', tryApply);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') tryApply();
    // Home Screen apps rarely check for updates on their own: check when the app comes back.
    else registration?.update().catch(() => {});
  });
}
