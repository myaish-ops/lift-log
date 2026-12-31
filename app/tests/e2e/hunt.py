"""Awkward situations: taps that don't close the keyboard, old browsers, backups, exports, linked lifts, back buttons.
Prints one line per probe. Run with the build on :4184."""
import json, os, re, sys, tempfile, datetime as dt
from playwright.sync_api import sync_playwright, expect
import os as _os, sys as _sys; _sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__))); import listview  # noqa: E402,F401
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import importlib.util
U = os.environ.get('LIFTLOG_URL', 'http://localhost:4184')
from stage4 import FakeSupabase, SUPA  # noqa: E402
bad = []; errors = []
def probe(name, ok, detail=''):
    print(('  ok   ' if ok else '  BUG  ') + name + (f'  [{detail}]' if detail != '' else ''))
    if not ok: bad.append(name)
def page(b, init=None, **kw):
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, service_workers='block', timezone_id='Asia/Colombo', reduced_motion='reduce', accept_downloads=True, permissions=['clipboard-read', 'clipboard-write'], **kw)
    ctx.route(f'{SUPA}/**', FakeSupabase().handle)
    if init: ctx.add_init_script(init)
    pg = ctx.new_page(); pg.set_default_timeout(6000)
    pg.on('pageerror', lambda e: errors.append(str(e))); pg.on('console', lambda m: m.type == 'error' and errors.append(m.text))
    return ctx, pg
def rows(pg, t):
    return pg.evaluate("""(t) => new Promise((res) => { const q = indexedDB.open('liftlog'); q.onsuccess = () => { const g = q.result.transaction(t).objectStore(t).getAll(); g.onsuccess = () => { res(g.result); q.result.close(); }; }; })""", t)
def plan(pg, text, name):
    pg.goto(U + '/#/import'); pg.locator('textarea').fill(text); pg.get_by_role('button', name='Read it').click()
    pg.get_by_label('Plan name').fill(name); pg.get_by_role('button', name='Save plan').click(); pg.wait_for_url('**/#/plan/**')
def start(pg):
    pg.goto(U + '/#/today'); pg.get_by_role('button', name='Start workout').click(); pg.wait_for_url('**/#/log/**')
