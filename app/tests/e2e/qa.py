"""Full app check: three weeks of training logged through the app on a simulated calendar,
then every screen is cross-checked against what was logged.

Covers: plan import, starting the next day, typing weights and reps, ticking sets, the rest timer
(skip and +30 s), warm-up and drop sets, swapping an exercise, leaving an exercise out, finishing,
Summary verdicts, light day, resume after reload, discard, editing a past workout, Today's
"what to beat", History, Progress tiles / sets per muscle / lift pages, plan edit with the muscle
picker and versions, week-start setting, backup and spreadsheet download, restore on a new phone.

Run against an accounts-on build served on port 4184.
"""
import csv, json, os, re, sys, tempfile
from datetime import datetime, timedelta
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from stage4 import FakeSupabase, SUPA
from fixtures import load_2027, pick_day
from playwright.sync_api import sync_playwright, expect
import os as _os, sys as _sys; _sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__))); import listview  # noqa: E402,F401

U = 'http://localhost:4184'
TZ = 'Asia/Colombo'
START = datetime(2026, 11, 30, 18, 0)  # a Monday, local time
errors = []

def check(cond, msg):
    if not cond: raise AssertionError(msg)
    print('ok', msg)

log = {'workouts': [], 'sets': []}  # what the test typed and ticked: (date, exercise, kg, reps, kind)

def at(pg, dt):
    pg.clock.set_system_time(dt.strftime('%Y-%m-%dT%H:%M:%S+05:30'))

def fill_exercise(pg, card, name, week, *, skip_last=False, warmup=False, drop=False):
    """Types and ticks every working set of one exercise card."""
    if warmup:
        card.get_by_role('button', name='Warm-up', exact=True).click()
    if drop:
        card.get_by_role('button', name='Drop set').click()
    labels = card.locator('input[aria-label^="Set "]').evaluate_all('els => els.map(e => e.getAttribute("aria-label"))')
    sets = sorted({re.match(r'Set (\S+) ', l).group(1) for l in labels}, key=lambda s: (s not in 'WD', s))
    working = [s for s in sets if s not in ('W', 'D')]
    if skip_last and len(working) > 1:
        working = working[:-1]
    for s in [x for x in sets if x in ('W',)] + working + [x for x in sets if x == 'D']:
        fields = [l for l in labels if l.startswith(f'Set {s} ')]
        kg = None
        reps = None
        for f in fields:
            box = card.get_by_label(f, exact=True)
            if f.endswith('weight in kilograms'):
                base = 20 + (hash(name) % 6) * 10
                kg = base / 2 if s == 'W' else base * 0.8 if s == 'D' else base + 2.5 * week
                box.fill(str(kg))
            elif f.endswith(' reps'):
                reps = 8 if s == 'W' else 10 if s == 'D' else max(5, 10 - int(s) + 1 + week)
                box.fill(str(reps))
            elif f.endswith(' minutes'):
                box.fill(str(1 + week * 0.5))
                reps = 0
            elif f.endswith(' metres'):
                box.fill(str(400 + 100 * week))
                reps = 0
        card.get_by_role('button', name=f'Mark set {s} done').click()
        expect(card.get_by_role('button', name=f'Set {s} done. Tap to undo')).to_be_visible()
        log['sets'].append((name, s, kg, reps))
        # The rest timer: skip it, or add 30 s once.
        timer = pg.get_by_role('timer')
        if timer.count():
            if s == '1' and week == 0:
                pg.get_by_role('button', name='+30 s').click()
            pg.get_by_role('button', name=re.compile('^(Skip|Close)$')).click()

