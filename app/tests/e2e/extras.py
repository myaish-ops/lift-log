"""Looks and colours, and the Focus extras: hold + or −, undo, up next, moving on by itself, a new best, press effects.
python3 tests/e2e/extras.py   (build on :4184)"""
import re
from playwright.sync_api import sync_playwright, expect
import os as _os, sys as _sys; _sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__))); from fixtures import start  # noqa: E402
U = 'http://localhost:4184'
def check(ok, msg):
    if not ok: raise AssertionError(msg)
    print('ok', msg)
PLAN = 'Day 1\nLeg press 2x8\nSuperset:\nLateral raise 2x10\nHammer curl 2x10\n\nPlank 2x60 s\nDay 2\nLeg press 2x8'
SETS = """() => new Promise((res) => { const q = indexedDB.open('liftlog'); q.onsuccess = () => { const g = q.result.transaction('sets').objectStore('sets').getAll(); g.onsuccess = () => { res(g.result.filter((s) => s.completed).map((s) => [s.loadKg, s.reps])); q.result.close(); }; }; })"""
with sync_playwright() as p:
    b = p.chromium.launch(); errors = []
    def page(**k):
        c = b.new_context(viewport={'width': 390, 'height': 700}, has_touch=True, is_mobile=True, service_workers='block', timezone_id='Asia/Colombo', **k); g = c.new_page(); g.set_default_timeout(7000); g.on('pageerror', lambda e: errors.append(str(e))); return g
    pg = page(); css = lambda v: pg.evaluate(f"() => getComputedStyle(document.documentElement).getPropertyValue('{v}').trim()")
    # looks
    pg.goto(U + '/#/settings'); radio = lambda n: pg.get_by_role('radio', name=n, exact=True); expect(radio('Dark')).to_have_attribute('aria-checked', 'true')
    for look, accent, bg in (('Midnight', 'Blue', '#0a0f1e'), ('Black', 'Lime', '#000000'), ('Light', 'Green', '#f4f6f4')):
        radio(look).click(); expect(radio(look)).to_have_attribute('aria-checked', 'true'); expect(radio(accent)).to_have_attribute('aria-checked', 'true'); check(css('--bg').replace('#000', '#000000')[:7] == bg, f'{look}: its background and its own colour')
        check(pg.locator('meta[name=theme-color]').get_attribute('content').lower() == bg, f'{look}: the browser bar matches')
    radio('Pink').click(); expect(radio('Pink')).to_have_attribute('aria-checked', 'true'); check(css('--accent') == '#b0286b' and css('--accent-vivid') == '#ff9fcb', 'any colour goes with any look, deeper on Light; pictures keep the bright one')
    pg.wait_for_timeout(300); pg.reload(); pg.locator('h1').first.wait_for(); check(pg.evaluate('() => [document.documentElement.dataset.look, document.documentElement.dataset.accent]') == ['light', 'pink'], 'remembered after closing')
    # a workout
    pg.goto(U + '/#/import'); pg.locator('textarea').fill(PLAN); pg.get_by_role('button', name='Read it').click(); pg.get_by_label('Plan name').fill('P'); pg.get_by_role('button', name='Save plan').click(); pg.wait_for_url('**/#/plan/**')
    pg.goto(U + '/#/today'); start(pg); pg.wait_for_url('**/#/log/**'); cta = pg.locator('.focus-cta .btn-big'); slot = pg.locator('.focus-slot'); kg = pg.get_by_label(re.compile('weight in')); reps = pg.get_by_label(re.compile('Set . reps'))
    done = lambda: (pg.wait_for_timeout(650), cta.click())
    region = lambda n: expect(pg.get_by_role('region', name=n, exact=True)).to_be_visible()
    region('Leg press'); expect(slot).to_have_text('Up next: Lateral raise'); check(True, 'the last two sets show what is next')
    more = pg.get_by_role('button', name='More weight'); more.click(); expect(kg).to_have_value('2.5'); check(True, 'a tap is one step')
    r = more.bounding_box(); pg.mouse.move(r['x'] + 20, r['y'] + 20); pg.mouse.down(); pg.wait_for_timeout(1500); pg.mouse.up(); pg.wait_for_timeout(250); v = float(kg.input_value()); check(15 <= v <= 40 and v % 2.5 == 0, f'holding keeps going: {v} kg')
    pg.wait_for_timeout(700); check(float(kg.input_value()) == v, 'and stops when let go, with no extra step'); less = pg.get_by_role('button', name='One rep less'); r = less.bounding_box(); pg.mouse.move(r['x'] + 20, r['y'] + 20); pg.mouse.down(); pg.wait_for_timeout(2500); pg.mouse.up(); expect(reps).to_have_value('1'); check(True, 'reps never go under 1')
    kg.fill('60'); reps.fill('8'); cta.click(); expect(slot).to_contain_text('Set 1 saved'); check(pg.evaluate(SETS) == [[60, 8]], 'saved'); slot.get_by_role('button', name='Undo').click(); expect(pg.get_by_role('button', name='Set 1 done', exact=True)).to_be_visible(); check(pg.evaluate(SETS) == [], 'Undo takes it back'); expect(pg.get_by_role('timer')).to_have_count(0); check(True, 'and stops the rest timer')
    done(); expect(slot).to_contain_text('Set 1 saved'); expect(slot).to_have_text('Up next: Lateral raise', timeout=7000); check(True, 'the message goes away by itself')
    y = cta.bounding_box()['y']; done(); expect(cta).to_contain_text('Next: Lateral raise'); expect(slot).to_contain_text('Moving on in a moment'); check(abs(cta.bounding_box()['y'] - y) < 1, 'the button stays in the same place')
    slot.get_by_role('button', name='Stay here').click(); pg.wait_for_timeout(6600); region('Leg press'); check(True, 'Stay here stays')
    pg.get_by_role('button', name='Set 2 done. Tap to undo').click(); expect(pg.get_by_role('button', name='Set 2 done', exact=True)).to_be_visible(); done(); expect(slot).to_contain_text('Moving on'); pg.wait_for_timeout(6500); region('Lateral raise'); check(True, 'left alone, it moves on by itself')
    # superset: undo goes back to the right exercise
    kg.fill('10'); done(); region('Hammer curl'); expect(slot).to_contain_text('Lateral raise, set 1 saved'); slot.get_by_role('button', name='Undo').click(); region('Lateral raise'); expect(pg.get_by_role('button', name='Set 1 done', exact=True)).to_be_visible(); check(len(pg.evaluate(SETS)) == 2, 'in a superset, Undo goes back to that exercise')
    # switched off
    pg.goto(U + '/#/settings'); pg.get_by_role('switch', name='Go to the next exercise by itself').click(); pg.goto(U + '/#/today'); pg.get_by_role('link', name=re.compile('Resume')).click(); cta.wait_for()
    pg.get_by_role('button', name='Next exercise').click(); region('Lateral raise') if pg.get_by_role('region', name='Lateral raise', exact=True).count() else None
    while pg.get_by_role('region', name='Plank', exact=True).count() == 0: pg.get_by_role('button', name='Next exercise').click(); pg.wait_for_timeout(100)
    done(); done(); expect(pg.get_by_text('All 2 sets done')).to_be_visible(); pg.wait_for_timeout(300); check('Moving on' not in slot.inner_text(), 'the switch in Settings turns it off')
    # press effect
    pg.get_by_role('button', name=re.compile('^Options for')).click(); pg.get_by_role('button', name='Finish workout').click(); pg.wait_for_url('**/#/summary/**')
    pg.goto(U + '/#/today'); st = pg.get_by_role('button', name='Start workout'); st.wait_for(); st.dispatch_event('pointerdown', {'clientX': 100, 'clientY': 400, 'bubbles': True}); check('ripple' in st.get_attribute('class'), 'buttons ripple from where they are touched'); pg.wait_for_timeout(700); check('ripple' not in st.get_attribute('class'), 'then settle')
    # colours tried in the sample stay in the sample
    g = page(); mine = lambda: g.evaluate('() => [document.documentElement.dataset.look, document.documentElement.dataset.accent]'); g.goto(U + '/#/settings'); g.get_by_role('radio', name='Midnight').click(); g.wait_for_timeout(300); g.goto('about:blank'); g.goto(U + '/?demo'); g.locator('.hero-name').wait_for(); g.goto(U + '/#/settings'); g.get_by_role('radio', name='Light', exact=True).click(); g.wait_for_timeout(300); g.locator('.demo-bar button').click(); expect(g.get_by_text('Sample workouts, not yours')).to_have_count(0); g.wait_for_timeout(500); check(mine() == ['midnight', 'blue'], f'leaving the sample brings your own colours back {mine()}')
    # a new best, with sparkle; still and quiet with Reduce Motion
    for motion in ('no-preference', 'reduce'):
        g = page(reduced_motion=motion); g.goto(U + '/?demo'); g.locator('.hero-name').wait_for(); ask = g.locator('.hero-ask .btn-secondary'); ask.first.click() if ask.count() else None; start(g); w = g.get_by_label(re.compile('weight in')); w.wait_for(); w.fill('200'); g.locator('.focus-cta .btn-big').click(); expect(g.locator('.did-line.best')).to_contain_text('New best: 200 kg')
        moving = g.evaluate("() => document.getAnimations().length"); check((moving > 5) if motion == 'no-preference' else (moving == 0), f'{motion}: {moving} things moving')
    check(not errors, f'no page errors {errors}'); b.close()
print('E2E EXTRAS PASSED')
