// Keeps the phone's screen on while a workout is open, so the rest timer and your sets stay in view.
// The browser drops the lock when the app goes to the background; it is asked for again on return.
import { useEffect } from 'preact/hooks';

export function useWakeLock(active) {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return undefined;
    let lock = null;
    let stopped = false;
    const ask = async () => {
      if (stopped || document.visibilityState !== 'visible' || (lock && !lock.released)) return;
      try { lock = await navigator.wakeLock.request('screen'); } catch { /* refused (battery saver, no permission) */ }
    };
    const onVisible = () => { if (document.visibilityState === 'visible') ask(); };
    ask();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stopped = true;
      document.removeEventListener('visibilitychange', onVisible);
      lock?.release().catch(() => {});
    };
  }, [active]);
}
