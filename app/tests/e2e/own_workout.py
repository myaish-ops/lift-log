"""A workout that isn't in the plan, and the same day twice in a week. python3 tests/e2e/own_workout.py [shots dir]   (build on :4184)"""
import os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright, expect
from fixtures import load_2027
U = 'http://localhost:4184'; SHOTS = sys.argv[1] if len(sys.argv) > 1 else None
if SHOTS: os.makedirs(SHOTS, exist_ok=True)
def check(ok, msg):
    if not ok: raise AssertionError(msg)
    print('ok', msg)
ALL = """() => new Promise((res) => { const q = indexedDB.open('liftlog'); q.onsuccess = () => { const d = q.result; const t = d.transaction(['sessions', 'sets', 'planExercises']); const o = {}; let n = 3; for (const k of ['sessions', 'sets', 'planExercises']) { const g = t.objectStore(k).getAll(); g.onsuccess = () => { o[k] = g.result; n -= 1; if (!n) { d.close(); res(o); } }; } }; })"""
with sync_playwright() as p:
    b = p.chromium.launch(); errors = []
    def page():
        c = b.new_context(viewport={'width': 390, 'height': 700}, has_touch=True, is_mobile=True, service_workers='block', timezone_id='Asia/Colombo'); g = c.new_page(); g.set_default_timeout(7000); g.on('pageerror', lambda e: errors.append(str(e))); return g
    pg = page(); shot = lambda n: (pg.wait_for_timeout(400), pg.screenshot(path=f'{SHOTS}/{n}.png')) if SHOTS else None
    def day(d): pg.clock.set_fixed_time(f'2027-01-{d:02d}T18:00:00+05:30'); pg.goto('about:blank'); pg.goto(U + '/#/today'); pg.locator('.hero-name').first.wait_for(); pg.wait_for_timeout(300)
    title = lambda: pg.locator('.hero-name').first.inner_text()
    B = lambda n, **k: pg.get_by_role('button', name=n, **k); cta = pg.locator('.focus-cta .btn-big')
    def add(text, name):
        d = pg.get_by_role('dialog', name='Add an exercise'); d.get_by_label('Search exercises').fill(text); d.get_by_role('listitem').filter(has_text=name).first.click(); expect(pg.get_by_role('region', name=name, exact=True)).to_be_visible()
    def one(reps='8', kg='60'):  # the planned workout, one set, finished
        pg.wait_for_url('**/#/log/**'); pg.wait_for_timeout(300); u = B(re.compile("I don't know")); (u.first.click() if u.count() else None); pg.get_by_label(re.compile('weight in')).fill(kg); pg.get_by_label(re.compile('Set . reps')).fill(reps); cta.click(); pg.wait_for_timeout(300); B(re.compile('^Options for')).click(); B('Finish workout').click(); pg.wait_for_url('**/#/summary/**')
    pg.clock.set_fixed_time('2027-01-04T18:00:00+05:30'); load_2027(pg, U); plan_before = pg.evaluate(ALL)['planExercises']
    for d in range(4, 9): day(d); (B(re.compile('^Go to')).click() if B(re.compile('^Go to')).count() else None); B('Start workout').click(); one()
    day(9); check('of 5 workouts' in pg.locator('main').inner_text(), 'Saturday, the week is done')
    expect(B('do something else')).to_be_visible(); B('Pick another day').click(); shot('1-pick'); pg.get_by_role('listitem').filter(has_text='Something else').click(); pg.wait_for_url('**/#/log/**'); expect(pg.get_by_role('region', name='What did you do')).to_be_visible(); shot('2-empty')
    pg.get_by_label('Name this workout').fill('Beach day'); expect(pg.locator('.logger-title .name')).to_have_text('Beach day'); check(True, 'an empty workout, with a name of its own')
    pg.get_by_role('region', name='What did you do').get_by_role('button', name='Add an exercise').click(); shot('3-picker'); add('football', 'Football'); expect(pg.locator('.pills .pill')).to_have_count(1); check(True, 'a match is one go, not three sets')
    pg.locator('.steppers input').first.fill('45'); cta.click(); expect(B('Add another exercise')).to_be_visible(); check(pg.get_by_role('timer').count() == 0 and pg.get_by_label(re.compile('weight in')).count() == 0, 'no weight to enter and no rest timer for a match'); shot('4-done'); check('Finish' in cta.inner_text(), 'finish, or add another')
    B('Add another exercise').click(); add('incline dumb', 'Incline dumbbell press'); pg.get_by_label(re.compile('weight in')).fill('20'); pg.get_by_label(re.compile('Set . reps')).fill('12'); pg.wait_for_timeout(650); cta.click(); expect(pg.get_by_role('timer')).to_have_count(1); check(True, 'lifts too, with the rest timer')
    B(re.compile('^Options for')).click(); B('Add an exercise').click(); d = pg.get_by_role('dialog', name='Add an exercise'); d.get_by_label('Search exercises').fill('Sandbag carry'); d.get_by_role('button', name=re.compile('Add "Sandbag carry" as your own')).click(); d.get_by_role('combobox').select_option('time'); d.get_by_role('button', name='Save exercise').click(); expect(pg.get_by_role('region', name='Sandbag carry', exact=True)).to_be_visible(); expect(pg.locator('.pills .pill')).to_have_count(1); pg.locator('.steppers input').first.fill('10'); pg.wait_for_timeout(650); cta.click(); check(True, 'and something the app has never heard of')
    pg.goto(U + '/#/today'); pg.wait_for_timeout(400); check(title() == 'Beach day', 'it can be left and resumed'); pg.get_by_role('link', name=re.compile('Resume')).click()
    B(re.compile('^Options for')).click(); B('Finish workout').click(); pg.wait_for_url('**/#/summary/**'); expect(pg.get_by_text('Beach day').first).to_be_visible(); t = pg.locator('main').inner_text(); check('45 min' in t and '20 kg' in t and 'to your plan' not in t, 'the summary has everything'); check('undefined' not in t and 'NaN' not in t, 'and reads well'); print('   ', [x for x in t.split('\n') if 'this week' in x]); shot('5-summary')
    pg.get_by_label('Name this workout').fill('Beach day 2'); pg.wait_for_timeout(300)
    day(9); t = pg.locator('.week-strip').inner_text(); check('6 workouts' in t, 'it counts in the week'); pg.goto(U + '/#/history'); expect(pg.get_by_text('Beach day 2').first).to_be_visible(); check(True, 'and is in History, under the new name')
    a = pg.evaluate(ALL); check(a['planExercises'] == plan_before, 'the plan is exactly as it was')
    day(11); check(title().startswith('Monday') and pg.locator('.hero-ask').count() == 0, 'next Monday is still Monday')
    # the same day twice: extra
    B('Start workout').click(); one(); day(12); B('Pick another day').click(); pg.get_by_role('listitem').filter(has_text='Monday').click(); B('Start workout').click(); ask = pg.get_by_role('alert'); expect(ask).to_contain_text("Monday's workout is already done this week"); shot('6-again'); check('#/today' in pg.url, 'asked before it starts')
    B('An extra', exact=True).click(); one(); check([s for s in pg.evaluate(ALL)['sessions'] if s['localDate'] == '2027-01-12'][0].get('extra') is True, 'kept as an extra')
    day(18); ttl = title(); check(ttl.startswith('Monday') and pg.locator('.hero-ask').count() == 0, f'so next Monday still has its workout ({ttl!r})')
    # and early
    B('Start workout').click(); one(); day(19); B('Pick another day').click(); pg.get_by_role('listitem').filter(has_text='Monday').click(); B('Start workout').click(); B("Next Monday's, early").click(); one(); day(25); check(not (title().startswith('Monday')), f'done early: next Monday goes on ({title()!r})')
    # the same question for an earlier day
    pg.goto(U + '/#/missed'); pg.get_by_label('When was it?').fill('2027-01-20'); pg.get_by_role('button', name=re.compile('^Monday')).click(); expect(pg.get_by_role('alert')).to_contain_text('already done this week'); B('An extra', exact=True).click(); pg.wait_for_url('**/#/log/**'); check(True, 'Missed workout asks too')
    # nobody needs a plan
    pg = page(); cta = pg.locator('.focus-cta .btn-big'); pg.goto(U + '/#/today'); B('Log a workout without a plan').click(); pg.wait_for_url('**/#/log/**'); pg.get_by_role('region', name='What did you do').get_by_role('button').click(); add('swim', 'Swimming'); pg.locator('.steppers input').first.fill('30'); cta.click(); pg.goto(U + '/#/today'); pg.wait_for_timeout(400); expect(pg.get_by_role('link', name=re.compile('Resume'))).to_be_visible(); pg.get_by_role('link', name=re.compile('Resume')).click(); pg.wait_for_timeout(700); cta.click(); pg.wait_for_url('**/#/summary/**'); expect(pg.get_by_text('30 min').first).to_be_visible(); check(True, 'works without any plan')
    check(not errors, f'no page errors {errors}'); b.close()
print('E2E OWN WORKOUT PASSED')