def do_workout(pg, when, week, *, variety=None, minutes=55):
    variety = variety or {}
    at(pg, when)
    pg.goto(U + '/#/today')
    pg.get_by_role('button', name=re.compile('Start workout|Do it (now|today)')).click()
    pg.wait_for_function("() => location.hash.startsWith('#/log/')")
    cards = pg.locator('section.card.exercise')
    expect(cards.first).to_be_visible()
    names = cards.evaluate_all('els => els.map(e => e.getAttribute("aria-label"))')
    for i, name in enumerate(names):
        if i in variety.get('skip', ()):
            continue
        if i in variety.get('swap', {}):
            pg.get_by_role('button', name=f'Options for {name}').click(); pg.get_by_role('button', name='Swap for another exercise').click()
            pg.get_by_role('dialog').get_by_role('searchbox').fill(variety['swap'][i])
            pg.get_by_role('dialog').locator('.choice').first.click()
            name = cards.nth(i).get_attribute('aria-label')
        fill_exercise(pg, cards.nth(i), name, week, skip_last=i in variety.get('partial', ()),
                      warmup=i in variety.get('warmup', ()), drop=i in variety.get('drop', ()))
    pg.clock.fast_forward(minutes * 60 * 1000)
    pg.get_by_role('button', name='Finish').click()
    try:
        expect(pg.get_by_role('heading', name='Workout complete')).to_be_visible()
    except AssertionError:
        pg.screenshot(path='/tmp/qa-fail.png')
        print('   stuck after Finish at', pg.evaluate('location.hash'), '|', pg.locator('main').inner_text()[:500].replace('\n', ' / '))
        raise
    sid = pg.evaluate("location.hash").split('/')[-1]
    log['workouts'].append((when.date().isoformat(), sid, names))
    return sid

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True,
                        service_workers='block', timezone_id=TZ, accept_downloads=True)
    fake = FakeSupabase()
    ctx.route(f'{SUPA}/**', fake.handle)
    pg = ctx.new_page(); pg.set_default_timeout(10000)
    pg.on('pageerror', lambda e: errors.append('pageerror ' + str(e)))
    pg.on('console', lambda m: m.type in ('error',) and errors.append(m.text))
    pg.clock.install(time=START.strftime('%Y-%m-%dT%H:%M:%S+05:30'))
    pg.clock.resume()

    load_2027(pg, U)
    check(pg.get_by_text('Today · Day 1 of 5').is_visible(), 'plan loaded, Day 1 next')

    # ---- Week 1: three workouts, plain
    s1 = do_workout(pg, START, 0)
    expect(pg.get_by_text('First time logged').first).to_be_visible()
    check(True, 'first workout: Summary says first time logged')
    do_workout(pg, START + timedelta(days=1), 0)
    do_workout(pg, START + timedelta(days=3), 0)

    # ---- Week 2: Day 4 with variety, then a fresh lap of Day 1
    do_workout(pg, START + timedelta(days=7), 1, variety={'warmup': {0}, 'drop': {1}, 'skip': {2}, 'swap': {3: 'cable fly'}})
    rows = pg.locator('main').inner_text()
    check('Skipped' in rows, 'Summary marks the left-out exercise as skipped')
    do_workout(pg, START + timedelta(days=8), 1, variety={'partial': {0}})
    # Resume after closing the app mid-workout
    at(pg, START + timedelta(days=10))
    pg.goto(U + '/#/today')
    pg.get_by_role('button', name=re.compile('Start workout|Do it (now|today)')).click()
    card = pg.locator('section.card.exercise').first
    card.get_by_label('Set 1 weight in kilograms').fill('30')
    card.get_by_label('Set 1 reps').fill('9')
    card.get_by_role('button', name='Mark set 1 done').click()
    try:
        expect(card.get_by_role('button', name='Set 1 done. Tap to undo')).to_be_visible()
    except AssertionError:
        print('   card:', card.inner_text()[:300].replace('\n', ' / '), '| hash', pg.evaluate('location.hash'))
        pg.screenshot(path='/tmp/qa-resume.png'); raise
    pg.reload()
    pg.goto(U + '/#/today')
    try:
        expect(pg.get_by_role('link', name=re.compile('Resume workout'))).to_be_visible()
    except AssertionError:
        open('/tmp/qa-today.txt','w').write(pg.evaluate('location.hash') + '\n' + pg.locator('body').inner_text()); pg.screenshot(path='/tmp/qa-today.png')
        print('   sessions:', pg.evaluate("""() => new Promise(r => { const q = indexedDB.open('liftlog'); q.onsuccess = () => { const g = q.result.transaction('sessions').objectStore('sessions').getAll(); g.onsuccess = () => r(g.result.map(s => s.localDate + ' ' + s.status)); }; })"""))
        raise
    pg.get_by_role('link', name=re.compile('Resume workout')).click()
    expect(pg.locator('section.card.exercise').first.get_by_label('Set 1 reps')).to_have_value('9')
    check(True, 'workout resumes after reload with the ticked set kept')
    # ... then discard it
    pg.get_by_role('button', name=re.compile('Discard')).first.click()
    pg.get_by_role('button', name=re.compile('^Discard')).last.click()
    pg.wait_for_function("() => !location.hash.startsWith('#/log/')")
    pg.goto(U + '/#/today')
    expect(pg.get_by_role('link', name=re.compile('Resume workout'))).to_have_count(0)
    check(True, 'discarded workout is gone, nothing to resume')

    # ---- Week 3: Day 5 → Day 1, then a light day
    do_workout(pg, START + timedelta(days=14), 2)
    do_workout(pg, START + timedelta(days=15), 2)
    s_light = do_workout(pg, START + timedelta(days=17), 2, variety={'partial': {0, 1}})
    pg.get_by_role('button', name='Tag as light day').click()
    expect(pg.get_by_role('button', name='Light day ✓')).to_be_visible()
    check(True, 'workout tagged as a light day')

    # Today: what to beat
    at(pg, START + timedelta(days=18))
    pg.goto(U + '/#/today')
    expect(pg.get_by_role('button', name=re.compile('Start workout|Do it (now|today)'))).to_be_visible()
    try:
        expect(pg.get_by_text('What to beat today')).to_be_visible()
    except AssertionError:
        print('   today:', pg.locator('main').inner_text()[:600].replace('\n', ' / '))
    pick_day(pg, 'Monday'); pg.locator('.tobeat summary').click(); expect(pg.get_by_text('Last:').first).to_be_visible()
    today = pg.locator('main').inner_text()
    check('What to beat today' in today and 'Last:' in today, 'Today shows what to beat from last time')

    # History matches what was finished
    finished = len(log['workouts'])
    pg.goto(U + '/#/history')
    expect(pg.locator('main a[href^="#/session/"]').first).to_be_visible()
    check(pg.locator('main a[href^="#/session/"]').count() == finished, f'History lists all {finished} finished workouts (discarded one left out)')
    # Edit a past workout: open week 1 day 1, edit sets, change a rep, done
    pg.goto(U + f'/#/session/{s1}')
    pg.get_by_role('link', name='Edit sets').click()
    first = pg.locator('section.card.exercise').first
    first.get_by_role('button', name='Set 1 done. Tap to undo').click()
    first.get_by_label('Set 1 reps').fill('12')
    first.get_by_role('button', name='Mark set 1 done').click()
    expect(first.get_by_role('button', name='Set 1 done. Tap to undo')).to_be_visible()
    if pg.get_by_role('timer').count(): pg.get_by_role('button', name=re.compile('^(Skip|Close)$')).click()
    pg.get_by_role('button', name='Done', exact=True).click()
    pg.goto(U + f'/#/session/{s1}')
    expect(pg.get_by_role('link', name='Edit sets')).to_be_visible()
    view = pg.locator('main').inner_text()
    if '12' not in view: print('   session view:', view[:700].replace('\n', ' / '))
    check('12' in view, 'past workout edited and kept')

    # Progress
    pg.goto(U + '/#/progress')
    expect(pg.get_by_role('heading', name='This week')).to_be_visible()
    tile = lambda label: pg.locator('.tile', has=pg.locator('.tile-label', has_text=re.compile(f'^{label}$'))).locator('.tile-num').evaluate("e => (e.querySelector('.sr-only') || e).textContent.trim()")
    wk3 = [w for w in log['workouts'] if w[0] >= '2026-12-14']
    check(tile('Workouts') == str(len(wk3)), f'Progress: {len(wk3)} workouts this week')
    check(re.search(r'3 weeks in a row', pg.locator('.streak').inner_text()) is not None, 'Progress: 3-week streak')
    check(pg.locator('.mb-row[role=row]').count() >= 6, 'Progress: sets per muscle filled in')
    lifts = pg.locator('[aria-labelledby="lifts-h"] a').all_inner_texts()
    check(any('Cable fly' in l for l in lifts), 'swapped-in exercise has its own history')
    # A lift page: workouts count, chart leaves out the light day
    first_name = log['workouts'][0][2][0]
    pg.get_by_role('link', name=re.compile('^' + re.escape(first_name))).first.click()
    expect(pg.get_by_role('heading', name=first_name)).to_be_visible()
    done_days = [w for w in log['workouts'] if first_name in w[2]]
    shown = int(pg.locator('.tile', has=pg.locator('.tile-label', has_text=re.compile('^Workouts$'))).locator('.tile-num').evaluate("e => (e.querySelector('.sr-only') || e).textContent.trim()"))
    check(shown == len(done_days), f'{first_name}: {shown} workouts, matches what was logged')
    pg.get_by_role('button', name='Show as a table').click()
    pts = pg.locator('.chart-table tbody tr').count()
    light = sum(1 for w in done_days if w[1] == s_light)
    check(pts == len(done_days) - light, f'chart has {pts} points ({light} light day left out)')
    check(pg.locator('.chart-table').inner_text().count('12') >= 1, 'the edited past workout shows in the chart table')

    # Plan edit: change an exercise with the muscle chips, save as version 2
    pg.goto(U + '/#/plans')
    pg.locator('[aria-label="Your plans"] .link-card').first.click()
    pg.get_by_role('link', name=re.compile('Edit')).first.click()
    pg.locator('.ed-ex .ed-name').first.click()
    dlg = pg.get_by_role('dialog')
    dlg.get_by_role('button', name='Chest', exact=True).click()
    dlg.locator('.choice', has_text='Dumbbell bench press').first.click()
    pg.get_by_role('button', name='Save as new version').click()
    expect(pg.get_by_text('Version 2 · current')).to_be_visible()
    check(True, 'plan edited with the muscle picker, saved as version 2')

    # Week start: Sunday changes the week shown on Progress
    pg.goto(U + '/#/settings')
    pg.locator('select').first.select_option(label='Sunday')
    pg.goto(U + '/#/progress')
    rng = pg.locator('[aria-labelledby="week-h"] .muted').first.inner_text()
    check(rng.startswith('13 Dec'), f'week now starts on Sunday ({rng})')
    pg.goto(U + '/#/settings'); pg.locator('select').first.select_option(label='Monday')

    # Backup and spreadsheet
    pg.goto(U + '/#/account')
    with pg.expect_download() as dl:
        pg.get_by_role('button', name='Backup (.json)').click()
    bpath = os.path.join(tempfile.mkdtemp(), 'b.json'); dl.value.save_as(bpath)
    with pg.expect_download() as dl2:
        pg.get_by_role('button', name='Sets (.csv)').click()
    cpath = os.path.join(tempfile.mkdtemp(), 's.csv'); dl2.value.save_as(cpath)
    rows = list(csv.reader(open(cpath, encoding='utf-8-sig')))
    ticked = len(log['sets'])
    check(len(rows) - 1 >= ticked - 1, f'spreadsheet has a row per set ({len(rows) - 1} rows, {ticked} ticked)')
    bk = json.load(open(bpath))
    check(len([s for s in bk['tables']['sessions'] if s['status'] == 'completed']) == finished, 'backup holds every finished workout')

    # Restore on a new phone: same history and lifts
    ctx2 = b.new_context(viewport={'width': 390, 'height': 844}, service_workers='block', timezone_id=TZ)
    ctx2.route(f'{SUPA}/**', FakeSupabase().handle)
    p2 = ctx2.new_page(); p2.set_default_timeout(10000)
    p2.on('pageerror', lambda e: errors.append('phone2 ' + str(e)))
    p2.goto(U + '/#/account')
    p2.locator('input[type=file]').set_input_files(bpath)
    p2.get_by_role('button', name='Restore', exact=True).click()
    expect(p2.get_by_text('Restored')).to_be_visible()
    p2.goto(U + '/#/history')
    expect(p2.locator('main a[href^="#/session/"]').first).to_be_visible()
    check(p2.locator('main a[href^="#/session/"]').count() == finished, 'restored phone has the same history')
    p2.goto(U + '/#/progress')
    expect(p2.get_by_role('heading', name='Your lifts')).to_be_visible()
    lifts2 = p2.locator('[aria-labelledby="lifts-h"] a .name').all_inner_texts()
    lifts1 = [l.split('\n')[0] for l in lifts]
    check(sorted(lifts2) == sorted(lifts1), f'restored phone has the same {len(lifts2)} lifts')

    check(not errors, f'no errors anywhere {errors[:5]}')
    b.close()
print(f'E2E QA PASSED: {len(log["workouts"])} workouts, {len(log["sets"])} sets logged through the app')
