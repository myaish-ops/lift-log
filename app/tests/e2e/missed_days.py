"""Missed days on a plan named after weekdays: asked once, offered again on a free day, gone the next week.
The phone's clock is set, day by day. python3 tests/e2e/missed_days.py [shots dir]   (build on :4184)"""
import os, re, sys
from playwright.sync_api import sync_playwright, expect
import os as _os, sys as _sys; _sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__))); import listview  # noqa: E402,F401
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from five import U, rows  # noqa: E402
from fixtures import load_2027  # noqa: E402
SHOTS = sys.argv[1] if len(sys.argv) > 1 else None
if SHOTS: os.makedirs(SHOTS, exist_ok=True)
def check(ok, msg):
    if not ok: raise AssertionError(msg)
    print('ok', msg)
with sync_playwright() as p:
    b = p.chromium.launch(); c = b.new_context(viewport={'width': 390, 'height': 844}, service_workers='block', timezone_id='Asia/Colombo', reduced_motion='reduce'); pg = c.new_page(); pg.set_default_timeout(6000)
    errors = []; pg.on('pageerror', lambda e: errors.append(str(e)))
    def day(d, hour=18):
        pg.clock.set_fixed_time(f'2027-01-{d:02d}T{hour:02d}:00:00+05:30'); pg.goto('about:blank'); pg.goto(U + '/#/today'); expect(pg.locator('.card-title.big')).to_be_visible(); pg.wait_for_timeout(200)
    title = lambda: pg.locator('.card-title.big').inner_text()
    card = lambda: pg.locator('section.hero', has=pg.locator('.card-title.big')).inner_text()
    def shot(n):
        if SHOTS: pg.screenshot(path=f'{SHOTS}/{n}.png')
    def log(button='Start workout'):
        pg.get_by_role('button', name=button).click(); pg.wait_for_url('**/#/log/**'); x = pg.locator('section.exercise').first.locator('.set-grid:not(.head):not(.extra)').first
        x.locator('input').nth(0).fill('20'); x.locator('input').nth(1).fill('10'); x.locator('.tick').click(); pg.get_by_role('button', name='Finish').click(); pg.wait_for_url('**/#/summary/**'); pg.wait_for_timeout(200); return pg.locator('.kicker').first.inner_text()
    # 2027-01-04 is a Monday. The plan is made the Friday before.
    pg.clock.set_fixed_time('2027-01-01T18:00:00+05:30'); load_2027(pg, U)
    check(title().startswith('Friday') and 'TODAY' in card().upper() and 'missed' not in card().lower(), 'a plan made on Friday shows Friday, with nothing missed')
    day(2); check('still open this week' in card() and title().startswith('Friday'), "Saturday: Friday's workout is offered"); pg.get_by_role('button', name='Skip for this week').click()
    expect(pg.get_by_text('Nothing planned today. This is your next one').first).to_be_visible(); check(title().startswith('Monday'), 'skipped: Monday is next'); shot('free')
    day(3); check('still open' not in card(), 'Sunday: not offered again')
    day(4); check(title().startswith('Monday') and 'TODAY' in card().upper(), 'Monday shows Monday')
    # Monday missed
    day(5); check(title().startswith('Monday') and "You missed Monday's workout" in card(), 'Tuesday: asks about Monday'); shot('ask')
    sizes = [x.bounding_box() for x in pg.locator('.row-pair button').all()]; check(all(40 <= s['height'] <= 60 for s in sizes) and sizes[0]['y'] == sizes[1]['y'], 'the two buttons sit side by side')
    pg.get_by_role('button', name='Pick another day').click(); t = pg.locator('.choices').inner_text(); check(re.search(r'Monday[^\n]*\n[^\n]*missed', t) and re.search(r'Tuesday[^\n]*\n[^\n]*today', t), 'the list marks missed and today'); pg.get_by_role('button', name='Pick another day').click()
    pg.get_by_role('button', name='Go to Tuesday').click(); expect(pg.locator('.card-title.big')).to_contain_text('Tuesday'); check('missed' not in card().lower(), 'Go to Tuesday shows Tuesday')
    day(5, 19); check(title().startswith('Tuesday'), 'and is remembered after closing the app'); check('TUESDAY' in log().upper(), 'Tuesday logged')
    day(6); check(title().startswith('Wednesday') and 'missed' not in card().lower(), 'Wednesday: not asked again'); log()
    # Thursday missed
    day(8); check("You missed Thursday's workout" in card(), 'Friday asks about Thursday, not Monday again'); check('THURSDAY' in log('Do it now').upper(), '"Do it now" starts Thursday\'s workout')
    pg.goto(U + '/#/today'); pg.wait_for_timeout(300); check(title().startswith('Friday') and 'missed' not in card().lower(), 'afterwards Friday is next, and nothing is asked the same day')
    day(9); check(title().startswith('Monday') and 'still open' in card(), 'Saturday: the earliest open one, Monday'); shot('open'); check('MONDAY' in log('Do it today').upper(), 'done on Saturday')
    day(10); check(title().startswith('Friday') and 'still open' in card(), 'Sunday: Friday is the last one open')
    day(11); check(title().startswith('Monday') and 'still open' not in card() and 'missed' not in card().lower() and 'TODAY' in card().upper(), 'the new week starts clean, on Monday')
    n = len(rows(pg, 'sessions'))
    # a missed workout added afterwards counts
    day(12); check('You missed Monday' in card(), 'Tuesday asks'); pg.goto(U + '/#/missed'); pg.get_by_role('button', name=re.compile('^Monday')).click(); pg.wait_for_url('**/#/log/**')
    x = pg.locator('section.exercise').first.locator('.set-grid:not(.head):not(.extra)').first; x.locator('input').nth(0).fill('20'); x.locator('input').nth(1).fill('9'); x.locator('.tick').click(); pg.get_by_role('button', name='Save').click(); pg.wait_for_url('**/#/summary/**')
    pg.goto(U + '/#/today'); pg.wait_for_timeout(300); check(title().startswith('Tuesday') and 'missed' not in card().lower(), 'adding it in History settles it')
    # days without weekday names carry on in order
    pg.goto(U + '/#/import'); pg.locator('textarea').fill('Push\nBench press 3x8\n\nPull\nLat pulldown 3x10'); pg.get_by_role('button', name='Read it').click(); pg.get_by_label('Plan name').fill('PP'); pg.get_by_role('button', name='Save plan').click(); pg.wait_for_url('**/#/plan/**')
    if pg.get_by_role('button', name=re.compile('active', re.I)).count(): pg.get_by_role('button', name=re.compile('active', re.I)).first.click()
    day(12, 20); check(title() == 'Push', 'a Push/Pull plan starts with Push'); log(); day(20); check(title() == 'Pull' and 'missed' not in card().lower(), 'eight days later it simply goes on with Pull')
    check(not errors, f'no page errors {errors}'); b.close()
print('E2E MISSED DAYS PASSED')
