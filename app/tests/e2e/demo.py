"""Sample mode: its own database, no cloud, gone on exit, and not offered on the live address.
python3 tests/e2e/demo.py [shots dir]   (build on :4184)"""
import os, re, sys
from playwright.sync_api import sync_playwright, expect
U = 'http://localhost:4184'; SHOTS = sys.argv[1] if len(sys.argv) > 1 else None
if SHOTS: os.makedirs(SHOTS, exist_ok=True)
def check(ok, msg):
    if not ok: raise AssertionError(msg)
    print('ok', msg)
COUNT = """(n) => new Promise((res) => { const q = indexedDB.open(n); q.onupgradeneeded = () => q.transaction.abort(); q.onerror = (e) => { e.preventDefault(); res(null); }; q.onsuccess = () => { const g = q.result.transaction('sessions').objectStore('sessions').getAll(); g.onsuccess = () => { res(g.result.length); q.result.close(); }; }; })"""
with sync_playwright() as p:
    b = p.chromium.launch(); c = b.new_context(viewport={'width': 390, 'height': 797}, has_touch=True, is_mobile=True, service_workers='block', timezone_id='Asia/Colombo'); pg = c.new_page(); pg.set_default_timeout(8000)
    errors = []; cloud = []; pg.on('pageerror', lambda e: errors.append(str(e))); pg.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None); pg.on('request', lambda r: cloud.append(r.url) if 'supabase' in r.url else None)
    def shot(n):
        if SHOTS: pg.wait_for_timeout(900); pg.screenshot(path=f'{SHOTS}/{n}.png')
    # someone's own data first
    pg.goto(U + '/#/import'); pg.locator('textarea').fill('Day 1\nBench press 3x8'); pg.get_by_role('button', name='Read it').click(); pg.get_by_label('Plan name').fill('My own'); pg.get_by_role('button', name='Save plan').click(); pg.wait_for_url('**/#/plan/**')
    pg.goto(U + '/#/settings'); cloud.clear(); pg.get_by_role('button', name='Show sample workouts').click()
    expect(pg.get_by_text('Sample workouts, not yours')).to_be_visible(); expect(pg.locator('.hero-name')).to_be_visible(); shot('today')
    n = pg.evaluate(COUNT, 'liftlog-demo'); check(45 <= n <= 53, f'{n} sample workouts'); check(pg.evaluate(COUNT, 'liftlog') == 0, 'none of them in your own data')
    pg.wait_for_timeout(500); check(pg.locator('.cheer').count() == 1 or pg.locator('.hero-ask').count() == 1, 'Today has something to say')
    for r in ('history', 'progress', 'plans', 'settings', 'account'): pg.goto(U + f'/#/{r}'); expect(pg.get_by_role('heading', level=1)).to_be_visible(); shot(r); t = pg.locator('main').inner_text(); check(not re.search('NaN|undefined|My own', t), f'{r} looks right')
    pg.goto(U + '/#/progress'); expect(pg.get_by_text('Could use a push')).to_be_visible(); check(True, 'a stalled lift shows its notice')
    pg.goto(U + '/#/today'); pg.get_by_role('button', name=re.compile('Start workout|Do it')).click(); pg.wait_for_timeout(200); x = pg.get_by_role('button', name='An extra', exact=True); x.click() if x.count() else None; pg.wait_for_url('**/#/log/**'); pg.locator('button.focus-sub').click(); expect(pg.locator('.past')).to_be_visible(); check(pg.locator('.past-bars > div').count() == 6, 'Focus: five past workouts and today'); pg.locator('button.focus-sub').click(); shot('focus')
    pg.locator('.focus-cta .btn-big').click(); expect(pg.locator('.feel-row').get_by_role('button', name='Easy')).to_be_visible(); expect(pg.locator('.did-line')).to_be_visible(); pg.locator('.feel-row').get_by_role('button', name='Easy').click(); shot('feel'); check(True, 'a sample set can be logged')
    # Safari with its bars showing leaves about 645 px on his iPhone: Focus still fits, and the menu never leaves the screen
    pg.set_viewport_size({'width': 390, 'height': 645}); pg.wait_for_timeout(300); check(pg.evaluate("() => { const m = document.querySelector('main'); return m.scrollHeight - m.clientHeight; }") <= 0, 'Focus fits with the browser bars showing')
    pg.get_by_role('button', name=re.compile('^Options for')).click(); sheet = pg.get_by_role('dialog'); x = sheet.get_by_role('button', name='Close')
    def inside(msg): r = x.bounding_box(); check(0 <= r['y'] and r['y'] + r['height'] <= 645, msg)
    inside('menu: close is on screen'); shot('menu'); sheet.evaluate('e => e.scrollTo(0, 9999)'); inside('and still there after scrolling'); x.click(); pg.set_viewport_size({'width': 390, 'height': 797})
    pg.goto(U + '/#/today'); pg.reload(); expect(pg.get_by_role('link', name=re.compile('Resume'))).to_be_visible(); check(pg.evaluate(COUNT, 'liftlog-demo') == n + 1, 'reopening keeps the sample as it was')
    pg.goto(U + '/#/account'); check(pg.get_by_label('Email').count() == 0, 'no sign-in in the sample'); check(not cloud, f'nothing sent to the cloud {cloud[:2]}')
    pg.locator('.demo-bar button').click(); expect(pg.get_by_text('Sample workouts, not yours')).to_have_count(0); expect(pg.locator('.hero-name')).to_contain_text('Day 1'); check(pg.evaluate(COUNT, 'liftlog-demo') is None and pg.evaluate(COUNT, 'liftlog') == 0, 'Exit deletes the sample and brings your own back')
    pg.goto('about:blank'); pg.goto(U + '/?demo'); expect(pg.get_by_text('Sample workouts, not yours')).to_be_visible(); check('demo' not in pg.url, 'a ?demo link opens it too'); check(not errors, f'no errors {errors}'); c.close()
    # the live address
    c = b.new_context(service_workers='block'); pg = c.new_page(); pg.set_default_timeout(8000)
    def live(route):
        u = route.request.url.replace('https://lift-log-v2.netlify.app', U); r = c.request.get(u); route.fulfill(response=r)
    c.route('https://lift-log-v2.netlify.app/**', live); c.route('https://*.supabase.co/**', lambda r: r.abort())
    pg.goto('https://lift-log-v2.netlify.app/?demo#/settings'); expect(pg.get_by_role('heading', name='Settings')).to_be_visible(); check(pg.get_by_text('Sample workouts').count() == 0, 'the live address has no sample mode, even with the link'); check(pg.evaluate("() => localStorage.getItem('liftlog-demo')") is None and pg.evaluate(COUNT, 'liftlog-demo') is None, 'and no sample data'); b.close()
print('E2E DEMO PASSED')
