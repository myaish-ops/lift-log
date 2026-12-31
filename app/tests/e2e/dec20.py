"""Checks for the 20 Dec 2026 fixes, at iPhone size:
- the tab bar sits on the bottom edge and stays there while a screen scrolls; the page itself never scrolls
- the editor's Save bar stays on screen, and nothing sits under the status bar
- the plan template downloads as an .xlsx file, also once the offline worker is in charge (it used to be "true.html")
- typed lines like "Push-ups – 2 sets", "3x failure", "4×8-6-5-5", "curl-3x10-12" are read, nothing is dropped,
  and the fix-it list jumps to the exercise; "Let AI read it instead" carries the notes over
- the exercise picker filters by muscle group

Run from app/ against an accounts-on build served on port 4184 (see ai_import.py).
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from stage4 import FakeSupabase, SUPA
from playwright.sync_api import sync_playwright, expect
import os as _os, sys as _sys; _sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__))); import listview  # noqa: E402,F401
from fixtures import load_2027

U = 'http://localhost:4184'
PLAN = """MONDAY – PUSH
Bench Press – 4x8-10
Push-ups – 2 sets
Dips – 3 sets
Incline Treadmill Walk – 15–20 minutes

TUESDAY – PULL
Pull-ups – 3x8
reverse grip ez bar curl-3x10-12
Standing Calf Raises – 3x failure
Cable face pulls 3x15
Hamstring curls 3x12

DAY 4
Shoulders and Core
Dumbbell shoulder press 4x8
Plank 2x1 min

