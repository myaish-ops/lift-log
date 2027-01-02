"""The app frame follows the visible part of the screen (iPhone keyboard / Safari toolbars).

Chromium has no iPhone keyboard, so this replaces window.visualViewport with a stand-in that reports
what iOS reports, then checks the frame, the Save bar, and the reset after typing ends.
Run against a build served on port 4184.
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from fixtures import plan_2027_csv
from playwright.sync_api import sync_playwright, expect
import os as _os, sys as _sys; _sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__))); from fixtures import start  # noqa: E402
import os as _os, sys as _sys; _sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__))); import listview  # noqa: E402,F401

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
    short = pg.evaluate("() => Math.round(document.querySelector('.save-bar').getBoundingClientRect().bottom)")
    check(short == 844, f'a short new plan: Save bar still sits on the bottom edge ({short})')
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

    # Focus: the box being typed in is never behind the button (his iPhone: 371 px left with the keypad open)
    pg2 = b.new_context(viewport={'width': 390, 'height': 645}, service_workers='block'); pg2.add_init_script(FAKE_VV); f = pg2.new_page(); f.set_default_timeout(8000); f.on('pageerror', lambda e: errors.append(str(e)))
    f.goto(U + '/?demo'); f.locator('.hero-name').wait_for(); ask = f.locator('.hero-ask .btn-secondary'); ask.first.click() if ask.count() else None; start(f); f.locator('.steppers').wait_for()
    for left in (371, 330):
        for label in ('weight in', 'reps'):
            i = f.locator(f'.steppers input[aria-label*="{label}"]'); i.focus(); f.evaluate(f'() => window.__vv({left}, 0)'); f.wait_for_timeout(200)
            r = i.bounding_box(); c = f.locator('.focus-cta').bounding_box(); check(r['y'] >= 0 and r['y'] + r['height'] <= c['y'] + 1 and c['y'] + c['height'] <= left + 1, f'Focus, {left} px left: {label} box and button both in view')
        os.path.isdir('/tmp/look') and f.screenshot(path=f'/tmp/look/kb-{left}.png')
    f.evaluate('() => { document.activeElement.blur(); window.__vv(645, 0); }'); f.wait_for_timeout(600); expect(f.locator('.focus-head')).to_be_visible(); check(True, 'everything is back once the keyboard closes'); pg2.close()

    # While typing, the page is left alone (iOS needs to keep the box in view).
    pg.get_by_role('textbox', name='Plan name').focus()
    pg.evaluate('() => window.scrollTo(0, 80)')
    pg.wait_for_timeout(200)
    check(pg.evaluate('window.scrollY') == 80, 'no fighting iOS while a box is being typed in')

    # Leaving a screen with the keyboard still up: the text box is removed without a focusout, and iOS can
    # go on reporting the small height. The frame must fill the screen anyway, or the tab bar floats.
    pg3 = ctx.new_page(); pg3.set_default_timeout(8000); pg3.on('pageerror', lambda e: errors.append(str(e)))
    frame3 = lambda: pg3.evaluate("() => { const r = document.getElementById('app').getBoundingClientRect(); return [Math.round(r.top), Math.round(r.height)]; }")
    tab = lambda: pg3.evaluate("() => Math.round(document.querySelector('.tabbar').getBoundingClientRect().bottom)")
    pg3.goto(U + '/#/import')
    pg3.locator('textarea').focus(); pg3.evaluate('() => window.__vv(536, 0)'); pg3.wait_for_timeout(100)
    check(frame3()[1] == 536, 'typing: the frame ends where the keyboard starts')
    pg3.evaluate("() => { document.addEventListener('focusout', (e) => e.stopImmediatePropagation(), true); location.hash = '#/plans'; }")
    expect(pg3.get_by_role('heading', name='Plans')).to_be_visible(); pg3.wait_for_timeout(600)
    check(frame3() == [0, 844] and tab() == 844, f'left with the keyboard up and a stuck height: the tab bar is at the bottom ({tab()})')
    # A form that closes itself on Save, with the height stuck again
    pg3.goto(U + '/#/progress'); pg3.get_by_role('button', name='Add your weight').click()
    pg3.get_by_label('Weight (kg)').focus(); pg3.evaluate('() => window.__vv(536, 0)'); pg3.wait_for_timeout(100)
    pg3.get_by_label('Weight (kg)').fill('70'); pg3.get_by_role('button', name='Save weight').evaluate('(el) => el.click()')
    pg3.wait_for_timeout(700)
    check(frame3() == [0, 844] and tab() == 844, f'saving a form with the keyboard up: the tab bar is at the bottom ({tab()})')
    pg3.close()

    # A long plan, scrolled halfway: the bar must touch the bottom edge, with nothing showing below it.
    for w, h in [(390, 844), (320, 568)]:
        pg = ctx.new_page(); pg.set_default_timeout(8000)
        pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.set_viewport_size({'width': w, 'height': h})
        pg.goto(U + '/#/import')
        pg.get_by_role('tab', name='Spreadsheet').click()
        pg.locator('input[type=file]').set_input_files(plan_2027_csv())
        expect(pg.get_by_role('button', name='Save plan')).to_be_visible()
        pg.evaluate("() => { const m = document.querySelector('main'); m.scrollTop = m.scrollHeight / 2; }")
        pg.wait_for_timeout(200)
        bottom = pg.evaluate("() => Math.round(document.querySelector('.save-bar').getBoundingClientRect().bottom)")
        check(abs(bottom - h) <= 1, f'{w}px: Save bar touches the bottom edge ({bottom} of {h})')
        under = pg.evaluate(f"() => [4, {w // 2}, {w - 4}].map(x => !!document.elementFromPoint(x, {h} - 3)?.closest('.save-bar'))")
        check(all(under), f'{w}px: the bottom strip is all Save bar, edge to edge {under}')
        pg.evaluate("() => { const m = document.querySelector('main'); m.scrollTop = m.scrollHeight; }")
        pg.wait_for_timeout(200)
        last = pg.evaluate("() => { const b = document.querySelector('.save-bar').getBoundingClientRect(); const add = [...document.querySelectorAll('main .btn-ghost')].at(-1).getBoundingClientRect(); return [Math.round(add.bottom), Math.round(b.top)]; }")
        check(last[0] <= last[1], f'{w}px: at the very end, "Add a day" sits above the bar {last}')
        pg.get_by_role('button', name='Cancel').click()
    check(not errors, f'no errors {errors}')
    # The installed iPhone app: the page is made as tall as the screen (so iOS gives it the full height).
    # Chromium can't act as a Home Screen app, so the shipped rule's condition is switched on here, with an
    # iPhone's 47 px status bar. The iOS gap itself can only be seen on an iPhone.
    ctx4 = b.new_context(viewport={'width': 390, 'height': 844}, service_workers='block')
    seen = []
    def as_installed(route):
        r = route.fetch(); css = r.text(); seen.append('(display-mode:standalone)' in css)
        route.fulfill(response=r, body=css.replace('(display-mode:standalone)', '(min-width:1px)'))
    ctx4.route('**/assets/*.css', as_installed)
    pg4 = ctx4.new_page(); pg4.set_default_timeout(8000); cdp = ctx4.new_cdp_session(pg4)
    cdp.send('Emulation.setSafeAreaInsetsOverride', {'insets': {'top': 47, 'bottom': 34}})
    pg4.goto(U + '/#/plans'); expect(pg4.get_by_role('heading', name='Plans', exact=True)).to_be_visible()
    look = """() => { const d = document.documentElement, h = getComputedStyle(d), bar = document.querySelector('.tabbar')?.getBoundingClientRect();
      return { min: h.minHeight, bg: h.backgroundColor, tall: d.getBoundingClientRect().height, scroll: document.scrollingElement.scrollHeight - innerHeight,
        pad: getComputedStyle(document.querySelector('#app')).paddingTop, nav: bar && getComputedStyle(document.querySelector('.tabbar')).backgroundColor, end: bar && innerHeight - bar.bottom }; }"""
    st = pg4.evaluate(look)
    check(any(seen) and st['min'] not in ('0px', 'auto') and st['pad'] == '47px', f"installed app: the page asks for the full screen ({st['min']})")
    check(st['tall'] == 844 and st['scroll'] <= 0, f"no scrolling where there is no gap ({st['tall']}, {st['scroll']})")
    check(abs(st['end']) < 1, 'the tab bar ends at the bottom of the screen')
    check(st['bg'] == st['nav'], 'any leftover strip takes the colour of the tab bar')
    # iOS's short start: the layout is 47 px less than the screen. The page must still ask for the whole screen.
    pg4.add_style_tag(content='html{height:797px!important}')
    check(pg4.evaluate(look)['tall'] == 844, 'started 47 px short, the page still asks for the whole screen')
    pg4.goto(U + '/#/edit/new'); expect(pg4.get_by_role('button', name='Save plan')).to_be_visible()
    check(pg4.evaluate(look)['bg'] != st['nav'], 'screens without a tab bar keep the page colour')
    ctx4.close()
    b.close()
print('E2E VIEWPORT PASSED')
