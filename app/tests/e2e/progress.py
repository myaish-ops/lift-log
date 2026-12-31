"""Stage 5 end-to-end: Progress tab, exercise pages, chart, "Same as…" links.

Restores a 10-week backup (tests/e2e/make_backup.mjs), then checks the numbers the screens show
against the same data computed here in Python. Run against an accounts-on build on port 4184.
"""
import json, os, re, subprocess, sys, tempfile
from datetime import date, timedelta
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from stage4 import FakeSupabase, SUPA
from playwright.sync_api import sync_playwright, expect
import os as _os, sys as _sys; _sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__))); import listview  # noqa: E402,F401

U = 'http://localhost:4184'
backup = os.path.join(tempfile.mkdtemp(), 'progress.json')
subprocess.run(['node', 'tests/e2e/make_backup.mjs', backup], check=True)
data = json.load(open(backup))
T = data['tables']

def check(cond, msg):
    if not cond: raise AssertionError(msg)
    print('ok', msg)

# Expected numbers for this week (weeks start Monday).
today = date.today()
week0 = today - timedelta(days=today.weekday())
this_week = [s for s in T['sessions'] if date.fromisoformat(s['localDate']) >= week0]
ids = {s['id'] for s in this_week}
hard_sets = sum(1 for x in T['sets'] if x['sessionId'] in ids and x['completed'] and x['kind'] == 'working')
bench_sessions = sum(1 for e in T['sessionExercises'] if e['name'] == 'Barbell bench press')

