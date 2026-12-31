// iPhone Safari: when the keyboard opens, iOS pans the page up and can leave it there after the
// keyboard closes. Anything pinned to the screen edge (the Save bar, the tab bar) then floats in
// the middle and the top of the screen slides under the status bar.
// Fix: while a text box is being typed in, the app frame covers exactly the visible part of the screen
// (window.visualViewport). At any other time it fills the screen, whatever height iOS reports: after the
// keyboard closes iOS can go on reporting the small one, which left the tab bar in the middle of the page.

const typing = () => {
  const el = document.activeElement;
  return !!el && (el.matches('input:not([type=checkbox]):not([type=radio]):not([type=file]), textarea, select') || el.isContentEditable);
};
/** Boxes that bring up the keyboard; a list or date picker opens over the page instead. */
const keyboardUp = () => typing() && !document.activeElement.matches('select, input[type=date]');

export function startViewportFit(app = document.getElementById('app')) {
  const vv = window.visualViewport;
  if (!app) return () => {};
  let frame = 0;

  const apply = () => {
    frame = 0;
    if (!typing() && (window.scrollY !== 0 || window.scrollX !== 0)) window.scrollTo(0, 0);
    if (!vv) return;
    const full = !keyboardUp() || vv.scale > 1.01 || (Math.abs(vv.height - window.innerHeight) < 1 && vv.offsetTop === 0);
    // Screens with little room (Focus) show only what you're typing into while the keyboard is up.
    document.documentElement.classList.toggle('kb', !full);
    if (full) {
      // Nothing covering the page: the plain full-screen frame from the stylesheet.
      app.style.removeProperty('top');
      app.style.removeProperty('height');
      app.style.removeProperty('bottom');
    } else {
      app.style.top = `${Math.round(vv.offsetTop)}px`;
      app.style.height = `${Math.round(vv.height)}px`;
      app.style.bottom = 'auto';
    }
  };
  const later = () => { if (!frame) frame = requestAnimationFrame(apply); };
  // After a text box loses focus iOS animates the keyboard away; settle once it has gone.
  const settle = () => { later(); setTimeout(later, 120); setTimeout(later, 400); };

  vv?.addEventListener('resize', later);
  vv?.addEventListener('scroll', later);
  window.addEventListener('scroll', later, { passive: true });
  window.addEventListener('orientationchange', settle);
  document.addEventListener('focusout', settle);
  document.addEventListener('focusin', later);
  // A text box that is removed (another screen, a form that closes) never says it lost focus.
  window.addEventListener('hashchange', settle);
  document.addEventListener('click', settle);
  document.addEventListener('visibilitychange', settle);
  window.addEventListener('pageshow', settle);
  apply();
  return () => {
    vv?.removeEventListener('resize', later);
    vv?.removeEventListener('scroll', later);
    window.removeEventListener('scroll', later);
    window.removeEventListener('orientationchange', settle);
    document.removeEventListener('focusout', settle);
    document.removeEventListener('focusin', later);
    window.removeEventListener('hashchange', settle);
    document.removeEventListener('click', settle);
    document.removeEventListener('visibilitychange', settle);
    window.removeEventListener('pageshow', settle);
  };
}
