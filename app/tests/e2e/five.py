"""Share a plan by link, pounds, your gym's plates, warm-up suggestions and the monthly recap.

Run from app/ with the build served on :4184:  python3 tests/e2e/five.py [screenshot dir]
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
errors = []


def check(cond, msg):
    if not cond:
        raise AssertionError(msg)
    print('  ok -', msg)


def open_page(b, w=390, h=844, touch=False):
    ctx = b.new_context(viewport={'width': w, 'height': h}, service_workers='block', timezone_id='Asia/Colombo', has_touch=touch,
                        permissions=['clipboard-read', 'clipboard-write'], device_scale_factor=2 if SHOTS else 1, reduced_motion='reduce', accept_downloads=True)
    ctx.route(f'{SUPA}/**', FakeSupabase().handle)
    pg = ctx.new_page()
    pg.set_default_timeout(8000)
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.on('console', lambda m: m.type == 'error' and errors.append(m.text))
    return ctx, pg


def shot(pg, name):
    if not SHOTS:
        return
    os.makedirs(SHOTS, exist_ok=True)
    size = pg.viewport_size
    h = pg.evaluate("() => document.querySelector('main').scrollHeight + 80")
    pg.set_viewport_size({'width': size['width'], 'height': max(size['height'], min(h, 5000))})
    pg.wait_for_timeout(250)
    pg.screenshot(path=f'{SHOTS}/{name}.png')
    pg.set_viewport_size(size)


def rows(pg, table):
    return pg.evaluate("""(t) => new Promise((res) => { const q = indexedDB.open('liftlog'); q.onsuccess = () => {
      const g = q.result.transaction(t).objectStore(t).getAll(); g.onsuccess = () => { res(g.result); q.result.close(); }; }; })""", table)


def download(pg, button, name):
    with pg.expect_download() as d:
        button.click()
    path = os.path.join(SHOTS or tempfile.mkdtemp(), name + '.png')
    os.makedirs(os.path.dirname(path), exist_ok=True)
    d.value.save_as(path)
    head = open(path, 'rb').read(24)
    check(head[1:4] == b'PNG' and int.from_bytes(head[16:20], 'big') == 1080 and int.from_bytes(head[20:24], 'big') == 1920, f'{name}: a 1080 × 1920 picture')


def seg(pg, group, label):
    pg.get_by_role('radiogroup', name=group).get_by_role('radio', name=label).click()


PLAN = """Monday Push:
Barbell bench press 3x8-10 rest 2 min
Dumbbell shoulder press 3x8-10
Cable fly 3x12 + Triceps pushdown 3x12
Lateral raise 4x15
Plank 3x60 s

Tuesday Pull:
Deadlift 4x5
Lat pulldown 3x10
Barbell row 3x8-10
Face pull 3x15
Barbell curl 3x10 + Hammer curl 3x12

Wednesday Legs:
Squat 4x6
Romanian deadlift 3x8
Leg press 3x12
Leg curl 3x12
Calf raise 4x15

Thursday Upper:
Incline dumbbell press 3x8-10
Pull-ups 3xAMRAP
Overhead press 3x6-8
Seated cable row 3x10

