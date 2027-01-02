"""Random tapping, swiping and typing in the sample workouts: no errors, no dead ends, and what is saved always adds up.
python3 tests/e2e/monkey.py [rounds] [first seed]   (build on :4184)"""
import random, re, sys
from playwright.sync_api import sync_playwright
import os as _os, sys as _sys; _sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__))); from fixtures import start  # noqa: E402
U = 'http://localhost:4184'; ROUNDS = int(sys.argv[1]) if len(sys.argv) > 1 else 8; SEED = int(sys.argv[2]) if len(sys.argv) > 2 else 1; STEPS = 170
STATE = """() => new Promise((res) => { const q = indexedDB.open('liftlog-demo'); q.onsuccess = () => { const d = q.result; const t = d.transaction(['sets', 'sessions', 'sessionExercises']); const o = {}; let n = 3; for (const k of ['sets', 'sessions', 'sessionExercises']) { const g = t.objectStore(k).getAll(); g.onsuccess = () => { o[k] = g.result; n -= 1; if (!n) { d.close(); res(o); } }; } }; })"""
LIST = """(root) => { document.querySelectorAll('[data-mk]').forEach((e) => e.removeAttribute('data-mk')); const top = document.querySelector(root); let n = 0; const out = [];
  for (const e of top.querySelectorAll('button, a[href^="#"], summary')) { const r = e.getBoundingClientRect(); if (e.disabled || r.width < 2 || r.bottom < 0 || r.top > innerHeight || getComputedStyle(e).visibility === 'hidden') continue; e.dataset.mk = n; out.push([n, (e.getAttribute('aria-label') || e.innerText).trim().replace(/\\s+/g, ' ')]); n += 1; } return out; }"""
