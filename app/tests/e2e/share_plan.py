"""Sharing a plan from an iPhone: whatever the share sheet does with the message, the link stays in it.
python3 tests/e2e/share_plan.py   (build on :4184)"""
import os, re, sys
from playwright.sync_api import sync_playwright, expect
import os as _os, sys as _sys; _sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__))); import listview  # noqa: E402,F401
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from five import U, rows  # noqa: E402
from fixtures import load_2027  # noqa: E402
def check(ok, msg):
    if not ok: raise AssertionError(msg)
    print('ok', msg)
# The iPhone's share sheet: "Copy" keeps the text and drops a link given beside it.
SHEET = "navigator.share = async (d) => { window.__given = d; window.__copied = d.text ?? d.url; };"
with sync_playwright() as p:
    b = p.chromium.launch()
    def phone(init=SHEET):
        c = b.new_context(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True, service_workers='block', permissions=['clipboard-read', 'clipboard-write'])
        c.add_init_script(init); g = c.new_page(); g.set_default_timeout(8000); return c, g
    c, pg = phone(); load_2027(pg, U); pg.goto(U + '/#/plans'); pg.locator('[aria-label="Your plans"] .link-card').first.click()
    pg.get_by_role('button', name='Share this plan').click(); pg.wait_for_function('() => window.__copied')
    msg = pg.evaluate('() => window.__copied')
    check('/#/shared/' in msg and msg.startswith('My workout plan "2027 programme"'), f'the copied message holds the link ({len(msg)} characters)')
    pg.get_by_role('button', name='Copy link', exact=True).click(); expect(pg.get_by_text('Link copied')).to_be_visible()
    link = pg.evaluate('() => navigator.clipboard.readText()'); check(link in msg and link.startswith('http'), '"Copy link" copies just the link')
    boxes = [x.bounding_box() for x in pg.locator('.row-pair button').all()]; check(all(x['height'] <= 48 for x in boxes), 'both buttons fit on one line')
    for bad in ('My workout plan "2027 programme" on Lift Log:', 'https://lift-log-v2.netlify.app/'):
        pg.goto(U + '/#/import'); pg.locator('textarea').fill(bad); pg.get_by_role('button', name='Read it').click(); expect(pg.get_by_text("link is missing here")).to_be_visible(); pg.goto(U + '/#/today')
    check(True, 'pasting a message that lost its link says so')
    c.close()
    for what, pasted in (('the whole message', msg), ('just the link', link)):
        c, pg = phone(); pg.goto(U + '/#/import'); pg.locator('textarea').fill(pasted); pg.get_by_role('button', name='Read it').click()
        pg.get_by_role('button', name='Use this plan').click(); pg.wait_for_url('**/#/plan/**'); pg.wait_for_timeout(300)
        check((len(rows(pg, 'plans')), len(rows(pg, 'planDays')), len(rows(pg, 'planExercises'))) == (1, 5, 45), f'a friend pastes {what} into the app and gets all 5 days and 45 exercises'); c.close()
    c, pg = phone("navigator.share = async () => { throw new Error('not allowed'); };"); load_2027(pg, U); pg.goto(U + '/#/plans'); pg.locator('[aria-label="Your plans"] .link-card').first.click()
    pg.get_by_role('button', name='Share this plan').click(); expect(pg.get_by_text('Link copied')).to_be_visible(); check(True, 'if the share sheet fails, the link is copied instead'); c.close(); b.close()
print('E2E SHARE PLAN PASSED')
