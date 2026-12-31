"""30 Dec changes: workout-done extras, first-time guide, unsaved plan, stalled lifts, body weight,
screen kept on, "kg each", settings switches and the FAQ.

Run from app/ with the build served on :4184:  python3 tests/e2e/dec30.py [screenshot dir]
"""
import datetime as dt
import json
import os
import re
import subprocess
import sys
import tempfile

from playwright.sync_api import sync_playwright, expect
import os as _os, sys as _sys; _sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__))); import listview  # noqa: E402,F401
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from stage4 import FakeSupabase, SUPA  # noqa: E402

U = os.environ.get('LIFTLOG_URL', 'http://localhost:4184')
SHOTS = sys.argv[1] if len(sys.argv) > 1 else None


def check(cond, msg):
    if not cond:
        raise AssertionError(msg)
    print('  ok -', msg)


errors = []


def open_page(b, w=390, h=844):
    ctx = b.new_context(viewport={'width': w, 'height': h}, service_workers='block', timezone_id='Asia/Colombo',
                        device_scale_factor=2 if SHOTS else 1, reduced_motion='reduce')
    ctx.route(f'{SUPA}/**', FakeSupabase().handle)
    ctx.add_init_script("""
      window.__locks = 0; window.__buzz = 0;
      Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: async () => {
        window.__locks += 1; return { released: false, release: async function () { if (!this.released) { this.released = true; window.__locks -= 1; } } }; } } });
      navigator.vibrate = () => { window.__buzz += 1; return true; };
    """)
    pg = ctx.new_page()
    pg.set_default_timeout(8000)
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.on('console', lambda m: m.type == 'error' and errors.append(m.text))
    return ctx, pg


def shot(pg, name, full=True):
    if not SHOTS:
        return
    os.makedirs(SHOTS, exist_ok=True)
    size = pg.viewport_size
    if full:  # the app scrolls inside main, so make the window as tall as the content
        h = pg.evaluate("() => document.querySelector('main').scrollHeight + 80")
        pg.set_viewport_size({'width': size['width'], 'height': max(size['height'], min(h, 5000))})
        pg.wait_for_timeout(250)
    pg.screenshot(path=f'{SHOTS}/{name}.png')
    pg.set_viewport_size(size)


