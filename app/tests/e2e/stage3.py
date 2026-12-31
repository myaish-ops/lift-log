"""Stage 3 end-to-end: import by text and spreadsheet, edit with versions, supersets, swap, week start.

Run against a built preview:  LIFTLOG_URL=http://localhost:4173 python3 tests/e2e/stage3.py [path/to/plan.xlsx]
"""
import os
import sys

from playwright.sync_api import sync_playwright, expect
import os as _os, sys as _sys; _sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__))); import listview  # noqa: E402,F401

URL = os.environ.get('LIFTLOG_URL', 'http://localhost:4173')
XLSX = sys.argv[1] if len(sys.argv) > 1 else None

TEXT = """Push day
A1. Cable curl 3x10
A2. Rope triceps pushdown 3x12 rest 90 s
Bench press
Squat 10,8,8,6 add weight each set

Day 2:
Leg press 4 sets of 10
Plank 3x45 s"""

errors = []


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={'width': 390, 'height': 844}, timezone_id='Asia/Colombo', locale='en-GB')
        pg = ctx.new_page()
        pg.on('pageerror', lambda e: errors.append(f'pageerror: {e}'))
        pg.on('console', lambda m: m.type == 'error' and errors.append(m.text))

        pg.goto(f'{URL}/#/plans')
        expect(pg.get_by_text('No plans yet')).to_be_visible()

        # 1. Typed text → editor with one question.
        pg.get_by_role('link', name='Bring yours').click()
        pg.get_by_role('textbox', name='Your plan').fill('')
        pg.get_by_role('button', name='Read it').click()
        expect(pg.get_by_text('Type or paste your plan first')).to_be_visible()
        pg.get_by_role('textbox', name='Your plan').fill(TEXT)
        pg.get_by_role('button', name='Read it').click()
        expect(pg.get_by_role('heading', name='Check these')).to_be_visible()
        expect(pg.get_by_text('Bench press: add sets and reps, like 3x10.')).to_be_visible()
        print('typed import: question shown')

        # Saving with gaps lists them.
        pg.get_by_role('button', name='Save plan').click()
        expect(pg.get_by_role('heading', name='Before saving')).to_be_visible()
        expect(pg.get_by_text('Give the plan a name.')).to_be_visible()
        expect(pg.get_by_text('Bench press needs sets and reps.')).to_be_visible()

        # Light messages on a bad box, cleared when fixed.
        box = pg.get_by_label('Sets and reps for Bench press')
        box.fill('heavy')
        box.blur()
        expect(pg.get_by_text('Write it like 3x8-10, 3x30 s or 10,8,8,6')).to_be_visible()
        box.fill('3x5')
        box.blur()
        expect(pg.get_by_text('Write it like 3x8-10, 3x30 s or 10,8,8,6')).to_have_count(0)
        print('editor validation: message shown and cleared')

        # The draft survives a reload.
        pg.get_by_label('Plan name').fill('Typed plan')
        pg.wait_for_timeout(700)
        pg.reload()
        expect(pg.get_by_label('Plan name')).to_have_value('Typed plan')
        expect(pg.get_by_label('Sets and reps for Bench press')).to_have_value('3x5')
        print('draft kept across reload')

        pg.get_by_role('button', name='Done').click()
        pg.get_by_role('button', name='Save plan').click()
        expect(pg.get_by_text('Active plan')).to_be_visible()
        expect(pg.get_by_text('Version 1 · current')).to_be_visible()
        expect(pg.get_by_text('10 → 8 → 8 → 6')).to_be_visible()
        print('typed plan saved as version 1, active, with pyramid')

        # 2. Edit: add an exercise from the library, reorder, save as version 2.
        pg.get_by_role('link', name='Edit').click()
        day2 = pg.get_by_role('region', name='Day 2')
        day2.get_by_role('button', name='Add exercise').click()
        pg.get_by_label('Search exercises').fill('calf')
        pg.get_by_role('listitem').filter(has_text='Seated calf raise').click()
        day2.get_by_label('Sets and reps for Seated calf raise').fill('4x12-15')
        day2.get_by_label('Sets and reps for Seated calf raise').blur()
        day2.get_by_role('button', name='Move Seated calf raise up').click()
        names = day2.locator('.ed-name').all_inner_texts()
        assert [n.split('\n')[0] for n in names] == ['Leg press', 'Seated calf raise', 'Plank'], names
        pg.get_by_role('button', name='Save as new version').click()
        expect(pg.get_by_text('Version 2 · current')).to_be_visible()
        expect(pg.get_by_text('Version 1', exact=True)).to_be_visible()
        print('edit saved as version 2, version 1 kept')

        # 3. Spreadsheet import (the 2027 plan), then switch plans.
        if XLSX:
            pg.goto(f'{URL}/#/import')
            pg.get_by_role('tab', name='Spreadsheet').click()
            pg.locator('input[type=file]').set_input_files(XLSX)
            expect(pg.get_by_label('Plan name')).to_be_visible()
            expect(pg.get_by_role('heading', name='Check these')).to_have_count(0)
            count = pg.locator('.ed-ex').count()
            assert count == 45, count
            pg.get_by_label('Plan name').fill('2027 programme')
            pg.get_by_role('button', name='Save plan').click()
            expect(pg.get_by_text('Version 1 · current')).to_be_visible()
            pg.goto(f'{URL}/#/plans')
            expect(pg.locator('[aria-label="Your plans"] .link-card')).to_have_count(2)
            print('spreadsheet import: 45 exercises, no questions')
            # Switch back to the typed plan.
            pg.locator('[aria-label="Your plans"] .link-card').filter(has_text='Typed plan').click()
            pg.get_by_role('button', name='Use this plan').click()
            expect(pg.get_by_text('Active plan')).to_be_visible()

        # 4. Superset: no rest between the pair, rest after the second.
        pg.goto(f'{URL}/#/today')
        expect(pg.get_by_text('Push day')).to_be_visible()
        pg.get_by_role('button', name='Start workout').click()
        expect(pg.get_by_role('region', name='Superset A')).to_be_visible()
        curl = pg.get_by_role('region', name='Cable curl')
        curl.get_by_label('Set 1 weight in kilograms').fill('20')
        curl.get_by_label('Set 1 reps').fill('10')
        curl.get_by_label('Mark set 1 done').click()
        pg.wait_for_timeout(400)
        assert pg.get_by_role('timer').count() == 0, 'rest started inside a superset'
        push = pg.get_by_role('region', name='Rope triceps pushdown')
        push.get_by_label('Set 1 weight in kilograms').fill('25')
        push.get_by_label('Set 1 reps').fill('12')
        push.get_by_label('Mark set 1 done').click()
        expect(pg.get_by_role('timer')).to_be_visible()
        print('superset: rest only after the second exercise ->', pg.get_by_role('timer').inner_text().replace('\n', ' '))

        # Light validation in the logger.
        sq = pg.get_by_role('region', name='Squat')
        sq.get_by_label('Set 1 reps').fill('8.5')
        sq.get_by_label('Set 1 weight in kilograms').click()
        expect(sq.get_by_text('Reps must be a whole number')).to_be_visible()
        sq.get_by_label('Set 1 reps').fill('10')
        expect(sq.get_by_text('Reps must be a whole number')).to_have_count(0)
        expect(sq.get_by_text('Pyramid 10 → 8 → 8 → 6')).to_be_visible()

        # Swap Bench press for a dumbbell press, this workout only.
        pg.get_by_label('Options for Bench press').click(); pg.get_by_role('button', name='Swap for another exercise').click()
        pg.get_by_label('Search exercises').fill('dumbbell bench')
        pg.get_by_role('listitem').filter(has_text='Flat dumbbell bench press').click()
        expect(pg.get_by_text('Swapped from Bench press')).to_be_visible()
        pg.get_by_role('button', name='Finish').click()
        expect(pg.get_by_text('Workout complete')).to_be_visible()
        expect(pg.get_by_text('Flat dumbbell bench press')).to_be_visible()
        print('swap logged to the exercise done')

        # The plan itself still says Bench press.
        pg.goto(f'{URL}/#/plans')
        pg.locator('[aria-label="Your plans"] .link-card').filter(has_text='Typed plan').click()
        expect(pg.get_by_text('Bench press', exact=True)).to_be_visible()

        # 5. Week start.
        pg.goto(f'{URL}/#/settings')
        pg.get_by_label('Week starts on').select_option('Sunday')
        pg.goto(f'{URL}/#/today')
        first = pg.locator('.week-day').first.inner_text().strip()
        assert first == 'S', first
        print('week starts on Sunday')

        pg.screenshot(path='/tmp/s3-today.png')
        browser.close()

    print('console errors:', errors)
    assert not errors, errors
    print('E2E STAGE 3 PASSED')


if __name__ == '__main__':
    main()