# A tap that leaves the text box focused, as iPhones can do
tap = "(el) => el.click()"
with sync_playwright() as p:
    b = p.chromium.launch()
    ctx, pg = page(b)
    plan(pg, 'Day 1:\nBarbell bench press 2x8-10\nLat pulldown 2x10\nHammer row 2x10\nPlank 2x60 s', 'Hunt')
    start(pg)
    bench = pg.get_by_role('region', name='Barbell bench press'); pull = pg.get_by_role('region', name='Lat pulldown')
    w = pull.get_by_label('Set 1 weight in kilograms'); w.fill('55')
    pull.get_by_role('button', name=re.compile('Switch Lat')).evaluate(tap); pg.wait_for_timeout(400)
    v = pull.get_by_label('Set 1 weight in pounds').input_value()
    probe('switching unit while typing keeps the number typed', v == '121.3', v)
    pull.get_by_label('Set 2 weight in pounds').fill('abc'); pull.get_by_label('Set 2 weight in pounds').blur()
    pull.get_by_role('button', name=re.compile('Switch Lat')).click(); pg.wait_for_timeout(300)
    box = pull.get_by_label('Set 2 weight in kilograms')
    probe('no error left on an emptied box after switching', not (box.input_value() == '' and pull.locator('.set-msg.error').count()), box.input_value())
    pull.get_by_role('button', name=re.compile('Switch Lat')).click()
    # warm-ups while a weight is being typed
    bench.get_by_role('button', name=re.compile("I don't know")).click()
    w = bench.get_by_label('Set 1 weight in kilograms'); w.fill('60'); w.blur(); pg.wait_for_timeout(200)
    bench.get_by_label('Set 1 reps').fill('8')
    bench.get_by_role('button', name='Suggest warm-ups').evaluate(tap); pg.wait_for_timeout(400)
    probe('adding warm-ups keeps reps being typed', bench.get_by_label('Set 1 reps').input_value() == '8')
    bench.get_by_role('button', name='Warm-up', exact=True).click(); pg.wait_for_timeout(300)
    order = bench.locator('.set-grid:not(.head) .set-label').all_inner_texts()
    probe('a warm-up added by hand still sits above the working sets', [o[0] for o in order] == ['W'] * (len(order) - 2) + ['1', '2'], order)
    vals = bench.locator('.set-grid.extra input').evaluate_all('(e) => e.map((x) => x.value)')
    probe('and after the suggested ones', vals[-1] == '' and vals[0] == '20', vals)
    dbl = pg.evaluate("() => { const b = [...document.querySelectorAll('.warm-btn')]; return b.length; }")
    # double tap on Suggest
    pull.get_by_label('Set 1 reps').fill('10'); pull.get_by_label('Set 1 reps').blur(); pg.wait_for_timeout(200)
    sb = pull.get_by_role('button', name='Suggest warm-ups')
    if sb.count():
        sb.evaluate("(el) => { el.click(); el.click(); }"); pg.wait_for_timeout(500)
        probe('double-tapping Suggest adds one set of warm-ups', pull.locator('.set-grid.extra').count() == 2, pull.locator('.set-grid.extra').count())
    pull.get_by_role('button', name='Mark set 1 done').click()
    bench.get_by_role('button', name='Mark set 1 done').click()
    hr = pg.get_by_role('region', name='Hammer row')
    hr.get_by_role('button', name=re.compile('to lb')).click(); hr.get_by_label('Set 1 weight in pounds').fill('90'); hr.get_by_label('Set 1 reps').fill('10'); hr.get_by_role('button', name='Mark set 1 done').click()
    expect(hr.get_by_role('button', name=re.compile('Set 1 done'))).to_be_visible(); seen = hr.get_by_label('Set 1 weight in pounds').input_value()
    probe('a weight typed straight after switching is kept', seen == '90', seen)
    pg.reload(); expect(hr.get_by_label('Set 1 weight in pounds')).to_be_visible(); pg.wait_for_timeout(300)
    probe('per-exercise lb survives a reload, also for a lift the app does not know', hr.get_by_label('Set 1 weight in pounds').input_value() == '90')
    pg.get_by_role('button', name='Finish').click(); pg.wait_for_url('**/#/summary/**')
    # CSV
    pg.goto(U + '/#/account')
    with pg.expect_download() as d: pg.get_by_role('button', name=re.compile('spreadsheet|CSV', re.I)).first.click()
    csv = open(d.value.path(), encoding='utf-8-sig').read()
    wts = [r.split(',')[6] for r in csv.splitlines()[1:]]
    probe('spreadsheet weights have at most 2 decimals', all(len((x.split('.') + [''])[1]) <= 2 for x in wts), wts)
    # settings into a backup and back on a new phone
    pg.goto(U + '/#/settings'); pg.get_by_role('radio', name='Pounds (lb)').click()
    pg.get_by_role('button', name='2.5 lb', exact=True).click(); pg.wait_for_timeout(300)
    pg.goto(U + '/#/account')
    with pg.expect_download() as d: pg.get_by_role('button', name=re.compile('backup', re.I)).first.click()
    bk = os.path.join(tempfile.mkdtemp(), 'b.json'); d.value.save_as(bk)
    c2, p2 = page(b); p2.goto(U + '/#/account'); p2.locator('input[type=file]').set_input_files(bk)
    p2.get_by_role('button', name='Restore', exact=True).click(); expect(p2.get_by_text('Restored')).to_be_visible()
    p2.goto(U + '/#/settings'); expect(p2.get_by_role('radio', name='Pounds (lb)')).to_be_visible()
    probe('a restored backup brings back lb and the unticked plate', p2.get_by_role('radio', name='Pounds (lb)').get_attribute('aria-checked') == 'true' and p2.get_by_role('button', name='2.5 lb', exact=True).get_attribute('aria-pressed') == 'false')
    c2.close()
    # link a lb lift to another: unit follows
    pg.goto(U + '/#/recap/' + dt.datetime.now(dt.timezone(dt.timedelta(hours=5, minutes=30))).strftime('%Y-%m'))
    expect(pg.get_by_text('New bests')).to_be_visible()
    t = pg.locator('main').inner_text()
    probe('a first month with one workout has no odd recap text', not re.search('NaN|undefined|null|Infinity', t))
    for r in ['garbage', '2026-13', '%E0%A4%A']:
        pg.goto(U + '/#/recap/' + r); pg.wait_for_timeout(200)
        probe(f'recap address "{r}" does not crash', pg.locator('main').inner_text().strip() != '')
    # share link, then Back should not land on the shared plan and copy it twice
    pg.goto(U + '/#/plans'); pg.locator('[aria-label="Your plans"] .link-card').first.click()
    pg.get_by_role('button', name=re.compile('Copy (plan )?link')).click(); pg.wait_for_timeout(400)
    link = re.search(r'https?://\S+', pg.evaluate('() => navigator.clipboard.readText()')).group(0)
    ctx.close()
    ctx, pg = page(b); pg.goto(U + '/#/today'); pg.wait_for_timeout(200); pg.goto(link)
    use = pg.get_by_role('button', name='Use this plan'); expect(use).to_be_visible()
    use.evaluate("(el) => { el.click(); el.click(); }"); pg.wait_for_url('**/#/plan/**'); pg.wait_for_timeout(300)
    probe('double-tapping "Use this plan" makes one copy', len(rows(pg, 'plans')) == 1, len(rows(pg, 'plans')))
    pg.goto(link); expect(pg.locator('main')).to_be_visible(); pg.wait_for_timeout(400)
    if use.count(): use.click(); pg.wait_for_url('**/#/plan/**'); pg.wait_for_timeout(300)
    probe('opening the same link again does not add a second identical plan', len(rows(pg, 'plans')) == 1, len(rows(pg, 'plans')))
    ctx.close()
    # an older iPhone: no CompressionStream
    ctx, pg = page(b, init='delete window.CompressionStream; delete window.DecompressionStream;')
    plan(pg, 'Day 1:\nSquat 3x5\nBench press 3x8', 'Old phone')
    pg.get_by_role('button', name=re.compile('Copy (plan )?link')).click(); pg.wait_for_timeout(300)
    l2 = re.search(r'https?://\S+', pg.evaluate('() => navigator.clipboard.readText()')).group(0)
    ctx.close(); ctx, pg = page(b); pg.goto(l2); expect(pg.get_by_role('button', name='Use this plan')).to_be_visible()
    probe('a link made on an old iPhone opens', True); ctx.close()
    ctx, pg = page(b, init='delete window.DecompressionStream;'); pg.goto(link); pg.wait_for_timeout(500)
    probe('an old iPhone (before iOS 16.4) can open a normal link', pg.get_by_role('button', name='Use this plan').count() == 1, pg.locator('main').inner_text()[:90].replace('\n', ' ')); ctx.close()
    # typed plan with weights in lb
    ctx, pg = page(b)
    pg.goto(U + '/#/import'); pg.locator('textarea').fill('Day 1:\nBench press 3x8 135 lb\nSquat 3x5 @ 225 lbs\nRow 3x10 60kg'); pg.get_by_role('button', name='Read it').click(); pg.wait_for_timeout(500)
    print('       typed weights read as:', pg.locator('main').inner_text().replace('\n', ' | ')[:420]); ctx.close()
    probe('no page errors', not errors, errors[:3])
    b.close()
print(f'HUNT: {len(bad)} bugs', bad)
sys.exit(1 if bad else 0)
