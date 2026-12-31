"""Starter plans, workout options (add, move, skip, note, rest), missed workouts, history import, backup card, visit counter.

Run from app/ with the build on :4184:  python3 tests/e2e/batch3.py [screenshot dir]"""
import datetime as dt, json, mimetypes, os, re, subprocess, sys, tempfile
from playwright.sync_api import sync_playwright, expect
import os as _os, sys as _sys; _sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__))); import listview  # noqa: E402,F401
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from stage4 import FakeSupabase, SUPA  # noqa: E402
from five import open_page, rows, shot, errors, check, SHOTS, U  # noqa: E402

DIST = os.environ.get('LIFTLOG_DIST', '/tmp/newdist')
TODAY = dt.datetime.now(dt.timezone(dt.timedelta(hours=5, minutes=30))).date()
card = lambda pg, name: pg.get_by_role('region', name=name, exact=True)
meta = lambda pg: {r['key']: r['value'] for r in rows(pg, 'meta')}


def options(pg, name, *tap):
    card(pg, name).get_by_role('button', name=f'Options for {name}').click()
    d = pg.get_by_role('dialog', name=f'Options for {name}')
    for t in tap:
        d.get_by_role('button', name=t).click()
    return d


def log(pg, ex, n, kg, reps):
    c = card(pg, ex)
    c.get_by_label(re.compile(f'^Set {n} weight')).fill(str(kg)); c.get_by_label(f'Set {n} reps').fill(str(reps)); c.get_by_role('button', name=f'Mark set {n} done').click()
    expect(c.get_by_role('button', name=re.compile(f'^Set {n} done'))).to_be_visible()


def order(pg):
    pg.locator('section.exercise h2').first.wait_for()
    return pg.locator('section.exercise h2, section.skipped h2').all_inner_texts()