SKIP = re.compile('Exit|Leave the sample|Share|Download|Backup|Sets \\(|Restore|Check for updates|Delete|Discard|Sign|Copy|template', re.I)
bad = []
with sync_playwright() as p:
    b = p.chromium.launch()
    for seed in range(SEED, SEED + ROUNDS):
        rnd = random.Random(seed); size = rnd.choice([(390, 645), (390, 797), (320, 568), (430, 860)])
        c = b.new_context(viewport={'width': size[0], 'height': size[1]}, has_touch=True, is_mobile=True, service_workers='block', timezone_id='Asia/Colombo', reduced_motion=rnd.choice(['reduce', 'no-preference'])); pg = c.new_page(); pg.set_default_timeout(3000); trail = []
        def fail(m): bad.append(f'seed {seed} {size}: {m} | after: {" > ".join(trail[-7:])}')
        pg.on('pageerror', lambda e: fail(f'page error {e}')); pg.on('console', lambda m: fail(f'console {m.text}') if m.type == 'error' else None)
        pg.goto(U + '/?demo'); pg.locator('.hero-name').wait_for(); focus = seed % 3 != 0
        pg.goto(U + '/#/settings'); pg.get_by_role('radio', name=rnd.choice(['Dark', 'Midnight', 'Black', 'Light']), exact=True).click(); pg.get_by_role('radio', name='Focus' if focus else 'List', exact=True).click(); pg.wait_for_timeout(150); pg.goto(U + '/#/today'); pg.wait_for_timeout(400)
        d = pg.get_by_role('button', name=re.compile('^Do it')); (d.first.click() if d.count() else start(pg)); pg.wait_for_url('**/#/log/**')
        for n in range(STEPS):
            if '#/log/' not in pg.url and rnd.random() < 0.35: pg.goto(U + '/#/today'); pg.wait_for_timeout(120); x = pg.get_by_role('link', name=re.compile('Resume')); (x.first.click(), trail.append('resume')) if x.count() else None; pg.wait_for_timeout(120)
            root = '[role=dialog]' if pg.locator('[role=dialog]').count() else '#app'
            r = rnd.random()
            try:
                if r < 0.12 and pg.locator(f'{root} main input[inputmode], {root} input[inputmode]').count():
                    i = pg.locator(f'{root} input[inputmode]:visible:enabled').all()[:12]
                    if i: v = rnd.choice(['', '0', '12', '62.5', '8', '999', 'abc', '-5', '1e9', ' 7 ', '80,5', '3']); trail.append(f'type {v!r}'); rnd.choice(i).fill(v, timeout=800)
                elif r < 0.17 and pg.locator('.focus-page').count() and root == '#app':
                    a = rnd.choice([(300, 100), (100, 300)]); trail.append(f'swipe {a}'); pg.evaluate("([x, y]) => { const el = document.querySelector('.focus-page'); const t = (v) => new Touch({ identifier: 1, target: el, clientX: v, clientY: 300 }); el.dispatchEvent(new TouchEvent('touchstart', { touches: [t(x)], changedTouches: [t(x)], bubbles: true })); el.dispatchEvent(new TouchEvent('touchend', { touches: [], changedTouches: [t(y)], bubbles: true })); }", list(a))
                elif r < 0.19: trail.append('escape'); pg.keyboard.press('Escape')
                elif r < 0.21: trail.append('reload'); pg.reload(); pg.locator('main').first.wait_for()
                elif r < 0.23: trail.append('back'); pg.go_back(); pg.wait_for_timeout(80); (pg.goto(U + '/#/today') if 'localhost' not in pg.url else None)
                else:
                    names = [(k, t) for k, t in pg.evaluate(LIST, root) if not SKIP.search(t)]
                    if not names: continue
                    cta = [x for x in names if ' done' in x[1] or x[1].startswith('Next:')]
                    e, t = rnd.choice(cta) if cta and rnd.random() < 0.35 else rnd.choice(names); trail.append(t[:32] or '?'); pg.locator(f'[data-mk="{e}"]').click(timeout=500)
            except Exception as ex:
                if 'Timeout' not in type(ex).__name__ and 'detached' not in str(ex) and 'not attached' not in str(ex): fail(f'{type(ex).__name__} {str(ex)[:90]}')
            pg.wait_for_timeout(rnd.choice([20, 40, 120, 650]))
            q = pg.evaluate("() => { const m = document.querySelector('main'); const c = document.querySelector('.focus-cta .btn-big')?.getBoundingClientRect(); const x = document.querySelector('.sheet-head [aria-label=Close]')?.getBoundingClientRect(); return { empty: !m || m.innerText.trim().length < 3, odd: (document.getElementById('app').innerText.match(/undefined|NaN|\\[object/) || [])[0], cta: c ? [c.top, c.bottom] : null, x: x ? [x.top, x.bottom] : null, h: innerHeight, sheets: document.querySelectorAll('[role=dialog]').length }; }")
            if q['empty']: pg.wait_for_timeout(700); (fail('blank screen') if pg.evaluate("() => (document.querySelector('main')?.innerText.trim().length ?? 0) < 3") else None)
            if q['odd']: fail(f"odd word {q['odd']}")
            if q['cta'] and not q['sheets'] and not (0 <= q['cta'][0] and q['cta'][1] <= q['h'] + 1): fail(f"main button off screen {q['cta']}")
            if q['x'] and not (0 <= q['x'][0] and q['x'][1] <= q['h'] + 1): pg.wait_for_timeout(200); fail(f"menu close off screen {q['x']}")
            if q['sheets'] > 1: fail(f"{q['sheets']} menus open at once")
        pg.wait_for_timeout(300); s = pg.evaluate(STATE); E = {e['id'] for e in s['sessionExercises']}; S = {x['id'] for x in s['sessions']}
        orphan = [x for x in s['sets'] if x['sessionExerciseId'] not in E]; lost = [e for e in s['sessionExercises'] if e['sessionId'] not in S]; live = [x for x in s['sessions'] if x['status'] == 'in_progress']
        empty = [x for x in s['sets'] if x['completed'] and not (x.get('reps') or x.get('durationS') or x.get('distanceM'))]; wild = [x for x in s['sets'] if (x.get('loadKg') or 0) < 0 or (x.get('loadKg') or 0) > 5000 or (x.get('reps') or 0) < 0]
        for what, l in (('orphan sets', orphan), ('orphan exercises', lost), ('ticked sets with nothing in them', empty), ('impossible numbers', wild)): (fail(f'{len(l)} {what} {l[:1]}') if l else None)
        if len(live) > 1: fail(f'{len(live)} workouts in progress')
        print(f'seed {seed} {size} {"focus" if focus else "list"}: {len(set(trail))} different things tapped', flush=True); c.close()
    b.close()
for x in dict.fromkeys(bad): print('  BUG?', x[:420])
if bad: raise SystemExit(f'MONKEY: {len(set(bad))} findings')
print('E2E MONKEY PASSED')
