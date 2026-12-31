"""Awkward moments in the new features.   python3 tests/e2e/hunt3.py   (build on :4184)"""
import datetime as dt, os, re, sys, tempfile
from playwright.sync_api import sync_playwright, expect
import os as _os, sys as _sys; _sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__))); import listview  # noqa: E402,F401
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from stage4 import FakeSupabase, SUPA  # noqa: E402
from five import rows, U  # noqa: E402
bad, errors = [], []
def probe(name, ok, detail=''):
    print(('  ok   ' if ok else '  BUG  ') + name + (f'  [{detail}]' if detail != '' else '')); ok or bad.append(name)
TODAY = dt.datetime.now(dt.timezone(dt.timedelta(hours=5, minutes=30))).date()
two = '(el) => { el.click(); el.click(); }'
with sync_playwright() as p:
    b = p.chromium.launch(); cloud = FakeSupabase()
    def phone(sb):
        c = b.new_context(viewport={'width': 390, 'height': 844}, service_workers='block', timezone_id='Asia/Colombo', reduced_motion='reduce', accept_downloads=True); c.route(f'{SUPA}/**', sb.handle)
        pg = c.new_page(); pg.set_default_timeout(8000); pg.on('pageerror', lambda e: errors.append(str(e))); pg.on('console', lambda m: m.type == 'error' and errors.append(m.text)); return pg
    def log(pg, ex, n, kg, reps):
        c = pg.get_by_role('region', name=ex, exact=True); c.get_by_label(re.compile(f'^Set {n} weight')).fill(str(kg)); c.get_by_label(f'Set {n} reps').fill(str(reps)); c.get_by_role('button', name=f'Mark set {n} done').click(); expect(c.get_by_role('button', name=re.compile(f'^Set {n} done'))).to_be_visible()
    def add(pg, q, name, how=None):
        pg.get_by_role('button', name='Add an exercise').click(); pg.get_by_label('Search exercises').fill(q); it = pg.get_by_role('listitem').filter(has_text=name).first
        it.evaluate(how) if how else it.click(); pg.wait_for_timeout(400)
    def sign_in(pg):
        pg.goto(U + '/#/account'); pg.get_by_label('Email').fill('me@example.com'); pg.get_by_role('button', name='Email me a code').click(); pg.get_by_label('Code').fill('123456'); pg.get_by_role('button', name=re.compile('^Sign in')).click(); expect(pg.get_by_role('button', name=re.compile('Sync now'))).to_be_visible(timeout=15000); pg.wait_for_timeout(2500)
    def sync(pg):
        pg.goto(U + '/#/account'); s = pg.get_by_role('button', name=re.compile('Sync now')); expect(s).to_be_enabled(timeout=30000); s.click(); pg.wait_for_timeout(500); expect(s).to_be_enabled(timeout=30000)
    a = phone(cloud)
    a.goto(U + '/#/starters/upper-lower-4'); a.get_by_role('button', name='Use this plan').click(); a.wait_for_url('**/#/plan/**')
    a.goto(U + '/#/today'); a.get_by_role('button', name='Start workout').click(); a.wait_for_url('**/#/log/**')
    add(a, 'leg press', 'Leg press', two); n = len([x for x in rows(a, 'sessionExercises') if x['name'] == 'Leg press']); probe('double-tapping an exercise adds it once', n == 1, n)
    log(a, 'Leg press', 1, 100, 10)
    # superset: moving one half moves both
    a.get_by_role('button', name='Options for EZ-bar curl').click(); a.get_by_role('button', name='Change the order').click(); a.get_by_role('dialog').get_by_role('button', name='Move up').click(); a.wait_for_timeout(300)
    o = a.locator('section.exercise h2').all_inner_texts(); i = o.index('EZ-bar curl'); probe('moving half a superset keeps the pair together', o[i + 1] == 'Rope triceps pushdown' and a.locator('section.superset').count() == 1, o)
    # skip with a set done, then finish
    log(a, 'Barbell row', 1, 60, 8); a.get_by_role('button', name='Options for Barbell row').click(); a.get_by_role('button', name='Skip it today').click(); expect(a.get_by_role('region', name='Barbell row', exact=True)).to_contain_text('1 set kept')
    # note typed, then the sheet closed by tapping outside
    a.get_by_role('button', name='Options for Lat pulldown').click(); a.get_by_role('dialog').get_by_role('button', name=re.compile('^Machine note')).click(); a.get_by_role('dialog').get_by_label('Machine note').fill('<b>pin 7</b> & “wide”'); a.locator('.sheet-backdrop').click(position={'x': 10, 'y': 10}); a.wait_for_timeout(300)
    probe('a note is kept when the sheet is closed by tapping outside, and shown as plain text', '<b>pin 7</b> & “wide”' in a.get_by_role('region', name='Lat pulldown', exact=True).inner_text())
    a.get_by_role('button', name='Options for Barbell bench press').click(); a.get_by_role('dialog').get_by_role('button', name=re.compile('^Rest')).click(); a.get_by_role('dialog').get_by_role('radio', name='1½ min').click(); a.keyboard.press('Escape'); a.get_by_role('button', name=re.compile("I don't know")).first.click()
    log(a, 'Barbell bench press', 1, 60, 8); a.wait_for_timeout(200); r = {x['key']: x['value'] for x in rows(a, 'meta')}.get('rest') or {}; probe('the rest time picked is used', r.get('totalS') == 90, r.get('totalS'))
    a.get_by_role('button', name='Finish').click(); a.wait_for_url('**/#/summary/**')
    expect(a.locator('#headline')).to_be_visible(); a.wait_for_timeout(300)
    probe('a skipped exercise with a set done still counts that set', '60 kg × 8' in a.locator('main').inner_text())
    before = len(rows(a, 'planVersions')); a.get_by_role('button', name='Add Leg press to the plan').evaluate(two); a.wait_for_timeout(700)
    ver = rows(a, 'planVersions'); last = max(ver, key=lambda v: v['versionNo'])['id']; days = [d['id'] for d in rows(a, 'planDays') if d['versionId'] == last]; n = len([e for e in rows(a, 'planExercises') if e['dayId'] in days and e['name'] == 'Leg press' and True]); probe('double-tapping Add puts it in the plan once', len(ver) == before + 1 and n == 2, (len(ver) - before, n))
    # undo from the plan's side: plan deleted before answering
    a.goto(U + '/#/today'); a.get_by_role('button', name='Start workout').click(); a.wait_for_url('**/#/log/**'); add(a, 'face pull', 'Face pull'); log(a, 'Face pull', 1, 20, 12); a.get_by_role('button', name='Finish').click(); a.wait_for_url('**/#/summary/**'); url = a.url
    a.goto(U + '/#/plans'); a.locator('[aria-label="Your plans"] a').first.click(); a.get_by_role('button', name='Delete this plan').click(); a.get_by_role('button', name=re.compile('^Delete')).last.click(); a.wait_for_timeout(400); a.goto(url); a.wait_for_timeout(500)
    if a.get_by_role('button', name='Add Face pull to the plan').count():
        a.get_by_role('button', name='Add Face pull to the plan').click(); a.wait_for_timeout(300)
    probe('a deleted plan gives a clear answer, not a crash', 'no longer exists' in a.locator('main').inner_text() or a.get_by_role('region', name='Added exercises').count() == 0)
    # our own spreadsheet back in: same phone nothing, new phone everything
    a.goto(U + '/#/account')
    with a.expect_download() as d: a.get_by_role('button', name=re.compile('Sets')).click()
    f = os.path.join(tempfile.mkdtemp(), 'sets.csv'); d.value.save_as(f)
    a.goto(U + '/#/bring'); a.locator('input[type=file]').set_input_files(f); a.wait_for_timeout(600); probe("the app's own spreadsheet adds nothing twice", 'Nothing new to add' in a.locator('main').inner_text())
    c = phone(FakeSupabase()); c.goto(U + '/#/bring'); c.locator('input[type=file]').set_input_files(f); c.get_by_role('button', name='Add 2 workouts').click(); expect(c.get_by_role('status')).to_contain_text('2 workouts added')
    done = lambda pg: sorted((round(x['loadKg'] or 0, 2), x['reps']) for x in rows(pg, 'sets') if x['completed']); probe('and brings every done set to a new phone', done(c) == done(a), (done(a), done(c)))
    # a big import while signed in, then a second phone
    L = ['Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps,Distance,Seconds,Notes,Workout Notes,RPE'] + [f'{TODAY - dt.timedelta(days=3 * k + 3)} 18:00:00,Old,1h,"Squat (Barbell)",{s},100,5,0,0,,,' for k in range(120) for s in (1, 2, 3)]
    f2 = os.path.join(tempfile.mkdtemp(), 's.csv'); open(f2, 'w').write('\n'.join(L)); sign_in(a); a.goto(U + '/#/bring'); a.locator('input[type=file]').set_input_files(f2); a.get_by_role('radio', name='lb').click(); a.get_by_role('button', name='Add 120 workouts').evaluate(two); expect(a.get_by_role('status')).to_contain_text('120 workouts added'); probe('double-tapping Add workouts adds them once', len(rows(a, 'sessions')) == 122, len(rows(a, 'sessions')))
    sync(a); e = phone(cloud); sign_in(e); sync(e); probe('imported workouts and machine notes reach a second phone', len(rows(e, 'sessions')) == 122 and 'pin 7' in str({x['key']: x['value'] for x in rows(e, 'meta')}.get('exerciseNotes')), len(rows(e, 'sessions')))
    a.goto(U + '/#/bring'); a.get_by_role('button', name='Undo').click(); a.get_by_role('button', name='Take them out').click(); a.wait_for_timeout(500); sync(a); sync(e); probe('undoing it on one phone takes it out on the other', len(rows(e, 'sessions')) == 2 and len([x for x in rows(e, 'sets') if x['id'].startswith('imp-')]) == 0, len(rows(e, 'sessions')))
    # missed workouts: double tap, the oldest date, and today with a workout already logged
    c.goto(U + '/#/missed'); c.get_by_role('button', name=re.compile('Something else')).evaluate(two); c.wait_for_url('**/#/log/**'); c.wait_for_timeout(300); probe('double-tapping starts one missed workout', len([s for s in rows(c, 'sessions') if s['status'] == 'late']) == 1)
    c.get_by_role('button', name='Save').click(); expect(c.get_by_text('No sets are ticked yet')).to_be_visible(); c.get_by_role('button', name='Discard workout').click(); c.wait_for_url('**/#/history'); probe('an empty one can be thrown away', len(rows(c, 'sessions')) == 2)
    c.goto(U + '/#/missed'); c.get_by_label('When was it?').fill(str(TODAY)); c.get_by_role('button', name=re.compile('Something else')).click(); c.wait_for_url('**/#/log/**'); add(c, 'leg press', 'Leg press'); log(c, 'Leg press', 1, 120, 5)
    c.goto(U + '/#/today'); probe('a missed workout in progress does not block today', 'Resume' not in c.locator('main').inner_text())
    c.goto(U + '/#/history'); c.get_by_role('link', name=re.compile('Finish adding')).click(); c.get_by_role('button', name='Save').click(); c.wait_for_url('**/#/summary/**'); t = c.locator('main').inner_text(); probe('its summary has no odd numbers', not re.search('NaN|undefined|null|Invalid', t), t[:80].replace('\n', ' '))
    c.get_by_role('button', name='Share this workout').is_visible()
    probe('no page errors', not errors, errors[:3]); b.close()
print(f'HUNT 3: {len(bad)} bugs', bad); sys.exit(1 if bad else 0)