errors = []
with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, service_workers='block', timezone_id='Asia/Colombo')
    ctx.route(f'{SUPA}/**', FakeSupabase().handle)
    pg = ctx.new_page(); pg.set_default_timeout(8000)
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.on('console', lambda m: m.type == 'error' and errors.append(m.text))

    # Empty state first
    pg.goto(U + '/#/progress')
    expect(pg.get_by_text('Finish a workout and your progress shows up here')).to_be_visible()
    check(True, 'empty Progress explains what will appear')

    pg.goto(U + '/#/account')
    pg.locator('input[type=file]').set_input_files(backup)
    pg.get_by_role('button', name='Restore', exact=True).click()
    expect(pg.get_by_text('Restored')).to_be_visible()

    pg.goto(U + '/#/progress')
    expect(pg.get_by_role('heading', name='This week')).to_be_visible()
    tile = lambda label: pg.locator('.tile', has=pg.locator('.tile-label', has_text=re.compile(f'^{label}$')))
    check(tile('Workouts').locator('.tile-num').evaluate("e => (e.querySelector('.sr-only') || e).textContent.trim()") == str(len(this_week)), f'workouts this week = {len(this_week)}')
    check(tile('Working sets').locator('.tile-num').evaluate("e => (e.querySelector('.sr-only') || e).textContent.trim()") == str(hard_sets), f'hard sets this week = {hard_sets}')
    streak = pg.locator('.streak').inner_text()
    check(re.search(r'\d+ weeks? in a row', streak) is not None, f'streak shown ({streak.splitlines()[0]})')
    rows = pg.locator('.mb-row[role=row]').all_inner_texts()
    check(any(r.startswith('Chest') for r in rows), 'Chest listed under sets per muscle')
    check(pg.get_by_text('Not counted (muscles unknown): Chest fly.').is_visible(), 'Chest fly flagged as unknown muscles')
    pg.get_by_role('tab', name='Last week').click()
    check(pg.get_by_role('tab', name='Last week').get_attribute('aria-selected') == 'true', 'can switch to last week')
    # Last week always holds full training days, whatever day the test runs on.
    chest_row = lambda: pg.locator('.mb-row', has=pg.get_by_role('rowheader', name=re.compile('^Chest'))).locator('.mb-val').inner_text().split(',')[0].strip()
    chest_before = chest_row()
    pg.get_by_role('tab', name='This week').click()

    # Exercise page: chart, table, records
    pg.get_by_role('link', name=re.compile('^Barbell bench press')).click()
    expect(pg.get_by_role('heading', name='Barbell bench press')).to_be_visible()
    readout = pg.locator('.chart-value').inner_text()
    check(readout.endswith('kg'), f'chart shows estimated max ({readout})')
    plot = pg.locator('.chart-plot')
    plot.focus(); pg.keyboard.press('ArrowLeft')
    check(pg.locator('.chart-value').inner_text() != readout, 'arrow key reads the previous workout')
    box = plot.bounding_box()
    pg.mouse.click(box['x'] + 45, box['y'] + box['height'] / 2)
    first = pg.locator('.chart-readout .small').first.inner_text()
    check('Oct' in first or 'Nov' in first, f'tapping the left of the chart reads an early workout ({first})')
    pg.get_by_role('button', name='Show as a table').click()
    check(pg.locator('.chart-table tbody tr').count() == bench_sessions, f'table lists all {bench_sessions} workouts')
    pg.get_by_role('tab', name='Heaviest').click()
    check(pg.get_by_role('heading', name='Heaviest set').is_visible(), 'can switch the chart to heaviest set')
    check(pg.locator('.tile', has_text='Best estimated max').locator('.tile-num').count() == 1, 'records show best estimated max')
    check(pg.locator('main a[href^="#/session/"]').count() == 8, 'recent workouts list the last 8')

    # History filtered by exercise
    pg.get_by_role('link', name=re.compile('See all \\d+')).click()
    pg.wait_for_function("() => location.hash.startsWith('#/history/')")
    expect(pg.get_by_role('button', name=re.compile('Showing Barbell bench press'))).to_be_visible()
    check(pg.locator('main a[href^="#/session/"]').count() == bench_sessions, f'History filtered to the {bench_sessions} bench workouts (from the exercise page)')
    first_row = pg.locator('main a[href^="#/session/"]').first.inner_text()
    check(' kg × ' in first_row, f'filtered rows show that exercise\'s sets ({first_row.splitlines()[-1]})')
    check(pg.locator('h2.month').count() >= 3, 'workouts grouped by month')
    pg.get_by_role('link', name='Show all workouts').click()
    expect(pg.get_by_role('button', name='Filter by exercise')).to_be_visible()
    check(pg.locator('main a[href^="#/session/"]').count() == len(T['sessions']), 'clearing the filter shows every workout')
    pg.get_by_role('button', name='Filter by exercise').click()
    dlg = pg.get_by_role('dialog', name='Filter by exercise')
    dlg.get_by_role('searchbox').fill('plank')
    check(dlg.locator('.choice').count() == 1, 'filter search finds Plank')
    dlg.locator('.choice').first.click()
    plank_sessions = sum(1 for e in T['sessionExercises'] if e['name'] == 'Plank')
    expect(pg.get_by_role('button', name=re.compile('Showing Plank'))).to_be_visible()
    check(pg.locator('main a[href^="#/session/"]').count() == plank_sessions, f'History filtered to {plank_sessions} Plank workouts')
    check(' s' in pg.locator('main a[href^="#/session/"]').first.inner_text(), 'Plank rows show hold times')

    # "Same as…": Chest fly is Cable fly
    pg.goto(U + '/#/progress')
    pg.get_by_role('link', name=re.compile('^Chest fly')).click()
    expect(pg.get_by_role('heading', name='Chest fly')).to_be_visible()
    pg.get_by_role('button', name='Same as…').click()
    pg.get_by_role('listitem').filter(has_text='Cable fly').click()
    expect(pg.get_by_text('Combine "Chest fly" with "Cable fly"?')).to_be_visible()
    pg.get_by_role('button', name='Combine').click()
    expect(pg.get_by_role('heading', name='Cable fly')).to_be_visible()
    expect(pg.get_by_text('Also logged as: Chest fly.')).to_be_visible()
    check(True, 'Cable fly page now includes Chest fly')
    wk = pg.locator('.tile', has=pg.locator('.tile-label', has_text=re.compile('^Workouts$'))).locator('.tile-num').evaluate("e => (e.querySelector('.sr-only') || e).textContent.trim()")
    check(int(wk) >= 27, f'combined history has every workout of both ({wk})')
    pg.goto(U + '/#/progress')
    expect(pg.get_by_role('heading', name='Your lifts')).to_be_visible()
    check(pg.get_by_role('link', name=re.compile('^Chest fly')).count() == 0, 'Chest fly no longer listed on its own')
    check(pg.get_by_text('Not counted (muscles unknown)').count() == 0, 'Chest fly sets now count for chest')
    pg.get_by_role('tab', name='Last week').click()
    chest_after = chest_row()
    pg.get_by_role('tab', name='This week').click()
    check(float(chest_after) > float(chest_before), f'chest sets went up after combining ({chest_before} → {chest_after})')
    # The link is a synced setting, so it goes in backups too
    keys = pg.evaluate("""() => new Promise(r => { const q = indexedDB.open('liftlog'); q.onsuccess = () => {
        const g = q.result.transaction('meta').objectStore('meta').get('exerciseLinks'); g.onsuccess = () => { r(g.result?.value); q.result.close(); }; }; })""")
    check(keys and list(keys.values()) == ['k:cable-fly'], f'link stored ({keys})')

    # Separate again
    pg.get_by_role('link', name=re.compile('^Cable fly')).click()
    pg.get_by_role('button', name='Separate').click()
    expect(pg.get_by_text('Also logged as: Chest fly.')).to_have_count(0)
    pg.goto(U + '/#/progress')
    expect(pg.get_by_role('link', name=re.compile('^Chest fly'))).to_be_visible()
    check(True, 'Separate undoes the link')

    # Plank (time) and Pull-ups (bodyweight) pick sensible measures
    pg.get_by_role('link', name=re.compile('^Plank')).click()
    expect(pg.get_by_role('heading', name='Plank')).to_be_visible()
    print('   plank:', pg.locator('.chart-value').inner_text(), pg.get_by_role('heading', level=2).all_inner_texts())
    check(pg.get_by_role('heading', name='Longest set').count() >= 1 and pg.locator('.chart-value').inner_text().endswith(' s'), 'Plank charts the longest hold in seconds')
    pg.goto(U + '/#/progress')
    pg.get_by_role('link', name=re.compile('^Pull-ups')).click()
    expect(pg.get_by_role('heading', name='Pull-ups')).to_be_visible()
    check(pg.locator('.chart-value').inner_text().endswith('reps'), 'Pull-ups chart best reps')

    # Layout: nothing wider than the screen on any of these
    for h in ['/#/progress', '/#/exercise/' + 'k%3Abarbell-bench-press']:
        pg.goto(U + h); pg.wait_for_timeout(400)
        over = pg.evaluate("() => [...document.querySelectorAll('main *')].filter(e => e.getBoundingClientRect().right > innerWidth + 1).map(e => e.className).slice(0, 3)")
        check(not over, f'nothing overflows on {h} {over}')
    check(not errors, f'no console errors {errors}')
    b.close()
print('E2E PROGRESS PASSED')
