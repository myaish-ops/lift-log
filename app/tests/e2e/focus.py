"""The Focus workout view, day-one Today and Settings. python3 tests/e2e/focus.py [shots dir]   (build on :4184)"""
import os, re, sys
from playwright.sync_api import sync_playwright, expect
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from fixtures import load_2027  # noqa: E402
U = 'http://localhost:4184'
SHOTS = sys.argv[1] if len(sys.argv) > 1 else None
if SHOTS: os.makedirs(SHOTS, exist_ok=True)
def check(ok, msg):
    if not ok: raise AssertionError(msg)
    print('ok', msg)
ROWS = """(t) => new Promise((res) => { const q = indexedDB.open('liftlog'); q.onsuccess = () => { const g = q.result.transaction(t).objectStore(t).getAll(); g.onsuccess = () => { res(g.result); q.result.close(); }; }; })"""
with sync_playwright() as p:
    b = p.chromium.launch(); c = b.new_context(viewport={'width': 390, 'height': 797}, has_touch=True, is_mobile=True, service_workers='block', timezone_id='Asia/Colombo'); pg = c.new_page(); pg.set_default_timeout(6000)
    errors = []; pg.on('pageerror', lambda e: errors.append(str(e)))
    rows = lambda t: pg.evaluate(ROWS, t)
    def shot(n, full=False):
        if SHOTS: pg.wait_for_timeout(500); pg.screenshot(path=f'{SHOTS}/{n}.png')
    def clock(d, h=18): pg.clock.set_fixed_time(f'2027-01-{d:02d}T{h:02d}:00:00+05:30')
    class Slow:
        # a person's pace: the app ignores a second tap within 0.6 s
        def __init__(self, loc): self.loc = loc
        def click(self): pg.wait_for_timeout(650); self.loc.click()
        def __getattr__(self, k): return getattr(self.loc, k)
    at_button = lambda n: pg.get_by_role('button', name=f'{n} done', exact=True)
    done = lambda n: Slow(at_button(n))
    feel = lambda f: pg.locator('.feel-row').get_by_role('button', name=f)
    menu = lambda: pg.get_by_role('button', name=re.compile('^Options for')).click()
    fits = lambda msg: check(pg.evaluate("() => { const m = document.querySelector('main'); return m.scrollHeight - m.clientHeight; }") <= 0, msg)
    kg = lambda: pg.get_by_label(re.compile(r'weight in')).input_value(); reps = lambda: pg.get_by_label(re.compile(r'Set \S+ reps')).input_value()
    def boxes(k, r, msg):
        expect(pg.get_by_label(re.compile(r'weight in'))).to_have_value(k); expect(pg.get_by_label(re.compile(r'Set \S+ reps'))).to_have_value(r); print('ok', msg)
    clock(4); load_2027(pg, U)
    check(pg.locator('.cheer').inner_text().startswith('First one'), 'a new person gets a first line'); shot('today-new')
    check(pg.locator('.hero-name').inner_text().split('\n')[-1] == 'Upper' and pg.locator('.day-body svg').count() == 2, 'Today: big name and the muscles'); fits('a new Today needs no scrolling') if pg.get_by_role('region', name='Getting started').count() == 0 else None
    pg.get_by_role('button', name='Start workout').click(); pg.wait_for_url('**/#/log/**')
    expect(pg.get_by_role('region', name='Incline dumbbell press', exact=True)).to_be_visible(); check(pg.locator('section.exercise').count() == 1, 'a new person starts in Focus, one exercise on screen')
    expect(pg.get_by_text('First time with this one')).to_be_visible(); check(reps() == '8' and kg() == '', 'first time: reps ready, weight empty'); shot('first')
    done('Set 1').click(); expect(pg.get_by_text('Add the weight first')).to_be_visible(); check(not [s for s in rows('sets') if s['completed']], 'no weight: it asks, and nothing is ticked')
    pg.get_by_label(re.compile('weight in')).fill('22.5'); pg.get_by_role('button', name='More weight').click(); boxes('25', '8', 'plus adds 2.5')
    pg.get_by_role('button', name='Less weight').click(); pg.get_by_role('button', name='One rep more').click(); boxes('22.5', '9', 'minus and rep buttons work')
    done('Set 1').click(); expect(at_button('Set 2')).to_be_visible(); s = [x for x in rows('sets') if x['completed']]; check([(x['loadKg'], x['reps']) for x in s] == [(22.5, 9)], 'the set is saved'); boxes('22.5', '8', 'set 2 starts from the weight just used')
    expect(pg.get_by_role('timer')).to_be_visible(); check(pg.get_by_role('timer').bounding_box()['height'] <= 50, 'the rest timer is a slim strip')
    feel('Easy').click(); expect(pg.get_by_text('Go up to 25 kg and aim for 8')).to_be_visible(); boxes('25', '8', 'Easy: more weight'); shot('feel')
    pg.get_by_role('button', name='Change', exact=True).click(); feel('Tough').click(); expect(pg.get_by_text('is plenty')).to_be_visible(); boxes('22.5', '8', 'Tough: stay, fewer reps')
    pg.get_by_role('button', name='Change', exact=True).click(); feel('Good').click(); expect(pg.get_by_text('Stay at 22.5 kg')).to_be_visible(); check(feel('Good').count() == 0, 'changing your mind works, and the question goes once answered')
    done('Set 2').click(); expect(at_button('Set 3')).to_be_visible(); done('Set 3').click(); nxt = pg.get_by_role('button', name=re.compile('^Next: Chest-supported row')); expect(nxt).to_be_visible(); check(feel('Easy').count() == 0, 'after the last set, no question')
    pg.get_by_role('button', name='Set 2 done. Tap to undo').click(); expect(at_button('Set 2')).to_be_visible(); done('Set 2').click(); expect(nxt).to_be_visible(); check(True, 'a set can be undone and redone')
    pg.wait_for_timeout(650); nxt.click(); expect(pg.get_by_role('region', name=re.compile('^Chest-supported row'))).to_be_visible(); check('2 of 9' in pg.locator('.focus-where').inner_text(), 'on to the next exercise')
    # leave and come back; switch views
    pg.goto(U + '/#/today'); pg.get_by_role('link', name=re.compile('Resume')).click(); expect(pg.get_by_text('2 of 9')).to_be_visible(); check(True, 'coming back opens the exercise you were on')
    menu(); pg.get_by_role('button', name='See the whole workout').click(); expect(pg.locator('section.exercise')).to_have_count(9); check(pg.locator('.set-grid.done').count() == 3, 'the list shows the same sets')
    pg.get_by_role('button', name='Show one exercise at a time').click(); expect(pg.locator('section.exercise')).to_have_count(1)
    # the whole workout, by the button alone
    def go_through(limit=400):
        for _ in range(limit):
            if '#/summary/' in pg.url: return
            cta = pg.locator('.focus-cta .btn-big'); t = cta.inner_text()
            w = pg.get_by_label(re.compile('weight in'))
            if t.endswith(' done') and w.count() and w.input_value() == '' and 'Set' in t: w.fill('30'); w.blur()
            cta.click(); pg.wait_for_timeout(330)
        pg.screenshot(path='/tmp/stuck.png'); raise AssertionError('stuck at ' + t + ' | ' + pg.locator('.focus-page').inner_text().replace(chr(10), ' / '))
    go_through(); expect(pg.locator('#headline')).to_be_visible(); s1 = [x for x in rows('sets') if x['kind'] == 'working']; check(len(s1) == 22 and all(x['completed'] for x in s1), f'all {len(s1)} sets done by tapping one button'); check(all(x['reps'] or x['durationS'] for x in s1), 'every set has its reps or time')
    # next Monday
    clock(11); pg.goto('about:blank'); pg.goto(U + '/#/today'); pg.get_by_role('button', name='Pick another day').click(); pg.get_by_role('listitem').filter(has_text='Monday').click(); shot('today'); fits('Today needs no scrolling'); check(pg.locator('.tobeat .list-row').first.is_visible() is False, 'what to beat is one line'); pg.locator('.tobeat summary').click(); expect(pg.locator('.tobeat .list-row').first).to_be_visible(); pg.get_by_role('button', name=re.compile('Start workout|Do it')).click(); pg.wait_for_url('**/#/log/**')
    expect(pg.get_by_text('Last time 22.5 kg × 9. Go for one more.')).to_be_visible(); boxes('22.5', '10', 'next week: last time, and one more'); shot('week2'); fits('Focus needs no scrolling'); check(pg.locator('.past').count() == 0, 'past workouts stay out of the way'); pg.locator('button.focus-sub').click(); expect(pg.get_by_text('Your heaviest here')).to_be_visible()
    check('would be your best yet' in pg.locator('.past').inner_text(), 'the chart says it would be a best'); pg.locator('button.focus-sub').click()
    done('Set 1').click(); expect(pg.get_by_text('New best: 22.5 kg × 10!')).to_be_visible(); fits('nor after a set'); box = pg.locator('.steppers').bounding_box(); bar = pg.locator('.focus-cta').bounding_box(); check(box['y'] + box['height'] <= bar['y'] + 1, 'the next set is not hidden under the button'); shot('best')
    pg.get_by_role('button', name='One rep less').click(); pg.get_by_role('button', name='One rep less').click(); want = reps(); done('Set 2').click(); expect(at_button('Set 3')).to_be_visible(); line = pg.locator('.did-line').inner_text(); check('last time' in line, f'then compares: {line!r}')
    n0 = sum(x['completed'] for x in rows('sets')); pg.wait_for_timeout(650); pg.locator('.focus-cta .btn-big').dblclick(); pg.wait_for_timeout(400); check(sum(x['completed'] for x in rows('sets')) == n0 + 1 and '1 of 9' in pg.locator('.focus-where').inner_text(), 'a double tap logs one set and stays put')
    pg.get_by_role('button', name='Set 3 done. Tap to undo').click(); expect(at_button('Set 3')).to_be_visible()
    # swipe
    pg.evaluate("""() => { const el = document.querySelector('.focus-page'); const t = (x) => new Touch({ identifier: 1, target: el, clientX: x, clientY: 300 }); el.dispatchEvent(new TouchEvent('touchstart', { touches: [t(300)], changedTouches: [t(300)], bubbles: true })); el.dispatchEvent(new TouchEvent('touchend', { touches: [], changedTouches: [t(120)], bubbles: true })); }"""); expect(pg.get_by_text('2 of 9')).to_be_visible(); check(True, 'a swipe goes to the next exercise')
    pg.get_by_role('button', name='Previous exercise').click(); expect(pg.get_by_text('1 of 9')).to_be_visible()
    # options, unit, extra sets
    pg.get_by_role('button', name=re.compile('Weights in kg. Switch')).click(); expect(pg.get_by_role('button', name=re.compile('Weights in lb. Switch'))).to_be_visible(); check(kg() not in ('', '22.5'), f'pounds: {kg()}'); a = float(kg()); pg.get_by_role('button', name='More weight').click(); check(float(kg()) > a and float(kg()) % 2.5 == 0, f'plus in pounds: {kg()}'); pg.get_by_role('button', name=re.compile('Weights in lb. Switch')).click()
    menu(); pg.get_by_role('button', name='Add a set').click(); pg.get_by_role('button', name=re.compile('^Warm-up set')).click(); expect(at_button('Warm-up')).to_be_visible(); pg.get_by_role('button', name='Remove this warm-up').click(); expect(at_button('Set 3')).to_be_visible(); check(True, 'warm-up sets can be added and removed')
    pg.get_by_role('button', name='Options for Incline dumbbell press').click(); pg.get_by_role('button', name='Skip it today').click(); expect(pg.get_by_text('Skipped today')).to_be_visible(); expect(pg.get_by_role('button', name=re.compile('^Next: '))).to_be_visible(); check(True, 'a skipped exercise offers the next one')
    menu(); pg.get_by_role('dialog').get_by_role('button', name='Finish workout').click(); pg.wait_for_url('**/#/summary/**')
    # superset and bodyweight, pyramid
    pg.goto(U + '/#/import'); pg.locator('textarea').fill('Day 1\nBarbell squat 10,8,6\nSuperset:\nPull ups 2x8\nDumbbell curl 2x10\n\nPlank 2x60 s'); pg.get_by_role('button', name='Read it').click(); pg.get_by_label('Plan name').fill('Mix'); pg.get_by_role('button', name='Save plan').click(); pg.wait_for_url('**/#/plan/**')
    m = pg.get_by_role('button', name=re.compile('active', re.I)); m.first.click() if m.count() else None
    pg.goto(U + '/#/today'); expect(pg.locator('.hero-name')).to_contain_text('Day 1'); pg.get_by_role('button', name='Start workout').click(); pg.wait_for_url('**/#/log/**')
    check(reps() == '10', 'a pyramid starts at its first step')
    unk = pg.get_by_role('button', name=re.compile("I don't know"))
    if unk.count(): unk.first.click()
    pg.get_by_label(re.compile('weight in')).fill('60'); done('Set 1').click(); expect(at_button('Set 2')).to_be_visible(); boxes('60', '8', 'next step'); check(feel('Easy').count() == 0, 'no feel question in a pyramid'); done('Set 2').click(); expect(at_button('Set 3')).to_be_visible(); done('Set 3').click()
    pg.wait_for_timeout(650); pg.get_by_role('button', name=re.compile('^Next: ')).click(); order = []
    for _ in range(4): expect(pg.locator('.steppers')).to_be_visible(); order.append(pg.locator('section.exercise h2').inner_text()); w = pg.get_by_label(re.compile('weight in')); (w.fill('10'), w.blur()) if 'curl' in order[-1] and w.input_value() == '' else None; pg.wait_for_timeout(650); pg.locator('.focus-cta .btn-big').click(); pg.wait_for_timeout(250)
    check(order[0] == order[2] and order[1] == order[3] and order[0] != order[1], f'a superset alternates: {order}')
    menu(); pg.get_by_role('dialog').get_by_role('button', name='Finish workout').click(); pg.wait_for_url('**/#/summary/**')
    # the line on Today: same all day, never twice in a month
    seen = {}
    for d in range(12, 31):
        clock(d); pg.goto('about:blank'); pg.goto(U + '/#/today'); expect(pg.locator('.hero-name')).to_be_visible(); pg.wait_for_timeout(120)
        if pg.locator('.cheer').count(): seen.setdefault(pg.locator('.cheer').inner_text(), []).append(d)
    check(seen and all(len(v) == 1 for v in seen.values()), f'motivating lines never repeat: {list(seen)}')
    # settings
    pg.get_by_role('link', name='Settings').click(); expect(pg.get_by_role('heading', name='Settings')).to_be_visible(); shot('settings'); check(pg.get_by_role('radio', name='Focus').get_attribute('aria-checked') == 'true', 'Settings shows the view'); pg.get_by_role('radio', name='List').click(); expect(pg.get_by_role('radio', name='List')).to_have_attribute('aria-checked', 'true')
    pg.get_by_role('link', name='Back', exact=True).click(); expect(pg.locator('.hero-name')).to_be_visible(); pg.goto(U + '/#/plans'); pg.get_by_role('link', name=re.compile('^Settings')).click(); expect(pg.get_by_role('heading', name='Settings')).to_be_visible(); check(True, 'Settings opens from Today and Plans')
    # the list invites you to try Focus, once
    cta = pg.get_by_role('region', name='New workout view'); pg.goto(U + '/#/today'); pg.get_by_role('button', name=re.compile('Start workout')).click(); pg.wait_for_url('**/#/log/**'); expect(pg.locator('.set-grid').first).to_be_visible()
    check(cta.count() == 0, 'no invite for someone who already used Focus')
    pg.evaluate("""() => new Promise((r) => { const q = indexedDB.open('liftlog'); q.onsuccess = () => { const t = q.result.transaction('meta', 'readwrite'); t.objectStore('meta').delete('focusHint'); t.oncomplete = () => { q.result.close(); r(); }; }; })"""); pg.reload()
    expect(cta).to_be_visible(); shot('invite'); cta.get_by_role('button', name='Try it').click(); expect(pg.locator('.steppers')).to_be_visible(); check(True, 'the invite opens Focus')
    check(not errors, f'no page errors {errors}'); b.close()
print('E2E FOCUS PASSED')