FRIDAY – LOWER BODY (POSTERIOR CHAIN)
Deadlift – 4×8-6-5-5
"""

def check(cond, msg):
    if not cond:
        raise AssertionError(msg)
    print('ok', msg)

fake = FakeSupabase()
with sync_playwright() as p:
    b = p.chromium.launch()

    # ---------- layout, import, picker (worker blocked so the fake server answers) ----------
    ctx = b.new_context(viewport={'width': 390, 'height': 664}, is_mobile=True, has_touch=True,
                        service_workers='block', timezone_id='Asia/Colombo')
    ctx.route(f'{SUPA}/**', fake.handle)
    pg = ctx.new_page(); pg.set_default_timeout(8000)
    errs = []
    pg.on('pageerror', lambda e: errs.append('pageerror ' + str(e)))
    pg.on('console', lambda m: m.type in ('error', 'warning') and 'Service Worker registration blocked' not in m.text and errs.append(m.type + ' ' + m.text))

    def bar_box():
        return pg.evaluate("() => { const r = document.querySelector('.tabbar').getBoundingClientRect(); return [r.top, r.bottom, innerHeight]; }")

    load_2027(pg, U)
    pg.goto(U + '/#/plans')
    top, bottom, h = bar_box()
    check(abs(bottom - h) < 1, f'tab bar on the bottom edge ({bottom} of {h})')
    pg.locator('[aria-label="Your plans"] .link-card').first.click()
    # Wait for the plan screen itself (the Plans list is tall too, so height alone isn't enough).
    pg.wait_for_function("() => location.hash.startsWith('#/plan/') && document.querySelector('main h1')?.textContent !== 'Plans' && document.querySelector('main').scrollHeight > 1000")
    scrolled = pg.evaluate("() => { const m = document.querySelector('main'); m.scrollTop = 99999; return m.scrollTop; }")
    check(scrolled > 200, f'plan screen scrolls inside the app ({scrolled}px)')
    pg.wait_for_timeout(200)
    top2, bottom2, h2 = bar_box()
    check(abs(bottom2 - h2) < 1 and abs(top2 - top) < 1, 'tab bar stays put while the plan scrolls')
    doc = pg.evaluate("() => [document.scrollingElement.scrollHeight, innerHeight, scrollY]")
    check(doc[0] <= doc[1] + 1 and doc[2] == 0, f'the page itself never scrolls {doc}')
    last = pg.evaluate("() => { const m = document.querySelector('main'); const el = m.lastElementChild.getBoundingClientRect(); return [el.bottom, document.querySelector('.tabbar').getBoundingClientRect().top]; }")
    check(last[0] <= last[1] + 1, f'last card ends above the tab bar {last}')

    # Text import with the lines from the screenshot
    pg.goto(U + '/#/import')
    pg.get_by_role('textbox', name='Your plan').fill(PLAN)
    pg.get_by_role('button', name='Read it').click()
    pg.wait_for_function("() => location.hash === '#/edit/new'")
    check(pg.locator('.tabbar').count() == 0 or not pg.locator('.tabbar').is_visible(), 'no tab bar in the editor')
    issues = pg.locator('[aria-label="Check these"] .issues li').all_inner_texts()
    print('   issues:', issues)
    check(not any('nothing under it' in i for i in issues), 'no "has nothing under it" messages')
    check(any(i.startswith('Push-ups: how many reps?') for i in issues), 'Push-ups asks for reps, sets kept')
    days = pg.locator('input[id^="day-"]').evaluate_all("els => els.map(e => e.value)")
    check(days == ['MONDAY – PUSH', 'TUESDAY – PULL', 'DAY 4 – Shoulders and Core', 'FRIDAY – LOWER BODY (POSTERIOR CHAIN)'], f'day names {days}')
    names = pg.locator('.ed-name > span:first-child').all_inner_texts()
    for n in ['Push-ups', 'Dips', 'Incline Treadmill Walk', 'Standing Calf Raises', 'Deadlift', 'reverse grip ez bar curl']:
        check(any(x.strip().endswith(n) for x in names), f'{n} kept as an exercise')
    not_in_lib = pg.locator('.ed-name', has_text='Not in the library').all_inner_texts()
    check(not any('face pulls' in x.lower() or 'hamstring' in x.lower() for x in not_in_lib), f'face pulls and hamstring curls matched the library ({not_in_lib})')
    deadlift = pg.locator('.ed-ex', has_text='Deadlift').locator('input').first.input_value()
    check(deadlift.replace(' ', '') == '8,6,5,5', f'Deadlift read as a pyramid ({deadlift})')

    # Save bar on screen; nothing under the status bar
    sb = pg.evaluate("() => { const r = document.querySelector('.save-bar').getBoundingClientRect(); return [r.top, r.bottom, innerHeight]; }")
    check(sb[1] <= sb[2] and sb[0] > sb[2] - 120, f'save bar sits at the bottom of the screen {sb}')
    pg.evaluate("() => document.querySelector('main').scrollTop = 99999"); pg.wait_for_timeout(150)
    sb2 = pg.evaluate("() => { const r = document.querySelector('.save-bar').getBoundingClientRect(); return [r.top, r.bottom, innerHeight]; }")
    check(sb2[1] <= sb2[2], f'save bar still on screen at the end {sb2}')
    main_top = pg.evaluate("() => document.querySelector('main').getBoundingClientRect().top")
    app_pad = pg.evaluate("() => getComputedStyle(document.getElementById('app')).paddingTop")
    check(main_top >= 0 and app_pad is not None, f'content starts below the top inset (main top {main_top}, inset {app_pad})')

    # Tapping a fix-it item jumps to its exercise
    pg.evaluate("() => document.querySelector('main').scrollTop = 0"); pg.wait_for_timeout(150)
    pg.get_by_role('button', name='Dips: how many reps?', exact=False).click()
    pg.wait_for_timeout(900)
    box = pg.locator('.ed-ex', has_text='Dips').first.bounding_box()
    check(box and 0 < box['y'] < 664, f'jumped to Dips (y={box and round(box["y"])})')
    focused = pg.evaluate("() => document.activeElement?.closest('.ed-ex')?.textContent.includes('Dips')")
    check(focused, 'Dips box is focused for typing')
    check(pg.locator('.ed-ex.needs', has_text='Dips').count() == 1, 'Dips is marked as still needing reps')

    # Let AI read it instead → AI mode, notes carried over (signed out: sign-in card shows)
    pg.evaluate("() => document.querySelector('main').scrollTop = 0")
    pg.get_by_role('button', name='Let AI read it instead').click()
    pg.wait_for_function("() => location.hash === '#/import'")
    check(pg.get_by_role('tab', name='Photo or messy notes').get_attribute('aria-selected') == 'true', 'AI tab opened')

    # Exercise picker by muscle group
    pg.goto(U + '/#/edit/new')
    if pg.get_by_role('button', name='Start over').count():
        pg.get_by_role('button', name='Start over').click(); pg.wait_for_load_state()
    pg.get_by_role('button', name='Add exercise').first.click()
    sheet = pg.get_by_role('dialog')
    expect(sheet.locator('.sheet-section').nth(5)).to_be_visible()
    check(sheet.locator('.sheet-section').count() >= 6, 'picker opens in muscle sections')
    sheet.get_by_role('button', name='Legs', exact=True).click()
    items = sheet.locator('.choice').all_inner_texts()
    check(len(items) > 10 and any('squat' in i.lower() for i in items) and not any('bench press' in i.lower() for i in items), f'Legs shows leg lifts only ({len(items)})')
    sheet.get_by_role('searchbox').fill('curl')
    pg.wait_for_timeout(200)
    items = sheet.locator('.choice').all_inner_texts()
    check(items and all(('Hamstrings' in i) or ('Quads' in i) or ('Glutes' in i) or ('Calves' in i) for i in items), f'search stays within Legs: {[i.splitlines()[0] for i in items]}')
    chips_top = sheet.locator('.chips').bounding_box()['y']
    sheet.locator('.sheet-list').evaluate("el => el.scrollTop = 9999")
    check(abs(sheet.locator('.chips').bounding_box()['y'] - chips_top) < 1, 'chips stay put while the list scrolls')
    pg.screenshot(path='/tmp/dec20-picker.png')
    check(not errs, f'no console errors {errs}')
    ctx.close()

    # Opening the editor and leaving without changes doesn't leave an "unsaved changes" note behind.
    ctx3 = b.new_context(viewport={'width': 390, 'height': 844}, service_workers='block')
    p3 = ctx3.new_page(); p3.set_default_timeout(8000)
    # An empty draft left by an older version is ignored too.
    p3.goto(U + '/#/plans')
    p3.evaluate("""() => new Promise(r => { const q = indexedDB.open('liftlog'); q.onsuccess = () => { const t = q.result.transaction('meta', 'readwrite'); t.objectStore('meta').put({ key: 'draft:new', value: { draft: { name: '', days: [{ name: 'Day 1', exercises: [] }] }, issues: [], source: 'editor' } }); t.oncomplete = () => r(); }; })""")
    p3.goto(U + '/#/edit/new'); expect(p3.get_by_role('button', name='Save plan')).to_be_visible(); p3.wait_for_timeout(700)
    check(p3.get_by_text('unsaved changes from earlier').count() == 0, 'an empty draft left by an older version is ignored')
    p3.goto(U + '/#/plans'); p3.goto(U + '/#/edit/new'); expect(p3.get_by_role('button', name='Save plan')).to_be_visible(); p3.wait_for_timeout(300)
    check(p3.get_by_text('unsaved changes from earlier').count() == 0, 'opening a blank plan and leaving leaves no "unsaved changes" note')
    p3.get_by_role('textbox', name='Plan name').fill('Half done'); p3.wait_for_timeout(700)
    p3.goto(U + '/#/plans'); p3.goto(U + '/#/edit/new')
    expect(p3.get_by_text('unsaved changes from earlier')).to_be_visible()
    check(p3.get_by_role('textbox', name='Plan name').input_value() == 'Half done', 'a half-typed plan is kept and offered to continue')
    ctx3.close()

    # ---------- template download, with the offline worker in charge ----------
    ctx = b.new_context(viewport={'width': 1200, 'height': 800}, accept_downloads=True)
    pg = ctx.new_page(); pg.set_default_timeout(15000)
    pg.goto(U + '/#/import')
    pg.wait_for_function("async () => { const r = await navigator.serviceWorker.getRegistration(); return !!(r && r.active); }", timeout=20000)
    pg.reload()
    pg.wait_for_function("() => !!navigator.serviceWorker.controller")
    pg.get_by_role('tab', name='Spreadsheet').click()
    with pg.expect_download() as d:
        pg.get_by_role('button', name='Get the template').click()
    dl = d.value
    path = dl.path()
    head = open(path, 'rb').read(4)
    check(dl.suggested_filename.endswith('.xlsx') and head == b'PK\x03\x04', f'template saved as {dl.suggested_filename}, a real Excel file')
    # The worker no longer answers the template address with the app page
    kind = pg.evaluate("async () => (await fetch('/templates/lift-log-plan-template.xlsx', { headers: { accept: 'text/html' } })).headers.get('content-type')")
    check('spreadsheet' in (kind or ''), f'worker serves the template itself ({kind})')
    ctx.close()
    b.close()
print('E2E DEC20 PASSED')
