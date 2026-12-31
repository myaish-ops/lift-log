"""History follows the lift, across an app update and a new plan with different spelling.

1. On the OLD build: log Incline dumbbell press 22 kg × 10, × 10 (2027 programme).
2. Swap in the NEW build at the same address (same phone storage) and reload: the database upgrades.
3. Delete the 2027 programme, type a new plan that writes the lift as "Incline dumbell presses" (typo + plural).
4. Today must show what to beat from step 1, and the logger must offer 22 kg from last time.

Usage: python3 tests/e2e/history.py /tmp/olddist /tmp/newdist
"""
import os, re, sys, shutil, threading, functools, http.server, socketserver
from playwright.sync_api import sync_playwright, expect
import os as _os, sys as _sys; _sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__))); import listview  # noqa: E402,F401

old_dir, new_dir = sys.argv[1], sys.argv[2]
serve_dir = {'path': old_dir}

class Handler(http.server.SimpleHTTPRequestHandler):
    def translate_path(self, path):
        rel = path.split('?', 1)[0].split('#', 1)[0].lstrip('/') or 'index.html'
        full = os.path.join(serve_dir['path'], rel)
        return full if os.path.exists(full) else os.path.join(serve_dir['path'], 'index.html')
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()
    def log_message(self, *a): pass

socketserver.ThreadingTCPServer.allow_reuse_address = True
srv = socketserver.ThreadingTCPServer(('127.0.0.1', 4196), Handler)
threading.Thread(target=srv.serve_forever, daemon=True).start()
U = 'http://localhost:4196'

def check(cond, msg):
    if not cond: raise AssertionError(msg)
    print('ok', msg)

errors = []
with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, service_workers='block', timezone_id='Asia/Colombo')
    pg = ctx.new_page(); pg.set_default_timeout(10000)
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.on('console', lambda m: m.type == 'error' and errors.append(m.text))

    # 1. old version: log a workout
    pg.goto(U + '/#/today')
    pg.get_by_role('button', name=re.compile('2027 programme')).click()
    pg.get_by_role('button', name='Start workout').click()
    card = pg.get_by_role('region', name='Incline dumbbell press')
    for i in (1, 2):
        card.get_by_label(f'Set {i} weight in kilograms').fill('22')
        card.get_by_label(f'Set {i} reps').fill('10')
        card.get_by_role('button', name=f'Mark set {i} done').click()
    pg.get_by_role('button', name='Finish').click()
    pg.get_by_role('button', name='Finish anyway').click() if pg.get_by_role('button', name='Finish anyway').count() else None
    expect(pg.get_by_role('heading', name='Workout complete')).to_be_visible()
    old_version = pg.evaluate("() => new Promise(r => { const q = indexedDB.open('liftlog'); q.onsuccess = () => { r(q.result.version); q.result.close(); }; })")
    print('   old database version', old_version)

    # 2. new version at the same address
    serve_dir['path'] = new_dir
    pg.goto(U + '/#/history'); pg.reload()
    expect(pg.get_by_text('Monday – Upper (upper chest + lats)')).to_be_visible()
    info = pg.evaluate("""() => new Promise(r => { const q = indexedDB.open('liftlog'); q.onsuccess = () => {
        const db = q.result; const t = db.transaction('sessionExercises').objectStore('sessionExercises');
        const all = t.getAll(); all.onsuccess = () => { r({ v: db.version, idx: [...t.indexNames], keys: all.result.filter(x => x.name === 'Incline dumbbell press').map(x => x.historyKey) }); db.close(); }; }; })""")
    print('   after update', info)
    check(info['v'] > old_version and 'historyKey' in info['idx'], 'database upgraded with history keys')
    check(info['keys'] == ['k:incline-dumbbell-press'], 'old workout got its history key')

    # 3. replace the plan with a typed one that spells the lift differently
    pg.goto(U + '/#/import')
    pg.get_by_role('textbox', name='Your plan').fill('Push day\nIncline dumbell presses 3x8-10\nDips 3x10')
    pg.get_by_role('button', name='Read it').click()
    pg.wait_for_function("() => location.hash === '#/edit/new'")
    expect(pg.locator('[aria-label="Check these"] .issues li').first).to_be_visible()
    notes = pg.locator('[aria-label="Check these"] .issues li').all_inner_texts()
    print('   editor notes:', notes)
    check(any('Spelling fixed: "Incline dumbell presses" is now Incline dumbbell press' in n for n in notes), 'editor says the spelling was fixed')
    pg.get_by_role('textbox', name='Plan name').fill('New push plan') if pg.get_by_role('textbox', name='Plan name').count() else None
    pg.get_by_role('button', name='Save plan').click()
    try:
        pg.wait_for_function("() => !location.hash.startsWith('#/edit')")
    except Exception:
        pg.screenshot(path='/tmp/history-save.png')
        print('   stuck on save:', pg.locator('main').inner_text()[:600].replace('\n', ' / '))
        raise
    print('   after save', pg.evaluate('location.hash'))
    # make it the active plan and delete the 2027 programme
    pg.goto(U + '/#/plans')
    cards = pg.locator('[aria-label="Your plans"] .link-card')
    old_card = cards.filter(has_text='2027 programme')
    old_card.click()
    pg.wait_for_function("() => location.hash.startsWith('#/plan/')")
    pg.get_by_role('button', name=re.compile('Delete')).first.click()
    pg.get_by_role('button', name=re.compile('Delete')).last.click()
    pg.wait_for_function("() => location.hash === '#/plans'")
    check(pg.locator('[aria-label="Your plans"] .link-card').filter(has_text='2027 programme').count() == 0, '2027 programme deleted')

    # 4. history is still there under the new spelling
    pg.goto(U + '/#/history')
    expect(pg.get_by_text('Monday – Upper (upper chest + lats)')).to_be_visible()
    check(True, 'past workout kept after deleting its plan')
    pg.goto(U + '/#/today')
    expect(pg.get_by_role('button', name='Start workout')).to_be_visible()
    pg.wait_for_timeout(500); pg.locator('.tobeat summary').click()
    body = pg.locator('main').inner_text()
    print('   today:', body[:900].replace('\n', ' / '))
    check('Incline dumbbell press' in body, 'Today shows the corrected name')
    check('22 × 10' in body or '22 kg' in body, 'Today shows last time (22 × 10) for the renamed lift')
    pg.get_by_role('button', name='Start workout').click()
    card = pg.get_by_role('region', name=re.compile('Incline'))
    ph = card.get_by_label('Set 1 weight in kilograms').get_attribute('placeholder')
    check(ph == '22', f'logger offers 22 kg from last time (placeholder {ph})')
    check(not errors, f'no errors {errors}')
    b.close()
srv.shutdown()
print('E2E HISTORY PASSED')
