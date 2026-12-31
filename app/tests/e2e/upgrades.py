"""Interface upgrades: accent colour, motion, body map, plate helper, share cards. Run on port 4184."""
import os, re, struct, sys, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from stage4 import FakeSupabase, SUPA
from playwright.sync_api import sync_playwright, expect
import os as _os, sys as _sys; _sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__))); import listview  # noqa: E402,F401

U = 'http://localhost:4184'
PLAN = 'Bench day\nBarbell bench press 3x5\nDumbbell curl 3x10\nTriceps pushdown 3x12'
errors = []

def check(cond, msg):
    if not cond: raise AssertionError(msg)
    print('ok', msg)

def png_size(path):
    with open(path, 'rb') as f:
        head = f.read(24)
    assert head[:8] == b'\x89PNG\r\n\x1a\n', 'not a PNG'
    return struct.unpack('>II', head[16:24])

def workout(pg, kg_by_set):
    pg.goto(U + '/#/today')
    pg.get_by_role('button', name='Start workout').click()
    pg.wait_for_function("() => location.hash.startsWith('#/log/')")
    card = pg.get_by_role('region', name='Barbell bench press')
    for i, kg in enumerate(kg_by_set, start=1):
        card.get_by_label(f'Set {i} weight in kilograms').fill(str(kg))
        card.get_by_label(f'Set {i} reps').fill('5')
        card.get_by_role('button', name=f'Mark set {i} done').click()
        if pg.get_by_role('timer').count(): pg.get_by_role('button', name=re.compile('^(Skip|Close)$')).click()
    pg.get_by_role('button', name='Finish').click()
    if pg.get_by_role('button', name='Finish anyway').count(): pg.get_by_role('button', name='Finish anyway').click()
    expect(pg.get_by_role('heading', name='Workout complete')).to_be_visible()

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, service_workers='block', timezone_id='Asia/Colombo', accept_downloads=True)
    ctx.route(f'{SUPA}/**', FakeSupabase().handle)
    pg = ctx.new_page(); pg.set_default_timeout(10000)
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.on('console', lambda m: m.type == 'error' and errors.append(m.text))
    pg.clock.install(time='2026-12-14T18:00:00+05:30'); pg.clock.resume()

    # ---- Accent colour
    pg.goto(U + '/#/settings')
    expect(pg.get_by_role('radio', name='Blue')).to_be_visible()
    green = pg.evaluate("() => getComputedStyle(document.querySelector('.tabbar a[aria-current=page]')).color")
    pg.get_by_role('radio', name='Blue').click()
    blue = pg.evaluate("() => getComputedStyle(document.querySelector('.tabbar a[aria-current=page]')).color")
    check(green == 'rgb(126, 226, 168)' and blue == 'rgb(124, 184, 255)', f'accent switches the active tab colour ({green} → {blue})')
    expect(pg.get_by_role('radio', name='Blue')).to_have_attribute('aria-checked', 'true')
    check(True, 'chosen colour is marked')
    pg.reload()
    expect(pg.get_by_role('radio', name='Blue')).to_be_visible()
    check(pg.evaluate("() => getComputedStyle(document.querySelector('.tabbar a[aria-current=page]')).color") == blue, 'accent kept after reopening')
    tab = pg.evaluate("() => getComputedStyle(document.querySelector('.tabbar a[aria-current=page]')).color")
    pg.goto(U + '/#/plans'); expect(pg.locator('.btn-primary').first).to_be_visible(); check(tab == blue and pg.evaluate("() => getComputedStyle(document.querySelector('.btn-primary')).backgroundColor") == blue, 'active tab and main button use the accent')

    # ---- A plan with a barbell lift
    pg.goto(U + '/#/import')
    pg.get_by_role('textbox', name='Your plan').fill(PLAN)
    pg.get_by_role('button', name='Read it').click()
    pg.get_by_label('Plan name').fill('Bench plan')
    pg.get_by_role('button', name='Save plan').click()
    try:
        pg.wait_for_function("() => location.hash.startsWith('#/plan/')")
    except Exception:
        print('   editor:', pg.evaluate('location.hash'), pg.locator('main').inner_text()[:500].replace('\n', ' / ')); raise

    # ---- Plate helper
    pg.goto(U + '/#/today')
    pg.get_by_role('button', name='Start workout').click()
    card = pg.get_by_role('region', name='Barbell bench press')
    card.get_by_label('Set 1 weight in kilograms').fill('72.5')
    card.get_by_label('Set 1 reps').focus()
    expect(card.locator('.plates')).to_contain_text('Each side: 25 + 1.25')
    card.screenshot(path='/tmp/up-plates.png')
    check('72.5 kg on a 20 kg bar' in card.locator('.plates').inner_text(), 'plate helper: 72.5 kg is 25 + 1.25 each side on a 20 kg bar')
    check(pg.get_by_role('region', name='Dumbbell curl').locator('.plates').count() == 0, 'no plate helper on dumbbell lifts')
    card.get_by_label('Set 1 weight in kilograms').fill('15'); card.get_by_label('Set 1 reps').focus()
    expect(card.locator('.plates')).to_contain_text('under the 20 kg bar')
    check(True, 'weights under the bar are explained')
    # Rest ring
    card.get_by_label('Set 1 weight in kilograms').fill('60'); card.get_by_label('Set 1 reps').fill('5')
    card.get_by_role('button', name='Mark set 1 done').click()
    expect(pg.get_by_role('timer')).to_be_visible()
    check(pg.locator('.rest-ring circle.rest-ring-fill').count() == 1, 'rest countdown ring shows')
    pg.wait_for_timeout(1500); pg.get_by_role('timer').screenshot(path='/tmp/up-rest.png')
    check(pg.evaluate("() => getComputedStyle(document.querySelector('.tick.on')).animationName") == 'tick-pop', 'ticked set pops')
    pg.get_by_role('button', name='Skip').click()
    pg.get_by_role('button', name='Discard this workout').click() if pg.get_by_role('button', name='Discard this workout').count() else None
    if pg.get_by_role('button', name=re.compile('^Discard')).count():
        pg.get_by_role('button', name=re.compile('^Discard')).last.click()
    pg.wait_for_function("() => !location.hash.startsWith('#/log/')")
    pg.wait_for_timeout(300)
    # Bar weight setting
    pg.goto(U + '/#/settings')
    try:
        pg.get_by_label('Barbell weight').fill('15'); pg.get_by_label('Barbell weight').press('Enter')
    except Exception:
        print('   plans:', pg.evaluate('location.hash'), pg.locator('body').inner_text()[:600].replace('\n', ' / ')); raise

    # ---- Two workouts: the second sets a record
    workout(pg, [60, 60, 60])
    pg.clock.set_system_time('2026-12-17T18:00:00+05:30')
    workout(pg, [65, 65, 62.5])
    expect(pg.get_by_role('status').filter(has_text='new record')).to_be_visible()
    check(pg.evaluate("() => getComputedStyle(document.querySelector('.record-moment')).animationName") == 'record-in', 'record moment animates')
    # Share card from the summary (downloads on a computer)
    with pg.expect_download() as dl:
        pg.get_by_role('button', name='Share this workout').click()
    path = os.path.join(tempfile.mkdtemp(), dl.value.suggested_filename); dl.value.save_as(path); dl.value.save_as('/tmp/share-workout.png')
    pg.screenshot(path='/tmp/up-summary.png')
    check(png_size(path) == (1080, 1920) and dl.value.suggested_filename.endswith('.png'), f'workout share card is a 1080×1920 picture ({dl.value.suggested_filename})')

    # ---- Body map
    pg.goto(U + '/#/progress')
    fig = pg.get_by_role('img', name=re.compile('Working sets per muscle'))
    expect(fig).to_be_visible()
    label = fig.get_attribute('aria-label')
    check('Chest' in label and 'sets' in label, f'body map names the muscles worked for screen readers')
    pg.locator('g.muscle:is(.lv1, .lv2, .lv3) > :not(title)').first.click()
    check(pg.locator('.body-picked').count() == 1, 'tapping a muscle shows its sets')
    pg.goto(U + '/#/exercise/k%3Abarbell-bench-press')
    emap = pg.get_by_role('img', name=re.compile('Muscles Barbell bench press works'))
    expect(emap).to_be_visible()
    check('Chest: main muscle' in emap.get_attribute('aria-label') and 'helps' in emap.get_attribute('aria-label'), 'exercise page shows main and helping muscles')
    with pg.expect_download() as dl2:
        pg.get_by_role('button', name='Share progress').click()
    path2 = os.path.join(tempfile.mkdtemp(), 'lift.png'); dl2.value.save_as(path2); dl2.value.save_as('/tmp/share-lift.png')
    check(png_size(path2) == (1080, 1920), 'lift share card is a 1080×1920 picture')

    # ---- Motion is off with Reduce Motion
    ctx2 = b.new_context(viewport={'width': 390, 'height': 844}, service_workers='block', reduced_motion='reduce')
    p2 = ctx2.new_page(); p2.goto(U + '/#/today'); p2.wait_for_timeout(300)
    check(p2.evaluate("() => getComputedStyle(document.querySelector('main')).animationName") == 'none', 'no screen animation with Reduce Motion')
    p2.goto(U + '/#/plans'); p2.wait_for_timeout(200)
    check(pg.evaluate("() => getComputedStyle(document.querySelector('main')).animationName") == 'screen-in', 'screens fade in otherwise')
    check(not errors, f'no errors {errors}')
    b.close()
print('E2E UPGRADES PASSED')
