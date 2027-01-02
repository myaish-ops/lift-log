"""Finish tapped at the same moment as the last tick: the set counts, and no rest timer is left behind.
python3 tests/e2e/finish_race.py   (build on :4184)"""
import os, sys
from playwright.sync_api import sync_playwright, expect
import os as _os, sys as _sys; _sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__))); from fixtures import start  # noqa: E402
import os as _os, sys as _sys; _sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__))); import listview  # noqa: E402,F401
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from five import U, rows  # noqa: E402
from fixtures import load_2027  # noqa: E402
with sync_playwright() as p:
    b = p.chromium.launch(); c = b.new_context(viewport={'width': 390, 'height': 844}, service_workers='block'); pg = c.new_page(); pg.set_default_timeout(6000); load_2027(pg, U)
    for i in range(10):
        pg.goto(U + '/#/today'); start(pg); pg.wait_for_url('**/#/log/**')
        ex = pg.locator('section.exercise').first; box = ex.locator('.set-grid:not(.head):not(.extra)').first.locator('input'); box.nth(0).fill('20'); box.nth(1).fill('10')
        pg.evaluate("() => { document.querySelector('section.exercise .tick').click(); document.querySelector('.logger-head .btn-light').click(); }")
        pg.wait_for_url('**/#/summary/**'); pg.wait_for_timeout(250)
        assert not [m for m in rows(pg, 'meta') if m['key'] == 'rest' and m['value']], 'a rest timer was left running'
    done = [s for s in rows(pg, 'sessions') if s['status'] == 'completed']; ticked = [s for s in rows(pg, 'sets') if s['completed']]
    assert len(done) == 10 and len(ticked) == 10, (len(done), len(ticked)); print('ok ten workouts finished in the same instant as the tick, each set saved, no timer left')
    pg.goto(U + '/#/today'); start(pg); pg.wait_for_url('**/#/log/**'); pg.locator('section.exercise').first.wait_for(); pg.get_by_role('button', name='Finish').click()
    expect(pg.get_by_text('No sets are ticked yet')).to_be_visible(); print('ok with nothing ticked it still asks first'); b.close()
print('E2E FINISH RACE PASSED')