with sync_playwright() as p:
    b = p.chromium.launch()

    print('Starter plans')
    ctx, pg = open_page(b)
    pg.goto(U + '/#/today'); shot(pg, 'b-today-new')
    pg.get_by_role('link', name='See starter plans').click()
    expect(pg.get_by_role('region', name='Starter plans').get_by_role('link')).to_have_count(4)
    check(True, 'four starter plans to pick from'); shot(pg, 'b-starters')
    pg.get_by_role('link', name=re.compile('3-day full body')).click(); shot(pg, 'b-starter')
    use = pg.get_by_role('button', name='Use this plan'); use.evaluate('(el) => { el.click(); el.click(); }')
    pg.wait_for_url('**/#/plan/**'); pg.wait_for_timeout(300)
    check(len(rows(pg, 'plans')) == 1 and len(rows(pg, 'planExercises')) == 18, 'using one saves a single copy with every exercise')
    expect(pg.locator('main')).to_contain_text('Starter plan')

    print('Workout options')
    pg.goto(U + '/#/today'); pg.get_by_role('button', name='Start workout').click(); pg.wait_for_url('**/#/log/**')
    first = order(pg); check(first[0] == 'Goblet squat' and len(first) == 6, 'the first day has its six exercises')
    d = options(pg, 'Goblet squat'); shot(pg, 'b-options')
    d.get_by_role('button', name=re.compile('^Machine note')).click(); d.get_by_label('Machine note').fill('elbows inside knees'); d.get_by_role('button', name='Save note').click(); d.get_by_role('button', name=re.compile('^Rest')).click(); d.get_by_role('radio', name='3 min').click(); expect(d.get_by_role('button', name=re.compile('^Rest'))).to_contain_text('3 min'); d.get_by_role('button', name='Close').click()
    expect(card(pg, 'Goblet squat').get_by_role('button', name=re.compile('^Machine note'))).to_contain_text('elbows inside knees')
    log(pg, 'Goblet squat', 1, 20, 10)
    expect(pg.get_by_role('timer')).to_be_visible(); check(meta(pg)['rest']['totalS'] == 180, 'the machine note shows, and rest is the 3 minutes picked')
    options(pg, 'Goblet squat', 'Change the order', 'Move down'); pg.wait_for_timeout(200)
    check(order(pg)[:2] == [first[1], first[0]], 'move down swaps it with the next one')
    options(pg, first[1], 'Change the order', 'Do it last'); pg.wait_for_timeout(200)
    check(order(pg) == [first[0]] + first[2:] + [first[1]], '"Do it last" moves it to the end')
    before = pg.locator('.logger-title').inner_text()
    options(pg, 'Plank', 'Skip it today'); expect(card(pg, 'Plank')).to_contain_text('Skipped today')
    check('/16 sets' in before and '/14 sets' in pg.locator('.logger-title').inner_text(), 'a skipped exercise leaves the set count')
    shot(pg, 'b-log')
    pg.get_by_role('button', name='Bring back Plank').click(); expect(card(pg, 'Plank').get_by_role('button', name='Options for Plank')).to_be_visible(); options(pg, 'Plank', 'Skip it today')
    pg.get_by_role('button', name='Add an exercise').click(); pg.get_by_label('Search exercises').fill('hammer curl'); pg.get_by_role('listitem').filter(has_text='Hammer curl').first.click()
    expect(card(pg, 'Hammer curl')).to_be_visible(); check(order(pg)[-1] == 'Hammer curl', 'an extra exercise is added at the end')
    pg.get_by_role('button', name='Add an exercise').click(); pg.get_by_label('Search exercises').fill('face pull'); pg.get_by_role('listitem').filter(has_text='Face pull').first.click()
    options(pg, 'Face pull', 'Remove from this workout'); expect(card(pg, 'Face pull')).to_have_count(0); check(True, 'and can be removed again')
    log(pg, 'Hammer curl', 1, 12, 12); log(pg, 'Hammer curl', 2, 12, 10)
    options(pg, 'Hammer curl', 'Swap for another exercise'); pg.keyboard.press('Escape')
    pg.reload(); expect(card(pg, 'Hammer curl')).to_be_visible(); check(order(pg)[0] == 'Goblet squat', 'the order survives a reload')
    pg.get_by_role('button', name='Finish').click(); pg.wait_for_url('**/#/summary/**')
    ask = pg.get_by_role('region', name='Added exercises'); expect(ask).to_contain_text('Hammer curl'); shot(pg, 'b-summary')
    ask.get_by_role('button', name='Add Hammer curl to the plan').click(); expect(ask).to_contain_text('added to Full body A in your plan')
    pg.reload(); expect(pg.locator('#headline')).to_be_visible(); pg.wait_for_timeout(300); check(pg.get_by_role('region', name='Added exercises').count() == 0, 'asked once: yes puts it in the plan and the question goes')
    pg.goto(U + '/#/plans'); pg.locator('[aria-label="Your plans"] a').first.click()
    expect(pg.locator('main')).to_contain_text('Hammer curl'); expect(pg.locator('main')).to_contain_text('2 × 10–12'); check(True, 'the plan has it on that day, with the sets and reps done')
    pg.goto(U + '/#/today'); expect(pg.locator('.card-title.big')).to_have_text('Full body B'); check(True, 'the next day is still next')
    pg.get_by_role('button', name='Pick another day').click(); pg.get_by_role('listitem').filter(has_text='Full body A').click(); pg.get_by_role('button', name='Start workout').click(); pg.wait_for_url('**/#/log/**')
    expect(card(pg, 'Goblet squat').get_by_role('button', name=re.compile('^Machine note'))).to_contain_text('elbows inside knees'); check(True, 'the machine note is there next time')
    pg.get_by_role('button', name='Discard this workout').click(); pg.get_by_role('button', name='Discard', exact=True).click(); pg.wait_for_url('**/#/today')

    print('Missed workout')
    pg.goto(U + '/#/history'); pg.get_by_role('link', name='Missed workout').click(); shot(pg, 'b-missed')
    past = TODAY - dt.timedelta(days=5)
    box = pg.get_by_label('When was it?'); box.fill(str(TODAY + dt.timedelta(days=2))); pg.get_by_role('button', name=re.compile('Full body A')).click()
    expect(pg.get_by_text('Pick today or an earlier day')).to_be_visible(); check(True, 'a future date is refused')
    box.fill(str(past)); pg.get_by_role('button', name=re.compile('Full body A')).click(); pg.wait_for_url('**/#/log/**')
    expect(pg.locator('.logger-title')).to_contain_text('Missed, '); log(pg, 'Goblet squat', 1, 18, 10)
    check(pg.get_by_role('timer').count() == 0, 'no rest timer when adding a past workout'); shot(pg, 'b-late')
    pg.goto(U + '/#/history'); pg.get_by_role('link', name=re.compile('Finish adding')).click(); pg.wait_for_url('**/#/log/**')
    pg.get_by_role('button', name='Save').click(); pg.wait_for_url('**/#/summary/**')
    s = [x for x in rows(pg, 'sessions') if x['localDate'] == str(past)]
    check(len(s) == 1 and s[0]['status'] == 'completed' and s[0]['endedAt'] is None, 'it is saved on its own date')
    pg.goto(U + '/#/today'); expect(pg.locator('.card-title.big')).to_have_text('Full body B'); check(True, 'and does not change what comes next')
    pg.goto(U + '/#/exercise/k%3Agoblet-squat'); expect(pg.locator('.tile', has_text='Heaviest')).to_contain_text('20 kg')
    r = pg.get_by_role('region', name='Recent workouts').get_by_role('link').all_inner_texts(); check('20' in r[0] and '18' in r[1], 'charts and lists keep date order')
    pg.goto(U + '/#/missed'); pg.get_by_role('button', name=re.compile('Something else')).click(); pg.wait_for_url('**/#/log/**')
    pg.get_by_role('button', name='Add an exercise').click(); pg.get_by_label('Search exercises').fill('leg press'); pg.get_by_role('listitem').filter(has_text='Leg press').first.click(); log(pg, 'Leg press', 1, 100, 10)
    pg.get_by_role('button', name='Save').click(); pg.wait_for_url('**/#/summary/**'); check(pg.get_by_role('region', name='Added exercises').count() == 0, 'a workout with no plan works, and asks nothing about a plan')

    print('Backup card')
    pg.goto(U + '/#/today'); pg.locator('.hero-name').wait_for(); pg.wait_for_timeout(400); shut = pg.get_by_role('button', name='Close recap card'); shut.click() if shut.count() else None  # one reminder at a time
    nudge = pg.get_by_role('region', name='Backup reminder'); expect(nudge).to_contain_text('Your 3 workouts are only on this phone'); shot(pg, 'b-backup')
    nudge.get_by_role('button', name='Remind me next month').click(); expect(nudge).to_have_count(0); pg.reload(); expect(pg.get_by_role('button', name='Start workout')).to_be_visible(); pg.wait_for_timeout(300)
    check(nudge.count() == 0, 'shown after 3 workouts without an account, and stays closed')
    ctx.close()

    print('History from other apps')
    ctx, pg = open_page(b); tmp = tempfile.mkdtemp()
    lines = ['Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps,Distance,Seconds,Notes,Workout Notes,RPE']
    n_w = 300; d0 = TODAY - dt.timedelta(days=n_w * 2)
    for i in range(n_w):
        day = d0 + dt.timedelta(days=i * 2); kg = 60 + i * 0.1
        for ex, w in (('Bench Press (Barbell)', kg), ('Seated Leg Curl (Machine)', 40), ('Lateral Raise (Band)', 0), ('Pull Up', 0)):
            for s_ in ('W', '1', '2', '3'):
                lines.append(f'{day} 18:30:00,"Upper, A",1h 5m,"{ex}",{s_},{w:.1f},8,0,0,"","",')
        lines.append(f'{day} 18:30:00,"Upper, A",1h 5m,"Plank",1,0,0,0,60,"","",')
    f = os.path.join(tmp, 'strong.csv'); open(f, 'w').write('\n'.join(lines))
    pg.goto(U + '/#/history'); pg.get_by_role('link', name='From another app').click(); shot(pg, 'b-bring')
    pick = lambda path: pg.locator('input[type=file]').set_input_files(path)
    pick(f); found = pg.get_by_role('region', name='What we found'); expect(found).to_contain_text('300 workouts')
    expect(pg.get_by_role('button', name='Add 300 workouts')).to_be_disabled(); check(True, 'a Strong file: kg or lb is asked before anything is added')
    seg = pg.get_by_role('radiogroup', name=re.compile('kg or lb')); seg.get_by_role('radio', name='kg').click()
    m = pg.get_by_role('region', name='Check the exercises'); t = m.inner_text(); shot(pg, 'b-found')
    check('→ Barbell bench press' in t and '→ Seated leg curl' in t and 'Kept as your own exercise' in t, 'names are matched, unknown ones kept')
    t0 = dt.datetime.now(); pg.get_by_role('button', name='Add 300 workouts').click(); expect(pg.get_by_role('status').filter(has_text='300 workouts added')).to_be_visible(timeout=20000)
    print(f'     5,100 sets added in {(dt.datetime.now() - t0).total_seconds():.1f} s'); shot(pg, 'b-done')
    check(len(rows(pg, 'sessions')) == 300 and len(rows(pg, 'sets')) == 300 * 17, 'every workout and set is there')
    pick(f); expect(pg.get_by_text('Nothing new to add')).to_be_visible(); expect(pg.get_by_role('button', name=re.compile('^Add '))).to_be_disabled(); check(True, 'the same file again adds nothing twice')
    pg.get_by_role('button', name='Cancel').click()
    t0 = dt.datetime.now(); pg.goto(U + '/#/exercise/k%3Abarbell-bench-press'); expect(pg.locator('.tile', has_text='Workouts')).to_contain_text('300'); el = (dt.datetime.now() - t0).total_seconds(); check(el < 4, f'the bench press page with 300 workouts opens in {el:.1f} s')
    pg.goto(U + '/#/import'); pg.locator('textarea').fill('Day 1:\nBench press 3x8\nLat pulldown 3x10\nPull-ups 3x8'); pg.get_by_role('button', name='Read it').click(); pg.get_by_label('Plan name').fill('New'); pg.get_by_role('button', name='Save plan').click(); pg.wait_for_url('**/#/plan/**')
    pg.goto(U + '/#/today'); expect(pg.locator('main')).to_contain_text('Last: 89.9 × 8'); check(True, 'today knows what to beat from the old app')
    hevy = '"title","start_time","end_time","description","exercise_title","superset_id","exercise_notes","set_index","set_type","weight_lbs","reps","distance_miles","duration_seconds","rpe"\n' + f'"Legs","{d0.strftime("%-d %b %Y")}, 07:10","{d0.strftime("%-d %b %Y")}, 08:00","","Squat (Barbell)",,"",0,"normal",225,5,,,\n'
    f2 = os.path.join(tmp, 'hevy.csv'); open(f2, 'w').write(hevy); pg.goto(U + '/#/bring'); pick(f2)
    expect(found).to_contain_text('From Hevy'); pg.get_by_role('region', name='Check the exercises').get_by_role('button', name=re.compile('Squat')).click(); pg.get_by_label('Search exercises').fill('hack squat'); pg.get_by_role('listitem').filter(has_text='Hack squat').first.click(); expect(m).to_contain_text('→ Hack squat')
    pg.get_by_role('button', name='Add 1 workout').click(); expect(pg.get_by_role('status').filter(has_text='1 workout added')).to_be_visible()
    x = [e for e in rows(pg, 'sessionExercises') if e['name'] == 'Hack squat']; st = [z for z in rows(pg, 'sets') if x and z['sessionExerciseId'] == x[0]['id']]
    check(len(x) == 1 and abs(st[0]['loadKg'] - 102.058) < 0.01, 'a Hevy file in lb converts, and a corrected name is used')
    pg.get_by_role('region', name='Brought in before').get_by_role('button', name='Undo').first.click(); shot(pg, 'b-undo'); pg.get_by_role('button', name='Take it out').click(); pg.wait_for_timeout(400)
    check(len(rows(pg, 'sessions')) == 300, 'undo takes out only that import')
    for name, text, want in (('photo.png', 'x', 'Choose the .csv'), ('bad.csv', 'hello,world\n1,2', 'one row per set'), ('empty.csv', '', 'one row per set')):
        fp = os.path.join(tmp, name); open(fp, 'w').write(text); pick(fp); expect(pg.locator('.field-msg')).to_contain_text(want)
    check(True, 'wrong files get a clear message')
    fp = os.path.join(tmp, 'own.csv'); open(fp, 'w').write('Date;Exercise;Sets;Reps;Weight (kg)\n03/04/2026;Squat;3;5;"102,5"\n04/04/2026;Curl;2;10;12'); pick(fp)
    pg.get_by_role('radiogroup', name=re.compile('dates')).get_by_role('radio', name='Month/day/year').click(); pg.get_by_role('button', name='Add 2 workouts').click(); expect(pg.get_by_role('status').filter(has_text='2 workouts added')).to_be_visible()
    check(any(x['localDate'] == '2026-03-04' for x in rows(pg, 'sessions')), 'an own sheet asks how the dates are written')
    ctx.close()

    print('Visit counter')
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, service_workers='block', timezone_id='Asia/Colombo'); sent = []

    def site(route):
        path = route.request.url.split('netlify.app', 1)[1].split('?')[0].split('#')[0].lstrip('/') or 'index.html'
        fpath = os.path.join(DIST, path); route.fulfill(path=fpath, content_type=mimetypes.guess_type(fpath)[0] or 'application/octet-stream') if os.path.exists(fpath) else route.fulfill(status=404, body='')
    fake = FakeSupabase()

    def api(route):
        if 'count_visit' in route.request.url and route.request.method == 'POST':
            sent.append((route.request.post_data_json, dict(route.request.headers))); return route.fulfill(status=204, headers={'access-control-allow-origin': '*'}, body='')
        if 'count_visit' in route.request.url: return route.fulfill(status=200, headers={'access-control-allow-origin': '*', 'access-control-allow-headers': '*'}, body='')
        return fake.handle(route)
    ctx.route('https://lift-log-v2.netlify.app/**', site); ctx.route(f'{SUPA}/**', api)
    pg = ctx.new_page(); pg.on('pageerror', lambda e: errors.append(str(e))); M = 'https://lift-log-v2.netlify.app'
    pg.goto(M + '/#/today'); pg.wait_for_timeout(800); pg.reload(); pg.wait_for_timeout(800)
    ev = lambda: [x[0]['p_event'] for x in sent]
    check(sorted(ev()) == ['open', 'phone'], f'opening twice in a day counts once {ev()}')
    pg.goto(M + '/#/starters/dumbbells-3'); pg.get_by_role('button', name='Use this plan').click(); pg.wait_for_url('**/#/plan/**'); pg.wait_for_timeout(300)
    pg.goto(M + '/#/today'); pg.get_by_role('button', name='Start workout').click(); pg.wait_for_url('**/#/log/**'); log(pg, 'Goblet squat', 1, 10, 10); pg.get_by_role('button', name='Finish').click(); pg.wait_for_url('**/#/summary/**'); pg.wait_for_timeout(300)
    check(sorted(ev()) == ['first_plan', 'first_workout', 'open', 'phone', 'starter_use'], f'starting out is counted once {sorted(ev())}')
    check(all(set(x[0]) == {'p_site', 'p_event'} and x[0]['p_site'] == 'main' and 'authorization' not in x[1] for x in sent), 'only the site and one word are sent, no account')
    ctx.close()

    if SHOTS:
        ctx, pg = open_page(b, 320, 568)
        pg.goto(U + '/#/starters/ppl-upper-lower-5'); pg.get_by_role('button', name='Use this plan').click(); pg.wait_for_url('**/#/plan/**'); pg.goto(U + '/#/today'); pg.get_by_role('button', name='Start workout').click(); pg.wait_for_url('**/#/log/**')
        options(pg, 'Barbell bench press'); pg.wait_for_timeout(300); pg.screenshot(path=f'{SHOTS}/s-options.png'); pg.keyboard.press('Escape'); shot(pg, 's-log')
        pg.goto(U + '/#/history'); shot(pg, 's-history'); ctx.close()
    check(not errors, f'no page errors {errors[:3]}')
    b.close()
print('E2E BATCH 3 PASSED')
