"""Second round of awkward situations: two phones on one account, an old version beside a new one, an upgrade with data,
and odd moments in a workout.   python3 tests/e2e/hunt2.py <live build dir> <new build dir>"""
import os, re, sys, threading, http.server, socketserver, datetime as dt
from playwright.sync_api import sync_playwright, expect
import os as _os, sys as _sys; _sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__))); import listview  # noqa: E402,F401
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from stage4 import FakeSupabase, SUPA  # noqa: E402
OLD, NEW = sys.argv[1], sys.argv[2]
bad, errors = [], []
def probe(name, ok, detail=''):
    print(('  ok   ' if ok else '  BUG  ') + name + (f'  [{detail}]' if detail != '' else '')); ok or bad.append(name)
def serve(port, path):
    where = {'path': path}
    class H(http.server.SimpleHTTPRequestHandler):
        def translate_path(self, p):
            rel = p.split('?')[0].split('#')[0].lstrip('/') or 'index.html'; f = os.path.join(where['path'], rel)
            return f if os.path.exists(f) else os.path.join(where['path'], 'index.html')
        def end_headers(self): self.send_header('Cache-Control', 'no-store'); super().end_headers()
        def log_message(self, *a): pass
    socketserver.ThreadingTCPServer.allow_reuse_address = True
    s = socketserver.ThreadingTCPServer(('127.0.0.1', port), H); threading.Thread(target=s.serve_forever, daemon=True).start()
    return f'http://localhost:{port}', where
ROWS = """(t) => new Promise((res) => { const q = indexedDB.open('liftlog'); q.onsuccess = () => { const g = q.result.transaction(t).objectStore(t).getAll(); g.onsuccess = () => { res(g.result); q.result.close(); }; }; })"""
rows = lambda pg, t: pg.evaluate(ROWS, t)
meta = lambda pg: {r['key']: r['value'] for r in rows(pg, 'meta')}
U1, w1 = serve(4201, OLD); U2, _ = serve(4202, NEW); U3, w3 = serve(4203, OLD)
def plan(pg, U, text, name):
    pg.goto(U + '/#/import'); pg.locator('textarea').fill(text); pg.get_by_role('button', name='Read it').click()
    pg.get_by_label('Plan name').fill(name); pg.get_by_role('button', name='Save plan').click(); pg.wait_for_url('**/#/plan/**')
def sign_in(pg, U):
    pg.goto(U + '/#/account'); pg.get_by_label('Email').fill('me@example.com'); pg.get_by_role('button', name='Email me a code').click()
    pg.get_by_label('Code').fill('123456'); pg.get_by_role('button', name=re.compile('^Sign in')).click(); expect(pg.get_by_role('button', name=re.compile('Sync now'))).to_be_visible(timeout=15000); pg.wait_for_timeout(1500)
def sync(pg, U):
    pg.goto(U + '/#/account'); b = pg.get_by_role('button', name=re.compile('Sync now')); expect(b).to_be_enabled(timeout=15000); b.click(); pg.wait_for_timeout(1500)
def log(pg, ex, n, kg, reps, unit='kilograms'):
    c = pg.get_by_role('region', name=ex); c.get_by_label(re.compile(f'^Set {n} weight in {unit}')).fill(str(kg)); c.get_by_label(f'Set {n} reps').fill(str(reps)); c.get_by_role('button', name=f'Mark set {n} done').click(); expect(c.get_by_role('button', name=re.compile(f'^Set {n} done'))).to_be_visible()
