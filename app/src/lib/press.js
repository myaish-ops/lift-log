// A soft ripple from where a button is touched. The styles do the rest (and nothing with Reduce Motion).
const RIPPLE = '.btn-primary, .btn-secondary, .feel, .rest-pick, .stepper > button:not(.stepper-name), .look, .choice';

export function startPressEffects(doc = document) {
  doc.addEventListener('pointerdown', (e) => {
    const el = e.target.closest?.(RIPPLE);
    if (!el || el.disabled) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty('--rx', `${Math.round(e.clientX - r.left)}px`);
    el.style.setProperty('--ry', `${Math.round(e.clientY - r.top)}px`);
    el.classList.remove('ripple');
    void el.offsetWidth; // start again when tapped quickly
    el.classList.add('ripple');
    setTimeout(() => el.classList.remove('ripple'), 500);
  }, { passive: true });
  // iPhone only shows a button as pressed when the page listens for touches.
  doc.addEventListener('touchstart', () => {}, { passive: true });
}

/** A number that has just changed gives a tiny nudge up or down. */
export function nudge(el, dir) {
  if (!el?.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  el.animate([{ transform: `translateY(${dir > 0 ? 5 : -5}px)`, opacity: 0.4 }, { transform: 'none', opacity: 1 }], { duration: 130, easing: 'ease-out' });
}