with sync_playwright() as p:
    b = p.chromium.launch()

    # ================= a brand-new person
    ctx, pg = open_page(b)
    pg.goto(U + '/#/today')
    guide = pg.get_by_role('region', name='Getting started')
    expect(guide).to_be_visible()
    check(guide.locator('li[aria-current=step]').inner_text().endswith('Add your plan and save it'), 'new person: the guide starts at "Add your plan and save it"')
    shot(pg, 'today-new')

    # Read a plan, then leave without saving: Today reminds them
    pg.goto(U + '/#/import')
    pg.locator('textarea').fill('Day 1:\nDumbbell bench press 3x8-10 rest 1 s\nBarbell row 3x8-10\n\nDay 2:\nSquat 3x5')
    pg.get_by_role('button', name='Read it').click()
    expect(pg.get_by_text('One more step: save your plan')).to_be_visible()
    check(True, 'after reading a plan, the editor says it still needs saving')
    shot(pg, 'editor-save-step')
    pg.wait_for_timeout(700)
    pg.goto(U + '/#/today')
    card = pg.get_by_role('region', name='Unsaved plan')
    expect(card).to_contain_text("Your plan isn't saved yet")
    expect(card).to_contain_text('2 days, 3 exercises')
    check(True, 'leaving without saving: Today shows the unsaved plan')
    shot(pg, 'today-unsaved')
    card.get_by_role('link', name='Finish saving it').click()
    pg.get_by_label('Plan name').fill('My first plan')
    pg.get_by_role('button', name='Save plan').click()
    expect(pg.get_by_text('Your plan is saved')).to_be_visible()
    pg.get_by_role('link', name='Go to your first workout').click()
    expect(pg.get_by_role('region', name='Unsaved plan')).to_have_count(0)
    check(guide.locator('li[aria-current=step]').inner_text().endswith('Tap Start workout'), 'after saving, the guide moves to "Tap Start workout"')
    shot(pg, 'today-step2')

    # ---- the workout screen
    pg.get_by_role('button', name='Start workout').click()
    ex = pg.get_by_role('region', name='Dumbbell bench press')
    expect(ex).to_be_visible()
    check('kg each' in ex.locator('.set-grid.head').inner_text().lower(), 'dumbbell lifts say "kg each"')
    check('each' not in pg.get_by_role('region', name=re.compile('row', re.I)).locator('.set-grid.head').inner_text().lower(), 'barbell lifts just say "kg"')
    pg.wait_for_function('() => window.__locks === 1')
    check(True, 'the screen is kept on during a workout')
    ex.get_by_label('Set 1 weight in kilograms, each dumbbell').fill('20')
    ex.get_by_label('Set 1 reps').fill('10')
    ex.locator('button[aria-label*="set 1" i], button[aria-label*="Set 1" i]').last.click()
    pg.wait_for_function('() => window.__buzz === 1', timeout=6000)
    check(True, 'the phone buzzes when rest ends')
    shot(pg, 'workout')
    pg.get_by_role('button', name='Finish').click()

    # ---- workout done, first ever
    expect(pg.locator('#headline')).to_have_text('First workout logged. This is your starting point.')
    pg.wait_for_function('() => window.__locks === 0')
    check(True, 'first workout: its own headline, and the screen may sleep again')
    expect(pg.get_by_text('Workout 1 of 2 this week')).to_be_visible()
    expect(pg.get_by_role('region', name='Next time')).to_contain_text('Dumbbell bench press')
    shot(pg, 'done-first')
    pg.goto(U + '/#/today')
    expect(pg.get_by_role('button', name='Start workout')).to_be_visible()
    check(guide.count() == 0, 'the guide is gone after the first finished workout')

    # ---- switches off: no buzz, no lock
    pg.goto(U + '/#/settings')
    pg.get_by_role('switch', name='Keep the screen on').uncheck()
    pg.get_by_role('switch', name='Sound and buzz when rest ends').uncheck()
    pg.wait_for_timeout(200)
    pg.reload()
    expect(pg.get_by_role('switch', name='Keep the screen on')).not_to_be_checked()
    pg.goto(U + '/#/today')
    pg.get_by_role('button', name='Pick another day').click()
    pg.get_by_role('listitem').filter(has_text='Day 1').click()
    pg.get_by_role('button', name='Start workout').click()
    ex.get_by_label('Set 1 weight in kilograms, each dumbbell').fill('22')
    ex.get_by_label('Set 1 reps').fill('10')
    ex.locator('button[aria-label*="set 1" i]').last.click()
    expect(pg.get_by_role('timer', name='Rest over')).to_be_visible(timeout=6000)
    pg.wait_for_timeout(300)
    check(pg.evaluate('() => window.__buzz === 0 && window.__locks === 0'), 'both switches off: no buzz and no screen lock, even after a reload')
    pg.get_by_role('button', name='Finish').click()
    expect(pg.locator('#headline')).to_contain_text(re.compile('new record', re.I))
    check(True, 'a better set gives a record headline: ' + pg.locator('#headline').inner_text())

    # ---- how did it feel
    feel = pg.get_by_role('radiogroup', name='How did it feel?')
    feel.get_by_role('radio', name='Easy').click()
    expect(feel.get_by_role('radio', name='Easy')).to_have_attribute('aria-checked', 'true')
    first = pg.evaluate("""() => new Promise((res) => { const q = indexedDB.open('liftlog'); q.onsuccess = () => { const g = q.result.transaction('sessions').objectStore('sessions').getAll(); g.onsuccess = () => { res(g.result.sort((a, b) => a.startedAt < b.startedAt ? -1 : 1)[0].id); q.result.close(); }; }; })""")
    second = pg.url
    pg.goto(U + f'/#/session/{first}')
    pg.get_by_role('radio', name='Easy').click()
    pg.wait_for_timeout(200)
    pg.goto(second)
    expect(pg.get_by_text('Two easy workouts in a row')).to_be_visible()
    check(True, 'two easy sessions in a row suggest a little more weight')
    pg.get_by_role('button', name='Tag as light day').click()
    expect(pg.get_by_text('Next time: back to your usual weights.')).to_be_visible()
    check(True, 'a light day swaps the next-time list for a short note')
    ctx.close()

    # ================= someone with history, including a stalled lift
    tmp = tempfile.mkdtemp()
    backup = os.path.join(tmp, 'backup.json')
    subprocess.run(['node', 'tests/e2e/make_backup.mjs', backup], check=True, capture_output=True)
    data = json.load(open(backup))
    T = data['tables']
    base = T['sessions'][-1]
    today = dt.datetime.now(dt.timezone(dt.timedelta(hours=5, minutes=30))).date()
    for n, (ago, kg) in enumerate([(35, 75), (28, 80), (21, 80), (14, 80), (4, 80)]):
        d = today - dt.timedelta(days=ago)
        T['sessions'].append({**base, 'id': f's-st{n}', 'dayName': 'Stall', 'localDate': str(d), 'startedAt': f'{d}T04:00:00.000Z', 'endedAt': f'{d}T05:00:00.000Z', 'lightDay': False})
        T['sessionExercises'].append({'id': f'e-st{n}', 'sessionId': f's-st{n}', 'position': 0, 'name': 'Front squat', 'exerciseKey': 'front squat', 'libKey': 'front-squat', 'kind': 'weighted', 'target': None, 'group': None})
        for i in range(3):
            T['sets'].append({'id': f'x-st{n}-{i}', 'sessionId': f's-st{n}', 'sessionExerciseId': f'e-st{n}', 'position': i, 'kind': 'working', 'completed': True, 'loadKg': kg, 'reps': 6, 'durationS': None, 'distanceM': None})
    json.dump(data, open(backup, 'w'))
    ctx, pg = open_page(b)
    pg.goto(U + '/#/account')
    pg.locator('input[type=file]').set_input_files(backup)
    pg.get_by_role('button', name='Restore', exact=True).click()
    expect(pg.get_by_text('Restored')).to_be_visible()
    pg.goto(U + '/#/progress')
    stall = pg.get_by_role('region', name='Could use a push')
    expect(stall).to_contain_text('Front squat')
    expect(stall).to_contain_text('No new best in 3 weeks')
    check(True, 'a stalled lift is listed with something to try')
    check('bench press' not in stall.inner_text().lower(), 'lifts that are still moving are not listed')
    stall.get_by_role('link', name=re.compile('Front squat')).click()
    expect(pg.get_by_role('region', name='Stalled')).to_contain_text('3 workouts since your best')
    check(True, "the lift's own page says so too")

    # ---- body weight
    pg.goto(U + '/#/progress')
    bw = pg.get_by_role('region', name='Body weight')
    bw.get_by_role('button', name='Add your weight').click()
    bw.get_by_role('button', name='Save weight').click()
    expect(bw.get_by_role('alert')).to_contain_text('between 20 and 400')
    check(True, 'an empty weight is explained, not saved')
    ago = lambda n: str(today - dt.timedelta(days=n))
    for i, (w, d) in enumerate([('73,1', ago(20)), ('72.6', ago(10)), ('72.4', ago(0))]):
        if i:
            bw.get_by_role('button', name='Add', exact=True).click()
        bw.get_by_label('Weight (kg)').fill(w)
        bw.get_by_label('Day').fill(d)
        bw.get_by_role('button', name='Save weight').click()
        expect(bw.locator('.chart-value' if i else '.tile-num')).to_contain_text(w.replace(',', '.'))
    expect(bw).to_contain_text('−0.7 kg since')
    check(bw.locator('.chart-plot').is_visible(), 'three weights draw a chart, with the change since the first')
    shot(pg, 'progress')
    bw.get_by_role('button', name='Edit entries').click()
    bw.get_by_role('button', name=re.compile('^Remove')).first.click()
    expect(bw.locator('.chart-value')).to_contain_text('72.6')
    pg.reload()
    expect(bw.locator('.chart-value')).to_contain_text('72.6')
    check(True, 'an entry can be removed, and the rest are kept after a reload')

    # ---- a summary with a milestone and a longer list
    sid = pg.evaluate("""() => new Promise((res) => { const q = indexedDB.open('liftlog'); q.onsuccess = () => { const g = q.result.transaction('sessions').objectStore('sessions').getAll(); g.onsuccess = () => { res(g.result.filter((s) => s.status === 'completed').sort((a, b) => a.startedAt < b.startedAt ? -1 : 1)[24].id); q.result.close(); }; }; })""")
    pg.goto(U + f'/#/summary/{sid}')
    expect(pg.get_by_text('25th workout')).to_be_visible()
    check(True, 'the 25th workout is marked as a milestone')
    shot(pg, 'done-milestone')

    # ---- bar weights: asked once per kind of bar, with a way out
    pg.goto(U + '/#/import')
    pg.locator('textarea').fill('Bars:\nBarbell squat 3x5\nBarbell row 3x8\nEZ-bar curl 3x10\nSmith machine squat 3x8\nTrap-bar deadlift 3x5')
    pg.get_by_role('button', name='Read it').click()
    pg.get_by_label('Plan name').fill('Bars')
    pg.get_by_role('button', name='Save plan').click()
    pg.wait_for_url('**/#/plan/**')
    if pg.get_by_role('button', name='Use this plan').count():
        pg.get_by_role('button', name='Use this plan').click()
        expect(pg.get_by_text('Active plan')).to_be_visible()
    pg.goto(U + '/#/today')
    pg.get_by_role('button', name='Start workout').click()
    asks = pg.locator('.bar-ask')
    expect(asks).to_have_count(4)
    check(True, 'four kinds of bar, four questions (the second barbell lift does not ask again)')
    shot(pg, 'bars-ask')
    card = lambda n: pg.get_by_role('region', name=n, exact=True)
    card('Barbell squat').get_by_role('button', name='15 kg').click()
    expect(asks).to_have_count(3)
    ez = card('EZ-bar curl')
    ez.get_by_role('button', name="I don't know, use 10 kg").click()
    expect(asks).to_have_count(2)
    ez.get_by_label('Set 1 weight in kilograms').fill('30'); ez.get_by_label('Set 1 weight in kilograms').blur()
    expect(ez.locator('.plates')).to_contain_text('30 kg on a 10 kg bar')
    check(True, '"I don\'t know" uses the standard 10 kg EZ bar')
    ez.get_by_role('button', name='Change bar weight').click()
    ez.get_by_role('button', name='Other', exact=True).click()
    ez.get_by_label('EZ bar weight in kilograms').fill('99')
    ez.get_by_role('button', name='Save').click()
    expect(ez.get_by_role('alert')).to_contain_text('0 to 60')
    ez.get_by_label('EZ bar weight in kilograms').fill('8,5')
    ez.get_by_role('button', name='Save').click()
    expect(ez.locator('.plates')).to_contain_text('on an 8.5 kg bar')
    check(True, 'the bar can be changed from the workout, with any weight')
    row = card('Barbell row')
    row.get_by_label('Set 1 weight in kilograms').fill('55'); row.get_by_label('Set 1 weight in kilograms').blur()
    expect(row.locator('.plates')).to_contain_text('on a 15 kg bar')
    check(True, 'one answer covers every barbell lift')
    shot(pg, 'bars-set')
    pg.get_by_role('button', name='Discard this workout').click()
    pg.get_by_role('button', name='Discard', exact=True).click()
    pg.wait_for_url('**/#/today')
    pg.goto(U + '/#/settings')
    expect(pg.get_by_label('EZ bar weight')).to_have_value('8.5')
    expect(pg.get_by_label('Trap bar weight')).to_have_value('25')
    pg.get_by_label('EZ bar weight').fill(''); pg.get_by_label('EZ bar weight').press('Enter')
    expect(pg.get_by_label('EZ bar weight')).to_have_value('10')
    pg.reload()
    expect(pg.get_by_label('EZ bar weight')).to_have_value('10')
    check(True, 'Settings shows all four bars; clearing one goes back to the standard')

    # ---- help
    pg.goto(U + '/#/plans')
    pg.get_by_role('link', name=re.compile('Help & FAQ')).click()
    expect(pg.get_by_role('heading', name='Help & FAQ')).to_be_visible()
    pg.get_by_text('What do I enter for dumbbells?').click()
    expect(pg.get_by_text('The weight of one dumbbell')).to_be_visible()
    shot(pg, 'help')
    pg.get_by_role('searchbox', name='Search help').fill('superset')
    check(0 < pg.locator('.faq details').count() < 6, 'searching the FAQ narrows it down')
    pg.get_by_role('searchbox', name='Search help').fill('zzzz')
    expect(pg.get_by_text('Nothing matches')).to_be_visible()
    check(True, 'and says when nothing matches')
    ctx.close()

    # ================= smallest phones, for the eye
    if SHOTS:
        ctx, pg = open_page(b, 320, 568)
        pg.goto(U + '/#/account')
        pg.locator('input[type=file]').set_input_files(backup)
        pg.get_by_role('button', name='Restore', exact=True).click()
        expect(pg.get_by_text('Restored')).to_be_visible()
        pg.goto(U + '/#/progress')
        pg.get_by_role('button', name='Add your weight').click()
        shot(pg, 's-progress')
        pg.goto(U + f'/#/summary/{sid}')
        expect(pg.locator('#headline')).to_be_visible()
        shot(pg, 's-done')
        pg.goto(U + '/#/settings')
        expect(pg.locator('.app-version')).to_be_visible()
        shot(pg, 's-plans')
        ctx.close()

    check(not errors, f'no page errors {errors}')
    b.close()
print('E2E DEC30 PASSED')
