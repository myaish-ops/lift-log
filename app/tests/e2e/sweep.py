"""Click-through of every screen at phone size: no errors, nothing wider than the phone,
and the checks from the Dec 2026 bug sweep (timed exercise targets, superset hints, resumed drafts,
finishing with nothing ticked, clean notes read without AI). Screenshots go to /tmp/sw-*.png.

Run from app/ against an accounts-on build served on port 4184 (see ai_import.py).
"""
import os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from stage4 import FakeSupabase, SUPA
from playwright.sync_api import sync_playwright, expect
import os as _os, sys as _sys; _sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__))); from fixtures import start  # noqa: E402
import os as _os, sys as _sys; _sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__))); import listview  # noqa: E402,F401
from fixtures import load_2027
U='http://localhost:4184'
fake = FakeSupabase()
shots = []
with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width':390,'height':844}, is_mobile=True, has_touch=True, service_workers='block', timezone_id='Asia/Colombo')
    ctx.route(f'{SUPA}/**', fake.handle)
    pg = ctx.new_page(); pg.set_default_timeout(8000)
    errs=[]; pg.on('pageerror', lambda e: errs.append('pageerror '+str(e))); pg.on('console', lambda m: m.type in ('error','warning') and 'Service Worker registration blocked' not in m.text and errs.append(m.type+' '+m.text))
    def shot(name):
        pg.wait_for_timeout(250); pg.screenshot(path=f'/tmp/sw-{name}.png', full_page=True); shots.append(name)
        w = pg.evaluate("() => document.documentElement.scrollWidth")
        if w > 390: errs.append(f'{name}: page wider than screen ({w}px)')
    pg.goto(U+'/#/today'); shot('today-empty')
    load_2027(pg, U); shot('today')
    # Logger: finish with nothing
    start(pg)
    pg.get_by_role('button', name='Finish').click()
    expect(pg.get_by_text('No sets are ticked yet.')).to_be_visible(); shot('logger-empty-finish')
    pg.get_by_role('button', name='Keep logging').click()
    # notes, swap, superset-less day
    pg.get_by_label('Show notes').first.click(); shot('logger-notes')
    c = pg.locator('section.exercise').first
    c.get_by_label('Set 1 weight in kilograms').fill('20'); c.get_by_label('Set 1 reps').fill('10'); c.get_by_label('Mark set 1 done').click()
    c.get_by_role('button', name='Warm-up', exact=True).click(); c.get_by_role('button', name='Drop set').click(); shot('logger-sets')
    # untick and retick
    c.get_by_label('Set 1 done. Tap to undo').click(); c.get_by_label('Mark set 1 done').click()
    pg.get_by_role('button', name='Finish').click(); shot('summary')
    pg.get_by_role('button', name='Done').click() if pg.get_by_role('button', name='Done').count() else None
    pg.goto(U+'/#/history'); shot('history')
    pg.locator('main a[href^="#/session/"]').first.click(); shot('session')
    pg.get_by_role('link', name='Edit sets').click() if pg.get_by_role('link', name='Edit sets').count() else pg.get_by_role('button', name='Edit sets').click()
    shot('session-edit')
    pg.goto(U+'/#/progress'); shot('progress')
    pg.goto(U+'/#/plans'); shot('plans')
    pg.locator('[aria-label="Your plans"] .link-card').first.click(); shot('plan-view')
    pg.get_by_role('link', name='Edit').click(); shot('editor')
    # swap first exercise to a plank: target must change to time
    pg.locator('.ed-name').first.click()
    pg.get_by_label('Search exercises').fill('plank'); pg.get_by_role('listitem').filter(has_text='Plank').first.click()
    try: expect(pg.locator('.ed-ex').first.get_by_role('textbox').first).to_have_value(re.compile(r'(min| s)$'))
    except Exception: errs.append('editor: plank kept a reps target: ' + pg.locator('.ed-ex').first.get_by_role('textbox').first.input_value())
    shot('editor-plank')
    # superset select + hint + warning
    sel = pg.locator('.ed-ex').nth(1).get_by_role('combobox'); sel.select_option('A')
    expect(pg.get_by_role('heading', name='Worth a look')).to_be_visible()
    pg.locator('.ed-ex').nth(2).get_by_role('combobox').select_option('A')
    pg.wait_for_timeout(200)
    if pg.get_by_role('heading', name='Worth a look').count(): errs.append('editor: warning stays after making a proper pair')
    shot('editor-superset')
    # leave without saving, then come back: resumed notice
    pg.get_by_label('Back', exact=True).click(); pg.wait_for_timeout(600)
    pg.get_by_role('link', name='Edit').click()
    expect(pg.get_by_text("picking up where you left off")).to_be_visible(); shot('editor-resumed')
    pg.get_by_role('button', name='Save as new version').click(); pg.wait_for_timeout(500); shot('plan-v2')
    # Today with superset: start Monday, check superset block
    pg.goto(U+'/#/today'); pg.get_by_role('button', name='Pick another day').click(); pg.get_by_role('listitem').first.click()
    start(pg)
    try: expect(pg.get_by_role('region', name='Superset A')).to_be_visible()
    except Exception: errs.append('logger: superset A not shown')
    shot('logger-superset')
    pg.get_by_role('button', name='Discard this workout').click(); pg.get_by_role('button', name='Discard', exact=True).click()
    expect(pg.get_by_role('heading', name='Today', exact=True)).to_be_visible()
    # import typed with superset
    pg.goto(U+'/#/import'); shot('import-text')
    pg.get_by_role('textbox', name='Your plan').fill('Arms\nCurl 3x12 + Pushdown 3x12\nSuperset:\nLateral raise 3x15\nFace pull 3x15\n\nPlank 3x45 s')
    pg.get_by_role('button', name='Read it').click(); shot('import-editor')
    if pg.get_by_text('picking up where you left off').count(): errs.append('fresh import shows the resumed note')
    pg.get_by_label('Plan name').fill('Arms test'); pg.get_by_role('button', name='Save plan').click(); pg.wait_for_timeout(500); shot('import-saved')
    pg.goto(U+'/#/import'); pg.get_by_role('tab', name='Spreadsheet').click(); shot('import-sheet')
    pg.get_by_role('tab', name='Photo or messy notes').click(); shot('import-ai-signedout')
    pg.goto(U+'/#/account'); shot('account-signedout')
    pg.get_by_label('Email').fill('me@example.com'); pg.get_by_role('button', name='Email me a code').click(); shot('account-code')
    pg.get_by_label('Code').fill('123456'); pg.get_by_role('button', name='Sign in').click(); pg.wait_for_timeout(1500); shot('account-signedin')
    # clean typed notes in AI tab: should open editor without AI
    pg.goto(U+'/#/import'); pg.get_by_role('tab', name='Photo or messy notes').click()
    pg.get_by_role('textbox', name='Or paste your notes').fill('Legs\nSquat 5x5\nLeg curl 3x10')
    before = sum(1 for m, path in fake.calls if 'read-plan' in path)
    pg.get_by_role('button', name='Read my plan').click(); pg.wait_for_timeout(800)
    after = sum(1 for m, path in fake.calls if 'read-plan' in path)
    if after != before: errs.append('clean notes still went to the AI')
    if not pg.get_by_label('Plan name').count(): errs.append('clean notes did not open the editor')
    shot('ai-local-notes')
    b.close()
print('screens:', len(shots))
assert not errs, errs
print('E2E SWEEP PASSED')
