"""21 Dec changes: new lift names, re-matching old workouts, cardio not flagged as unknown,
"Same as…" searching the whole library, and the name on share pictures.

Run from app/ with the build served on :4184:  python3 tests/e2e/dec21.py
"""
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


def check(cond, msg):
    if not cond:
        raise AssertionError(msg)
    print('  ok -', msg)


# The 10-week backup, plus one workout with lifts named the way people type them.
tmp = tempfile.mkdtemp()
backup = os.path.join(tmp, 'backup.json')
subprocess.run(['node', 'tests/e2e/make_backup.mjs', backup], check=True, capture_output=True)
data = json.load(open(backup))
T = data['tables']
last = T['sessions'][-1]
T['sessions'].append({**last, 'id': 's-typed', 'dayName': 'Typed names', 'startedAt': last['startedAt'], 'endedAt': last['endedAt']})
typed = [
    ('Decline Press', 'weighted', {'loadKg': 60, 'reps': 8}),
    ('Single Arm Tricep Pushdown', 'weighted', {'loadKg': 15, 'reps': 12}),
    ('Shoulder Hammer Plus Standing Press', 'weighted', {'loadKg': 40, 'reps': 10}),
    ('Incline Treadmill Walk', 'time', {'durationS': 900}),
]
for i, (name, kind, values) in enumerate(typed):
    T['sessionExercises'].append({'id': f'e-typed-{i}', 'sessionId': 's-typed', 'position': i, 'name': name,
                                  'exerciseKey': name.lower(), 'libKey': None, 'kind': kind, 'target': None, 'group': None})
    T['sets'].append({'id': f'x-typed-{i}', 'sessionId': 's-typed', 'sessionExerciseId': f'e-typed-{i}', 'position': 0,
                      'kind': 'working', 'completed': True, 'loadKg': None, 'reps': None, 'durationS': None,
                      'distanceM': None, **values})
json.dump(data, open(backup, 'w'))