Friday Lower:
Front squat 3x6
Hip thrust 3x10
Leg extension 3x12
Seated calf raise 4x15"""

def main():
    with sync_playwright() as p:
        b = p.chromium.launch()

        # ================= 1. share a plan
        print('Share a plan')
        ctx, pg = open_page(b)
        pg.goto(U + '/#/import')
        pg.locator('textarea').fill(PLAN)
        pg.get_by_role('button', name='Read it').click()
        pg.get_by_label('Plan name').fill("Yaish's 5-day plan é 💪")
        pg.get_by_role('button', name='Save plan').click()
        expect(pg.get_by_text('Your plan is saved')).to_be_visible()
        pg.goto(U + '/#/plans')
        pg.locator('a.link-card', has_text='5-day plan').click()
        pg.get_by_role('button', name=re.compile('Copy (plan )?link')).click()
        pg.wait_for_timeout(500)
        clip = pg.evaluate('() => navigator.clipboard.readText()')
        link = re.search(r'https?://\S+', clip).group(0)
        print('     a 5-day, 24-exercise plan makes a link of', len(link), 'characters')
        check('/#/shared/' in link and len(link) < 2000, 'the link is short enough for any chat app')
        shot(pg, 'plan-share')
        mine = [(d['name'], d['position']) for d in rows(pg, 'planDays')]
        mine_ex = sorted((e['name'], e['sets'], json.dumps(e['target'], sort_keys=True), e.get('group')) for e in rows(pg, 'planExercises'))
        ctx.close()

        ctx, pg = open_page(b)
        pg.goto(link)
        expect(pg.get_by_role('button', name='Use this plan')).to_be_visible()
        expect(pg.locator('main')).to_contain_text("Yaish's 5-day plan é 💪")
        expect(pg.locator('main')).to_contain_text('Thursday Upper')
        check(len(rows(pg, 'plans')) == 0, 'a friend with no account sees the plan, and nothing is saved until they choose')
        shot(pg, 'shared-preview')
        pg.get_by_role('button', name='Use this plan').click()
        pg.wait_for_url('**/#/plan/**')
        theirs_ex = sorted((e['name'], e['sets'], json.dumps(e['target'], sort_keys=True), e.get('group')) for e in rows(pg, 'planExercises'))
        check(sorted((d['name'], d['position']) for d in rows(pg, 'planDays')) == sorted(mine) and theirs_ex == mine_ex, 'their copy matches exactly: days, exercises, sets, targets and supersets')
        pg.goto(U + '/#/today')
        expect(pg.get_by_role('button', name='Start workout')).to_be_visible()
        check(True, 'and they can start training straight away')
        pg.goto(U + '/#/import')
        pg.locator('textarea').fill(f'Hey try my plan {link} it is great')
        pg.get_by_role('button', name='Read it').click()
        pg.wait_for_url('**/#/shared/**')
        check(True, 'pasting a message with the link into the app opens the plan')
        pg.goto(link[:-40])
        expect(pg.locator('main')).to_contain_text(re.compile('cut short', re.I))
        check(pg.get_by_role('button', name='Use this plan').count() == 0, 'a cut-off link says so')
        ctx.close()

        # ================= 2–4. pounds, plates, warm-ups
        print('Pounds, plates and warm-ups')
        ctx, pg = open_page(b)
        pg.goto(U + '/#/import')
        pg.locator('textarea').fill('Day 1:\nBarbell bench press 2x8-10 rest 1 s\nDumbbell curl 2x8-10\nLat pulldown 2x10\nPull-ups 2x8')
        pg.get_by_role('button', name='Read it').click()
        pg.get_by_label('Plan name').fill('Units')
        pg.get_by_role('button', name='Save plan').click()
        expect(pg.get_by_text('Your plan is saved')).to_be_visible()

        def start():
            pg.goto(U + '/#/today')
            pg.get_by_role('button', name='Start workout').click()
            pg.wait_for_url('**/#/log/**')

        start()
        bench = pg.get_by_role('region', name='Barbell bench press')
        curl = pg.get_by_role('region', name='Dumbbell curl')
        pull = pg.get_by_role('region', name='Lat pulldown')
        bench.get_by_role('button', name=re.compile("I don't know")).click()
        check(bench.get_by_role('button', name='Suggest warm-ups').count() == 0, 'no warm-up button before a weight is known')
        w1 = bench.get_by_label('Set 1 weight in kilograms')
        w1.fill('80')
        bench.get_by_label('Set 1 reps').fill('10')
        pg.wait_for_timeout(300)
        btn = bench.get_by_role('button', name='Suggest warm-ups')
        expect(btn).to_contain_text('20, 40, 60 kg')
        shot(pg, 'log-kg')
        btn.click()
        expect(bench.locator('.set-grid.extra')).to_have_count(3)
        vals = bench.locator('.set-grid.extra input').evaluate_all('(els) => els.map((e) => e.value)')
        check(vals == ['20', '10', '40', '5', '60', '3'], 'warm-ups are filled in, lightest first: ' + ', '.join(vals))
        first = bench.locator('.set-grid:not(.head)').first
        check('W' in first.inner_text(), 'and sit above the working sets')
        check(btn.count() == 0, 'the button goes once they are added')
        shot(pg, 'log-warmups')
        bench.get_by_role('button', name='Remove warm-up set').last.click()
        expect(bench.locator('.set-grid.extra')).to_have_count(2)
        bench.locator('.set-grid.extra').first.locator('.tick').click()
        bench.get_by_role('button', name='Mark set 1 done').click()
        bench.get_by_label('Set 2 weight in kilograms').fill('80')
        bench.get_by_label('Set 2 reps').fill('10')
        bench.get_by_role('button', name='Mark set 2 done').click()

        # one exercise in lb, the rest in kg
        pull.get_by_role('button', name=re.compile('Switch Lat pulldown to lb')).click()
        expect(pull.get_by_label('Set 1 weight in pounds')).to_be_visible()
        expect(curl.get_by_label('Set 1 weight in kilograms, each dumbbell')).to_be_visible()
        check(True, 'one exercise can switch to lb while the others stay in kg')
        for n in (1, 2):
            pull.get_by_label(f'Set {n} weight in pounds').fill('120')
            pull.get_by_label(f'Set {n} reps').fill('10')
            pull.get_by_role('button', name=f'Mark set {n} done').click()
        curl.get_by_label('Set 1 weight in kilograms, each dumbbell').fill('12.5')
        curl.get_by_label('Set 1 reps').fill('10')
        curl.get_by_role('button', name='Mark set 1 done').click()
        pg.wait_for_timeout(300)
        s = [x for x in rows(pg, 'sets') if x['completed'] and x['kind'] == 'working']
        check(sorted(round(x['loadKg'], 3) for x in s) == [12.5, 54.431, 54.431, 80, 80], '120 lb is stored as 54.431 kg')
        shot(pg, 'log-mixed')
        pg.get_by_role('button', name='Finish').click()
        pg.wait_for_url('**/#/summary/**')
        against = pg.locator('main')
        expect(against).to_contain_text('120 lb × 10, 10')
        expect(against).to_contain_text('80 kg × 10, 10')
        expect(against).to_contain_text('plus 1 warm-up')
        expect(pg.get_by_role('region', name='Next time')).to_contain_text('Try 125 lb for 10+')
        expect(pg.get_by_role('region', name='Next time')).to_contain_text('Try 82.5 kg for 8+')
        check(True, 'the summary shows each lift in its own unit, and steps of 5 lb or 2.5 kg')
        shot(pg, 'done-mixed')

        # the whole app in lb
        pg.goto(U + '/#/settings')
        seg(pg, 'Weights in', 'Pounds (lb)')
        expect(pg.get_by_text('Bar weights (lb)')).to_be_visible()
        check(pg.get_by_label('Barbell weight', exact=True).input_value() == '45', 'the 20 kg bar reads as a 45 lb bar')
        lbs = pg.get_by_role('group', name='Plates in lb')
        check(lbs.get_by_role('button', pressed=True).count() == 6, 'the usual six lb plates start ticked')
        lbs.get_by_role('button', name='2.5 lb', exact=True).click()
        expect(lbs.get_by_role('button', name='2.5 lb', exact=True)).to_have_attribute('aria-pressed', 'false')
        shot(pg, 'settings-lb')
        pg.goto(U + '/#/today')
        expect(pg.locator('main')).to_contain_text('Last: 176.4 × 10')
        expect(pg.locator('main')).to_contain_text('Try 180 lb for 8+')
        check(True, 'Today shows old workouts in lb: 80 kg is 176.4 lb')
        before = {x['id']: x['loadKg'] for x in rows(pg, 'sets')}
        start()
        w1 = bench.get_by_label('Set 1 weight in pounds')
        check(w1.get_attribute('placeholder') == '176.4', 'the grey hint is in lb')
        bench.get_by_role('button', name='Repeat').click()
        expect(w1).to_have_value('176.4')
        bench.get_by_role('button', name='Mark set 1 done').click()
        pg.wait_for_timeout(300)
        done = [x for x in rows(pg, 'sets') if x['completed'] and x['id'] not in before]
        check(done[0]['loadKg'] == 80, 'repeating last time keeps exactly 80 kg, with no rounding drift')
        w2 = bench.get_by_label('Set 2 weight in pounds')
        w2.fill('187.5')
        w2.blur()
        expect(bench.locator('.nearest')).to_have_text("Your plates can't make 187.5. Closest: 185 or 195 lb.")
        check(True, 'without 2.5 lb plates: closest is 185 or 195 lb')
        shot(pg, 'log-lb')
        w2.fill('225')
        w2.blur()
        expect(bench.locator('.plates')).to_contain_text('Each side: 45 + 45')
        expect(bench.locator('.plates')).to_contain_text('225 lb on a 45 lb bar')
        check(True, '225 lb is 45 + 45 on each side')
        w2.fill('abc')
        w2.blur()
        expect(bench.locator('.set-msg.error')).to_be_visible()
        w2.fill('225')
        bench.get_by_label('Set 2 reps').fill('3')
        bench.get_by_role('button', name='Mark set 2 done').click()
        # back to kg in the middle of a workout
        bench.get_by_role('button', name=re.compile('Switch Barbell bench press to kg')).click()
        expect(bench.get_by_label('Set 2 weight in kilograms')).to_have_value('102.06')
        check(True, 'switching a lift mid-workout converts what is already logged')
        bench.get_by_role('button', name=re.compile('Switch Barbell bench press to lb')).click()
        expect(bench.get_by_label('Set 2 weight in pounds')).to_have_value('225')
        pg.get_by_role('button', name='Finish').click()
        pg.wait_for_url('**/#/summary/**')
        expect(pg.locator('main')).to_contain_text(re.compile(r'was 176\.4 lb'))
        shot(pg, 'done-lb')
        download(pg, pg.get_by_role('button', name='Share this workout'), 'card-workout-lb')
        pg.goto(U + '/#/progress')
        vol = pg.locator('.tile', has_text='Volume')
        expect(vol).to_contain_text('lb')
        pg.get_by_role('button', name='Add your weight').click()
        pg.get_by_label('Weight (lb)').fill('160.5')
        pg.get_by_role('button', name='Save weight').click()
        expect(pg.get_by_role('region', name='Body weight')).to_contain_text('160.5 lb')
        check(True, 'progress and body weight are in lb')
        shot(pg, 'progress-lb')
        pg.locator('a.link-row', has_text='Barbell bench press').first.click()
        expect(pg.locator('main')).to_contain_text('225')
        seg(pg, 'Weights in', 'kg')
        expect(pg.locator('.tile', has_text='Heaviest set')).to_contain_text('102.06 kg')
        seg(pg, 'Weights in', 'lb')
        expect(pg.locator('.tile', has_text='Heaviest set')).to_contain_text('225 lb')
        check(True, "the lift's own page can switch too")
        shot(pg, 'exercise-lb')
        pg.goto(U + '/#/settings')
        seg(pg, 'Weights in', 'Kilograms (kg)')
        expect(pg.get_by_label('Barbell weight', exact=True)).to_have_value('20')
        now = {x['id']: x['loadKg'] for x in rows(pg, 'sets')}
        check(all(now[k] == v for k, v in before.items()), 'switching back and forth changed no saved weight')
        ctx.close()

        # ================= 5. monthly recap
        print('Monthly recap')
        tmp = tempfile.mkdtemp()
        backup = os.path.join(tmp, 'backup.json')
        subprocess.run(['node', 'tests/e2e/make_backup.mjs', backup], check=True, capture_output=True)
        today = dt.datetime.now(dt.timezone(dt.timedelta(hours=5, minutes=30))).date() - dt.timedelta(days=7)  # a month that has workouts, even on the 1st
        this = today.strftime('%Y-%m')
        nxt = (today.replace(day=1) + dt.timedelta(days=32)).replace(day=1)

        def restore(pg):
            pg.goto(U + '/#/account')
            pg.locator('input[type=file]').set_input_files(backup)
            pg.get_by_role('button', name='Restore', exact=True).click()
            expect(pg.get_by_text('Restored')).to_be_visible()

        ctx, pg = open_page(b)
        pg.clock.set_fixed_time(dt.datetime(nxt.year, nxt.month, 2, 6, 0, tzinfo=dt.timezone.utc))
        restore(pg)
        pg.goto(U + '/#/import')
        pg.locator('textarea').fill('Day 1:\nSquat 3x5')
        pg.get_by_role('button', name='Read it').click()
        pg.get_by_label('Plan name').fill('P')
        pg.get_by_role('button', name='Save plan').click()
        pg.wait_for_url('**/#/plan/**')
        pg.goto(U + '/#/today')
        card = pg.get_by_role('region', name='Monthly recap')
        expect(card).to_contain_text(f'Your {today.strftime("%B")} recap is ready')
        check(True, "on the 2nd of the month, Today offers last month's recap")
        shot(pg, 'today-recap')
        card.get_by_role('link').click()
        expect(pg.get_by_role('heading', level=1)).to_have_text(today.strftime('%B'))
        want = len([s for s in json.load(open(backup))['tables']['sessions'] if s['localDate'].startswith(this)])
        check(pg.locator('.tile', has_text='Workouts').locator('.tile-num').inner_text() == str(want), f'it counts the month: {want} workouts')
        expect(pg.get_by_role('heading', name='Most improved')).to_be_visible()
        shot(pg, 'recap')
        download(pg, pg.get_by_role('button', name='Share this recap'), 'card-recap')
        pg.goto(U + '/#/today')
        expect(pg.get_by_role('button', name='Start workout')).to_be_visible()
        check(card.count() == 0, 'once opened, the card goes')
        pg.goto(U + '/#/progress')
        pg.get_by_role('link', name=re.compile('Monthly recap')).click()
        pg.locator('.recap-nav a').first.click()
        expect(pg.locator('.recap-nav a')).to_have_count(2)
        check(True, 'earlier months open from the recap')
        pg.goto(U + '/#/recap/2020-01')
        expect(pg.get_by_text('No finished workouts in that month')).to_be_visible()
        ctx.close()

        ctx, pg = open_page(b)
        pg.clock.set_fixed_time(dt.datetime(nxt.year, nxt.month, 9, 6, 0, tzinfo=dt.timezone.utc))
        restore(pg)
        pg.goto(U + '/#/today')
        expect(pg.get_by_role('heading', level=1)).to_have_text('Today')
        pg.wait_for_timeout(400)
        check(pg.get_by_role('region', name='Monthly recap').count() == 0, 'after the first week, no card')
        ctx.close()

        if SHOTS:  # smallest phone, for the eye
            ctx, pg = open_page(b, 320, 568)
            restore(pg)
            pg.goto(U + '/#/settings')
            seg(pg, 'Weights in', 'Pounds (lb)')
            shot(pg, 's-settings')
            pg.goto(U + f'/#/recap/{this}')
            expect(pg.get_by_role('heading', level=1)).to_contain_text(today.strftime('%B'))
            shot(pg, 's-recap')
            ctx.close()

        check(not errors, f'no page errors {errors}')
        b.close()
    print('E2E FIVE PASSED')


if __name__ == '__main__':
    main()
