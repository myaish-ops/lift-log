// App updates without surprises. A new version downloads in the background and waits;
// it is switched on at a safe moment: when you leave the workout or plan editor, or when
// the app goes to the background on another screen. Never in the middle of a set.
import { registerSW } from 'virtual:pwa-register';
import { parseRoute } from '../router.js';

const BUSY_SCREENS = new Set(['log', 'edit']);
let pending = false;
let registration = null;
let reloading = false;

const safeNow = () => !BUSY_SCREENS.has(parseRoute().name);

function tryApply() {
  const waiting = registration?.waiting;
  if (!pending || !waiting || !safeNow()) return;
  pending = false;
  // Reload once the new version has taken over. Done here rather than by the plugin,
  // because the plugin only reloads for updates it found itself.
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading) return;
    reloading = true;
    window.location.reload();
  }, { once: true });
  waiting.postMessage({ type: 'SKIP_WAITING' });
}

export function startUpdates() {
  if (!('serviceWorker' in navigator)) return;
  registerSW({
    immediate: true,
    onNeedRefresh() {
      pending = true;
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