errors = []
with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, service_workers='block', timezone_id='Asia/Colombo',
                        accept_downloads=True)
    ctx.route(f'{SUPA}/**', FakeSupabase().handle)
    pg = ctx.new_page()
    pg.set_default_timeout(8000)
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.on('console', lambda m: m.type == 'error' and errors.append(m.text))

    pg.goto(U + '/#/account')
    pg.locator('input[type=file]').set_input_files(backup)
    pg.get_by_role('button', name='Restore', exact=True).click()
    expect(pg.get_by_text('Restored')).to_be_visible()

    # ---- New names match the library; cardio isn't "unknown"
    pg.goto(U + '/#/progress')
    expect(pg.get_by_role('heading', name='Your lifts')).to_be_visible()
    note = pg.get_by_text(re.compile('^Not counted')).inner_text()
    check('Shoulder Hammer Plus Standing Press' in note and 'Chest fly' in note, f'truly unknown lifts are listed ({note[:90]}…)')
    check('Incline Treadmill Walk' not in note, 'cardio (incline treadmill walk) is not listed as unknown')
    check('Decline Press' not in note and 'Single Arm Tricep Pushdown' not in note, '"Decline Press" and "Single Arm Tricep Pushdown" are recognised')
    lifts = pg.locator('a[href^="#/exercise/"]').all_inner_texts()
    check(any(t.startswith('Decline barbell press') or t.startswith('Decline Press') for t in lifts), 'Decline Press is listed as a lift')

    # ---- Workouts saved before the app learned a name are matched again once
    pg.evaluate("""() => new Promise((resolve, reject) => {
      const q = indexedDB.open('liftlog');
      q.onsuccess = () => {
        const tx = q.result.transaction(['sessionExercises', 'meta'], 'readwrite');
        const se = tx.objectStore('sessionExercises');
        const g = se.get('e-typed-1');
        g.onsuccess = () => { se.put({ ...g.result, historyKey: 'n:singlearmtriceppushdown' }); };
        tx.objectStore('meta').put({ key: 'libraryVersion', value: 'older' });
        tx.oncomplete = () => { q.result.close(); resolve(); };
        tx.onerror = () => reject(tx.error);
      };
    })""")
    pg.reload()
    pg.wait_for_timeout(800)
    got = pg.evaluate("""() => new Promise((resolve) => {
      const q = indexedDB.open('liftlog');
      q.onsuccess = () => {
        const tx = q.result.transaction(['sessionExercises', 'meta']);
        const a = tx.objectStore('sessionExercises').get('e-typed-1');
        const m = tx.objectStore('meta').get('libraryVersion');
        tx.oncomplete = () => { resolve([a.result.historyKey, m.result.value]); q.result.close(); };
      };
    })""")
    check(got[0] == 'k:triceps-pushdown', f'an old stored key is matched again on opening ({got[0]})')
    check(got[1] not in (None, 'older'), 'the library version is remembered, so this runs once')

    # ---- "Same as…" can pick any lift from the library
    pg.goto(U + '/#/progress')
    pg.get_by_role('link', name=re.compile('^Shoulder Hammer Plus Standing Press')).click()
    expect(pg.get_by_role('heading', name='Shoulder Hammer Plus Standing Press')).to_be_visible()
    pg.get_by_role('button', name='Same as…').click()
    check(pg.get_by_role('list', name='Your other lifts').is_visible(), 'your own lifts are still offered first')
    pg.get_by_role('button', name='Search all exercises').click()
    dlg = pg.get_by_role('dialog', name='Same as which lift?')
    expect(dlg).to_be_visible()
    check(dlg.get_by_role('button', name='Shoulders').is_visible(), 'the search can browse by muscle group')
    dlg.get_by_role('searchbox').fill('machine shoulder press')
    dlg.locator('.choice', has_text='Shoulder press machine').first.click()
    expect(pg.get_by_text('Combine "Shoulder Hammer Plus Standing Press" with "Shoulder press machine"?')).to_be_visible()
    pg.get_by_role('button', name='Combine').click()
    expect(pg.get_by_role('heading', name='Shoulder press machine')).to_be_visible()
    expect(pg.get_by_text('Also logged as: Shoulder Hammer Plus Standing Press.')).to_be_visible()
    check(True, 'combined with a library lift it was never logged as; the page takes the library name')
    check('FRONT DELTS' in pg.locator('main').inner_text().upper() or 'Front delts' in pg.locator('header').inner_text(), 'the page now knows its muscles')
    pg.goto(U + '/#/progress')
    note = pg.get_by_text(re.compile('^Not counted')).inner_text()
    check('Shoulder Hammer' not in note, 'it no longer shows as unknown')

    # Picking the lift it already is says so
    pg.get_by_role('link', name=re.compile('^Shoulder press machine')).click()
    pg.get_by_role('button', name='Same as…').click()
    pg.get_by_role('button', name='Search all exercises').click()
    dlg.get_by_role('searchbox').fill('shoulder press machine')
    dlg.locator('.choice', has_text='Shoulder press machine').first.click()
    expect(pg.get_by_text('is already Shoulder press machine')).to_be_visible()
    check(True, 'picking the same lift explains instead of combining')

    # ---- Name on share pictures: saved, kept after a reload
    pg.goto(U + '/#/settings')
    box = pg.get_by_label('Name on share pictures')
    box.fill('  @tester  ')
    box.press('Enter')
    pg.wait_for_timeout(300)
    pg.reload()
    expect(pg.get_by_label('Name on share pictures')).to_have_value('@tester')
    check(True, 'the name is saved (trimmed) and kept')
    pg.goto(U + '/#/progress')
    pg.get_by_role('link', name=re.compile('^Barbell bench press')).click()
    with pg.expect_download() as dl:
        pg.get_by_role('button', name='Share progress').click()
    path = os.path.join(tmp, 'card.png')
    dl.value.save_as(path)
    with open(path, 'rb') as f:
        head = f.read(24)
    check(int.from_bytes(head[16:20], 'big') == 1080 and int.from_bytes(head[20:24], 'big') == 1920, 'progress picture is still 1080 × 1920')

    check(not errors, f'no page errors {errors}')
    b.close()
print('E2E DEC21 PASSED')
