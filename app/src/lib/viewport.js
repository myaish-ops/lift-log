// iPhone Safari: when the keyboard opens, iOS pans the page up and can leave it there after the
// keyboard closes. Anything pinned to the screen edge (the Save bar, the tab bar) then floats in
// the middle and the top of the screen slides under the status bar.
// Fix: the app frame always covers exactly the visible part of the screen (window.visualViewport),
// and the page is put back at the top whenever no text box is being typed in.

const typing = () => {
  const el = document.activeElement;
  return !!el && (el.matches('input:not([type=checkbox]):not([type=radio]):not([type=file]), textarea, select') || el.isContentEditable);
};

export function startViewportFit(app = document.getElementById('app')) {
  const vv = window.visualViewport;
  if (!app) return () => {};
  let frame = 0;

  const apply = () => {
    frame = 0;
    if (!typing() && (window.scrollY !== 0 || window.scrollX !== 0)) window.scrollTo(0, 0);
    if (!vv) return;
    const full = Math.abs(vv.height - window.innerHeight) < 1 && vv.offsetTop === 0;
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
  apply();
  return () => {
    vv?.removeEventListener('resize', later);
    vv?.removeEventListener('scroll', later);
    window.removeEventListener('scroll', later);
    window.removeEventListener('orientationchange', settle);
    document.removeEventListener('focusout', settle);
    document.removeEventListener('focusin', later);
  };
}