with sync_playwright() as p:
    b = p.chromium.launch(); cloud = FakeSupabase()
    def phone(shared=True, init=None):
        c = b.new_context(viewport={'width': 390, 'height': 844}, service_workers='block', timezone_id='Asia/Colombo', reduced_motion='reduce'); c.route(f'{SUPA}/**', (cloud if shared else FakeSupabase()).handle)
        if init: c.add_init_script(init)
        pg = c.new_page(); pg.set_default_timeout(8000); pg.on('pageerror', lambda e: errors.append(str(e))); return c, pg
    # ---- old and new versions on one account
    ca, a = phone(); cb, n = phone()
    plan(n, U2, 'Day 1:\nBarbell bench press 2x8\nLat pulldown 2x10', 'Mine'); sign_in(n, U2); sign_in(a, U1)
    n.goto(U2 + '/#/settings'); n.get_by_role('radio', name='Pounds (lb)').click(); n.get_by_role('button', name='2.5 lb', exact=True).click(); n.wait_for_timeout(200)
    n.goto(U2 + '/#/today'); n.get_by_role('button', name='Start workout').click(); n.wait_for_url('**/#/log/**')
    n.get_by_role('button', name=re.compile('Switch Lat pulldown to kg')).click()
    n.get_by_role('button', name=re.compile("I don't know")).click(); log(n, 'Barbell bench press', 1, 135, 8, 'pounds'); log(n, 'Lat pulldown', 1, 50, 10)
    n.get_by_role('button', name='Finish').click(); n.wait_for_url('**/#/summary/**'); sync(n, U2)
    for _ in range(3): sync(a, U1); sync(n, U2)
    m = meta(n)
    probe('settings survive an un-updated phone on the same account', m.get('unit') == 'lb' and 2.5 not in (m.get('platesLb') or [2.5]) and list((m.get('exerciseUnits') or {}).values()) == ['kg'], {k: m.get(k) for k in ('unit', 'platesLb', 'exerciseUnits')})
    sid = [s['id'] for s in rows(a, 'sessions')]
    a.goto(U1 + f'/#/session/{sid[0]}'); a.wait_for_timeout(400)
    probe('the un-updated phone shows the lb workout in kg', '61.23' in a.locator('main').inner_text(), re.findall(r'[\d.]+ kg × [\d, ]+', a.locator('main').inner_text())[:2])
    # a third, new phone gets everything
    cc, c = phone(); sign_in(c, U2); c.goto(U2 + f'/#/session/{sid[0]}'); c.wait_for_timeout(500)
    t = c.locator('main').inner_text(); probe('a new phone signs in and sees each lift in its unit', '135 lb × 8' in t and '50 kg × 10' in t)
    # both phones log offline, then sync
    for x, U, w in ((n, U2, 140), (c, U2, 145)):
        x.context.set_offline(True)
    for x, w in ((n, 140), (c, 145)):
        x.evaluate("() => { location.hash = '#/today'; }"); x.get_by_role('button', name='Start workout').click(); x.wait_for_url('**/#/log/**'); log(x, 'Barbell bench press', 1, w, 8, 'pounds'); x.get_by_role('button', name='Finish').click(); x.wait_for_url('**/#/summary/**')
    for x in (n, c): x.context.set_offline(False)
    for _ in range(2):
        for x in (n, c): sync(x, U2)
    probe('workouts logged offline on two phones both arrive', len(rows(n, 'sessions')) == 3 and len(rows(c, 'sessions')) == 3, (len(rows(n, 'sessions')), len(rows(c, 'sessions'))))
    ca.close(); cb.close(); cc.close()
    # ---- the live app, upgraded in place with data
    cd, d = phone(False)
    plan(d, U3, 'Day 1:\nBarbell bench press 2x8\nDumbbell curl 2x10', 'Up'); d.goto(U3 + '/#/today'); d.get_by_role('button', name='Start workout').click(); d.wait_for_url('**/#/log/**')
    d.wait_for_timeout(300)  # 2.0.0 loses a weight typed the instant the workout opens (fixed in 2.2.2)
    log(d, 'Barbell bench press', 1, 60, 8); before = rows(d, 'sets')
    w3['path'] = NEW; d.reload(); expect(d.get_by_role('region', name='Barbell bench press')).to_be_visible()
    probe('updating mid-workout keeps every set', sorted(x['id'] for x in rows(d, 'sets')) == sorted(x['id'] for x in before) and [x['loadKg'] for x in rows(d, 'sets') if x['completed']] == [60])
    log(d, 'Barbell bench press', 2, 62.5, 8); d.get_by_role('button', name='Finish').click(); d.wait_for_url('**/#/summary/**'); expect(d.locator('main')).to_contain_text('60 × 8, 62.5 × 8')
    probe('and it finishes normally on the new version', True); cd.close()
    # ---- workout moments
    BUZZ = "window.__buzz = 0; navigator.vibrate = () => { window.__buzz += 1; return true; };"
    ce, e = phone(False, BUZZ); U = U2
    plan(e, U, 'Day 1:\nLeg press 2x10 rest 1 s\nLeg curl 2x10', 'W')
    e.goto(U + '/#/today'); e.get_by_role('button', name='Start workout').evaluate('(el) => { el.click(); el.click(); }'); e.wait_for_url('**/#/log/**'); e.wait_for_timeout(400)
    probe('double-tapping Start makes one workout', len(rows(e, 'sessions')) == 1, len(rows(e, 'sessions')))
    log(e, 'Leg press', 1, 100, 10); e.get_by_role('button', name='Finish').evaluate('(el) => { el.click(); el.click(); }'); e.wait_for_url('**/#/summary/**')
    s1 = rows(e, 'sessions')[0]['id']; e.goto(U + f'/#/log/{s1}'); log(e, 'Leg press', 2, 100, 10); e.wait_for_timeout(200)
    probe('editing an old workout starts no rest timer', not meta(e).get('rest'), meta(e).get('rest'))
    e.goto(U + '/#/today'); e.wait_for_timeout(1300); e.get_by_role('button', name='Start workout').click(); e.wait_for_url('**/#/log/**'); e.wait_for_timeout(600)
    probe('a new workout does not open with an old rest timer buzzing', e.get_by_role('timer').count() == 0 and e.evaluate('() => window.__buzz') == 0, (e.get_by_role('timer').count(), e.evaluate('() => window.__buzz')))
    # rest left running for hours
    e.get_by_role('button', name='Finish').is_visible(); log(e, 'Leg press', 1, 105, 10); e.goto(U + '/#/today'); e.wait_for_timeout(1200)
    e.evaluate("""() => new Promise((res) => { const q = indexedDB.open('liftlog'); q.onsuccess = () => { const t = q.result.transaction('meta', 'readwrite'); t.objectStore('meta').put({ key: 'rest', value: { endAt: Date.now() - 3 * 3600e3, totalS: 120 } }); t.oncomplete = () => { q.result.close(); res(); }; }; })""")
    e.evaluate('() => { window.__buzz = 0; }'); e.reload(); e.get_by_role('link', name=re.compile('Resume')).click(); e.wait_for_timeout(700)
    probe('coming back hours later does not buzz for an old rest', e.evaluate('() => window.__buzz') == 0, e.evaluate('() => window.__buzz'))
    e.get_by_role('button', name='Finish').click(); e.wait_for_url('**/#/summary/**')
    e.goto(U + '/#/today'); t = e.locator('main').inner_text(); probe('"This week" reads sensibly after extra workouts', not re.search(r'\b2 of 1 ', t), re.findall(r'\d+ of \d+ sessions|\d+ sessions', t))
    shown = int(e.goto(U + f"/#/recap/{dt.datetime.now(dt.timezone(dt.timedelta(hours=5, minutes=30))):%Y-%m}") and 0 or (e.locator('.tile', has_text='ecords').or_(e.locator('.tile', has_text='bests')).first.locator('.tile-num').inner_text()))
    probe('one lift improving once is one record in the recap', shown == 1, shown)
    e.goto(U + '/#/import'); e.locator('textarea').fill('Day 1:\nSquat 3x5'); e.get_by_role('button', name='Read it').click(); e.get_by_label('Plan name').fill('Twice'); e.wait_for_timeout(300)
    e.get_by_role('button', name='Save plan').evaluate('(el) => { el.click(); el.click(); }'); e.wait_for_url('**/#/plan/**'); e.wait_for_timeout(400)
    k = len([x for x in rows(e, 'plans') if x['name'] == 'Twice']); probe('double-tapping Save plan makes one plan', k == 1, k)
    # typed plan weights
    e.goto(U + '/#/import'); e.locator('textarea').fill('Day 1:\nBench press 3x8 135 lb\nSquat 3x5 @ 225 lbs\nBarbell row 3x10 60kg'); e.get_by_role('button', name='Read it').click(); e.wait_for_timeout(500)
    v = ' '.join(e.locator('main input, main textarea').evaluate_all('(x) => x.map((i) => i.value)')); probe('weights typed into a plan are kept', all(k in v for k in ('135', '225', '60')), v[:200])
    ce.close(); probe('no page errors', not errors, errors[:3]); b.close()
print(f'HUNT 2: {len(bad)} bugs', bad); sys.exit(1 if bad else 0)
