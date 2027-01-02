"""The same fact must read the same everywhere: numbers across screens, and advice on Today, in the workout and after it.
python3 tests/e2e/agree.py   (build on :4184)"""
import datetime as dt, json, os, re, subprocess, sys, tempfile
from playwright.sync_api import sync_playwright, expect
import os as _os, sys as _sys; _sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__))); import listview  # noqa: E402,F401
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from stage4 import FakeSupabase, SUPA  # noqa: E402
from five import rows, U  # noqa: E402
from fixtures import load_2027  # noqa: E402
bad, errors = [], []
def probe(name, ok, detail=''):
    print(('  ok   ' if ok else '  OFF  ') + name + (f'  [{detail}]' if detail != '' else '')); ok or bad.append(name)
num = lambda t: float(re.search(r'[\d,]+(?:\.\d+)?', t).group(0).replace(',', '')) * (1000 if re.search(r'\dk', t) else 1)
TODAY = dt.datetime.now(dt.timezone(dt.timedelta(hours=5, minutes=30))).date(); MONTH = f'{TODAY:%Y-%m}'
with sync_playwright() as p:
    b = p.chromium.launch(); tmp = tempfile.mkdtemp(); f = os.path.join(tmp, 'b.json'); subprocess.run(['node', 'tests/e2e/make_backup.mjs', f], check=True, capture_output=True)
    c = b.new_context(viewport={'width': 390, 'height': 844}, service_workers='block', timezone_id='Asia/Colombo', reduced_motion='reduce'); c.route(f'{SUPA}/**', FakeSupabase().handle); pg = c.new_page(); pg.set_default_timeout(8000); pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.goto(U + '/#/account'); pg.locator('input[type=file]').set_input_files(f); pg.get_by_role('button', name='Restore', exact=True).click(); expect(pg.get_by_text('Restored')).to_be_visible(); load_2027(pg, U)
    tile = lambda name: pg.locator('.tile', has_text=re.compile('^' + name)).first
    # log all five days of the real plan twice, reading the advice on the way
    clash = []; after = []
    def do_day(round_):
        pg.goto(U + '/#/today'); expect(pg.get_by_role('button', name='Start workout')).to_be_visible(); pg.wait_for_timeout(350)
        if pg.locator('.tobeat:not([open])').count(): (pg.locator('.tobeat summary').click(), pg.locator('.tobeat .list-row').first.wait_for())
        tips = {r.locator('.name').inner_text(): (r.locator('.chip').inner_text().strip() if r.locator('.chip').count() else '', r.locator('.muted.small').first.inner_text()) for r in pg.locator('.tobeat .list-row').all()}
        pg.get_by_role('button', name='Start workout').click(); pg.wait_for_timeout(150); early = pg.get_by_role('button', name=re.compile("^Next .*early$")); early.click() if early.count() else None; pg.wait_for_url('**/#/log/**'); pg.locator('section.exercise').first.wait_for(); pg.wait_for_timeout(250)
        for name, (tip, target) in tips.items():
            card = pg.get_by_role('region', name=name, exact=True).first; chip = card.locator('.chip-good'); w = chip.first.inner_text().strip() if chip.count() else ''; head = card.locator('.muted.small').first.inner_text()
            if w != tip: clash.append(f'{name}: Today "{tip}" / workout "{w}"')
            if target not in head: clash.append(f'{name}: Today "{target}" / workout "{head}"')
        for k, card in enumerate(pg.locator('section.exercise').all()):
            for q in range(card.get_by_role('button', name=re.compile("I don't know")).count()): card.get_by_role('button', name=re.compile("I don't know")).first.click()
            sets = card.locator('.set-grid:not(.head):not(.extra)')
            for s in range(sets.count()):
                boxes = sets.nth(s).locator('input'); aim = sets.nth(s).locator('.set-msg.aim')
                two = boxes.count() == 2; last = boxes.nth(1 if two else 0)  # a run has no weight
                boxes.nth(0).fill(str(20 + 2.5 * (k + round_ - (s == 3)))) if two else None; last.fill(str(12 - s - (k % 3)) if 'reps' in (last.get_attribute('aria-label') or '') else '1'); sets.nth(s).locator('.tick').click()
        pg.get_by_role('button', name='Finish').click(); pg.wait_for_url('**/#/summary/**'); expect(pg.locator('#headline')).to_be_visible(); pg.wait_for_timeout(200)
        nxt = pg.get_by_role('region', name='Next time'); return {r.locator('.name').inner_text(): r.locator('.next-aim').inner_text() for r in nxt.locator('.list-row').all()}
    nexts = [do_day(0) for _ in range(5)]
    for i in range(5):
        pg.goto(U + '/#/today'); pg.locator('.tobeat summary').click(); pg.locator('.tobeat .chip').first.wait_for()
        for r in pg.locator('.tobeat .list-row').all():
            n = r.locator('.name').inner_text(); t = r.locator('.chip').inner_text().strip()
            later = [x[n] for x in nexts if n in x][-1:]
            if later and later[0] != t: after.append(f'{n}: after "{later[0]}" / Today "{t}"')
        nexts.append(do_day(1))
    probe('Today and the workout give the same advice and target, for every exercise shown', not clash, clash[:3])
    probe('"Next time" after a workout is what Today says later', not after, after[:3])
    # numbers
    S = [s for s in rows(pg, 'sessions') if s['status'] == 'completed']; E = {e['id']: e for e in rows(pg, 'sessionExercises')}; X = [x for x in rows(pg, 'sets') if x['completed'] and x['kind'] == 'working']; ids = {s['id']: s for s in S}
    mon = TODAY - dt.timedelta(days=TODAY.weekday()); wk = [s for s in S if s['localDate'] >= str(mon)]
    vol = lambda ss: sum((x['loadKg'] or 0) * x['reps'] for x in X if x['sessionId'] in {s['id'] for s in ss} and E[x['sessionExerciseId']]['kind'] == 'weighted' and x['reps'])
    pg.goto(U + '/#/today'); pg.locator('.week').wait_for(); t = pg.locator('.week').locator('xpath=ancestor::*[contains(., "workouts")][1]').inner_text(); today_n = int(re.search(r'(\d+)(?: of \d+)? workouts', t).group(1))
    pg.goto(U + '/#/progress'); tile('Workouts').wait_for(); pg.wait_for_timeout(1200)
    text = lambda name: tile(name).locator('.tile-num').evaluate("e => (e.querySelector('.sr-only') || e).textContent.trim()")
    pw, ps, pv = num(text('Workouts')), num(text('Working sets')), num(text('Volume'))
    probe('workouts this week: Today, Progress and the data', today_n == pw == len(wk), (today_n, pw, len(wk)))
    probe('sets this week: Progress and the data', ps == sum(1 for x in X if ids.get(x['sessionId']) in wk), ps)
    probe('volume this week: Progress and the data', abs(pv - vol(wk)) <= max(60, vol(wk) * 0.006), (pv, vol(wk)))
    pg.goto(U + f'/#/recap/{MONTH}'); tile('Workouts').wait_for(); ms = [s for s in S if s['localDate'].startswith(MONTH)]
    probe('the recap: workouts and volume match the data', num(tile('Workouts').inner_text().split('\n')[1]) == len(ms) and abs(num(tile('Volume').locator('.tile-num').inner_text()) - vol(ms)) < 1, len(ms))
    pg.goto(U + '/#/history'); pg.locator('main a[href^="#/session/"]').first.wait_for(); probe('History lists every finished workout', pg.locator('main a[href^="#/session/"]').count() == len(S), len(S))
    last = max(S, key=lambda s: s['startedAt']); pg.goto(U + f"/#/summary/{last['id']}"); expect(pg.locator('#headline')).to_be_visible(); w = re.search(r'Workout (\d+)', pg.locator('.week-line').inner_text()); probe('"Workout N this week" agrees with the week count', int(w.group(1)) == len(wk), w.group(1))
    c2 = b.new_context(viewport={'width': 390, 'height': 844}, service_workers='block', timezone_id='Asia/Colombo'); c2.route(f'{SUPA}/**', FakeSupabase().handle); g = c2.new_page()
    g.goto(U + '/#/account'); g.locator('input[type=file]').set_input_files(f); g.get_by_role('button', name='Restore', exact=True).click(); expect(g.get_by_text('Restored')).to_be_visible(); g.goto(U + '/#/history'); g.locator('main a[href^="#/session/"]').first.click(); g.locator('#headline').wait_for(); g.wait_for_timeout(1500)
    said = re.search(r'(\d+) new records', g.locator('main').inner_text()); shown = g.locator('.tile', has_text='Records').locator('.tile-num span').first.inner_text(); probe('the Records tile counts up to the number in the headline', bool(said) and said.group(1) == shown, (said and said.group(1), shown)); c2.close()
    # every lift: list, page, records
    pg.goto(U + '/#/progress'); pg.get_by_role('region', name='Your lifts').locator('a').first.wait_for(); links = pg.get_by_role('region', name='Your lifts').locator('a').evaluate_all("(a) => a.map((x) => [x.querySelector('.name').textContent, x.querySelector('.muted.small').textContent, x.getAttribute('href')])"); off = []
    for name, sub, href in links:
        pg.goto(U + '/' + href); tile('Workouts').wait_for(); n = num(tile('Workouts').locator('.tile-num').inner_text())
        if n != num(sub): off.append((name, sub, n))
        h = tile('Heaviest set')
        if h.count():
            key = {e['id'] for e in E.values() if e['historyKey'] == __import__('urllib.parse').parse.unquote(href.split('/')[-1]) and e['sessionId'] in ids}; mx = max([x['loadKg'] or 0 for x in X if x['sessionExerciseId'] in key] or [0])
            if key and abs(num(h.locator('.tile-num').inner_text()) - mx) > 0.05: off.append((name, h.inner_text(), mx))
        if re.search(r'NaN|undefined|Invalid|Infinity', pg.locator('main').inner_text()): off.append((name, 'odd text'))
    probe(f'all {len(links)} lifts: workout counts and heaviest sets agree on the list, the page and the data', not off, off[:4])
    probe('no page errors', not errors, errors[:3]); b.close()
print(f'AGREE: {len(bad)} contradictions', bad); sys.exit(1 if bad else 0)
