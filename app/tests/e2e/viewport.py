"""The app frame follows the visible part of the screen (iPhone keyboard / Safari toolbars).

Chromium has no iPhone keyboard, so this replaces window.visualViewport with a stand-in that reports
what iOS reports, then checks the frame, the Save bar, and the reset after typing ends.
Run against a build served on port 4184.
"""
from playwright.sync_api import sync_playwright, expect

U = 'http://localhost:4184'
FAKE_VV = """
(() => {
  const t = new EventTarget();
  t.width = innerWidth; t.height = innerHeight; t.offsetTop = 0; t.offsetLeft = 0; t.scale = 1;
  Object.defineProperty(window, 'visualViewport', { value: t, configurable: true });
  window.__vv = (h, top) => { t.height = h; t.offsetTop = top; t.dispatchEvent(new Event('resize')); };
})();
"""

def check(cond, msg):
    if not cond: raise AssertionError(msg)
    print('ok', msg)

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, service_workers='block')
    ctx.add_init_script(FAKE_VV)
    pg = ctx.new_page(); pg.set_default_timeout(8000)
    errors = []
    pg.on('pageerror', lambda e: errors.append(str(e)))
    frame = lambda: pg.evaluate("() => { const r = document.getElementById('app').getBoundingClientRect(); return [Math.round(r.top), Math.round(r.height)]; }")

    pg.goto(U + '/#/edit/new')
    expect(pg.get_by_role('button', name='Save plan')).to_be_visible()
    check(frame() == [0, 844], f'full screen with nothing covering it {frame()}')
    bar_before = pg.evaluate("() => Math.round(document.querySelector('.save-bar').getBoundingClientRect().bottom)")

    # Keyboard opens: iOS shrinks the visible area to 500 px and pans it down by 120 px.
    pg.get_by_role('textbox', name='Plan name').focus()
    pg.evaluate('() => window.__vv(500, 120)')
    pg.wait_for_timeout(100)
    check(frame() == [120, 500], f'frame sits exactly over the visible part {frame()}')
    bar = pg.evaluate("() => { const r = document.querySelector('.save-bar').getBoundingClientRect(); return Math.round(r.bottom); }")
    check(120 < bar <= 620, f'Save bar sits just above the keyboard (bottom {bar}, keyboard starts at 620)')

    # Keyboard closes, but iOS leaves the page scrolled: it must come back.
    pg.evaluate("() => { document.documentElement.style.overflow = 'visible'; document.body.style.overflow = 'visible'; document.body.style.height = '2000px'; window.scrollTo(0, 150); }")
    pg.evaluate("() => { document.activeElement.blur(); window.__vv(844, 0); }")
    pg.wait_for_timeout(600)
    check(pg.evaluate('window.scrollY') == 0, 'page put back at the top after typing')
    check(frame() == [0, 844], f'frame back to full screen {frame()}')
    bar = pg.evaluate("() => Math.round(document.querySelector('.save-bar').getBoundingClientRect().bottom)")
    check(abs(bar - bar_before) <= 1, f'Save bar back where it was before typing ({bar_before} → {bar})')

    # While typing, the page is left alone (iOS needs to keep the box in view).
    pg.get_by_role('textbox', name='Plan name').focus()
    pg.evaluate('() => window.scrollTo(0, 80)')
    pg.wait_for_timeout(200)
    check(pg.evaluate('window.scrollY') == 80, 'no fighting iOS while a box is being typed in')
    check(not errors, f'no errors {errors}')
    b.close()
print('E2E VIEWPORT PASSED')
