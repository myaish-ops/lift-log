"""App updates: a new version waits during a workout and takes over once you leave it.

Builds two versions (B changes one visible word), serves A, starts a workout, swaps in B,
and checks the switch happens on leaving the workout, with nothing lost and offline still working.

Run from app/:  python3 tests/e2e/updates.py
"""
import glob
import sys
import os
import shutil
import subprocess
import tempfile
import time

from playwright.sync_api import sync_playwright
import os as _os, sys as _sys; _sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__))); import listview  # noqa: E402,F401
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from fixtures import load_2027

PORT = 4182
URL = f'http://localhost:{PORT}'
HERE = os.path.dirname(os.path.abspath(__file__))
APP = os.path.dirname(os.path.dirname(HERE))
TODAY = os.path.join(APP, 'src', 'screens', 'Today.jsx')


def build(out):
    subprocess.run(['npx', 'vite', 'build', '--outDir', out], cwd=APP, check=True, capture_output=True)


def copy_into(src, dst):
    for f in glob.glob(os.path.join(dst, '*')):
        shutil.rmtree(f) if os.path.isdir(f) else os.remove(f)
    for f in glob.glob(os.path.join(src, '*')):
        (shutil.copytree if os.path.isdir(f) else shutil.copy)(f, os.path.join(dst, os.path.basename(f)))
    # Python's file server answers "not modified" for files dated in the same second, so give every
    # release its own time (Netlify compares contents instead).
    copy_into.release = getattr(copy_into, 'release', 0) + 10
    when = time.time() - 10_000 + copy_into.release
    for root, _, files in os.walk(dst):
        for name in files:
            os.utime(os.path.join(root, name), (when, when))


def poll(pg, js, secs=20):
    end = time.time() + secs
    while time.time() < end:
        if pg.evaluate(js):
            return True
        pg.wait_for_timeout(300)
    return False


def bundle(pg):
    return pg.evaluate("() => [...document.scripts].map(s => s.src.split('/').pop()).find(n => n.startsWith('index-'))")


def main():
    tmp = tempfile.mkdtemp()
    a, b, served = (os.path.join(tmp, x) for x in ('a', 'b', 'served'))
    build(a)
    original = open(TODAY).read()
    try:
        open(TODAY, 'w').write(original.replace('>What to beat today<', '>What to beat today (B)<'))
        build(b)
    finally:
        open(TODAY, 'w').write(original)
    os.makedirs(served)
    copy_into(a, served)
    server = subprocess.Popen(['python3', '-m', 'http.server', str(PORT)], cwd=served, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    errors = []
    try:
        time.sleep(1)
        with sync_playwright() as p:
            browser = p.chromium.launch()
            ctx = browser.new_context(viewport={'width': 390, 'height': 844})
            pg = ctx.new_page()
            pg.on('pageerror', lambda e: errors.append(str(e)))
            pg.goto(f'{URL}/#/today')
            assert poll(pg, '() => navigator.serviceWorker.controller !== null'), 'first visit not offline-ready'
            load_2027(pg, URL)
            pg.get_by_role('button', name='Start workout').click()
            pg.get_by_label('Set 1 weight in kilograms').first.fill('22')
            pg.get_by_label('Set 1 reps').first.click()
            old = bundle(pg)

            copy_into(b, served)
            pg.evaluate('() => navigator.serviceWorker.getRegistration().then(r => r.update())')
            assert poll(pg, 'async () => !!(await navigator.serviceWorker.getRegistration()).waiting'), 'update not found'
            pg.wait_for_timeout(1500)
            assert bundle(pg) == old, 'switched during a workout'
            assert pg.get_by_label('Set 1 weight in kilograms').first.input_value() == '22'
            assert pg.locator('.update-pill').count() == 0, 'update pill showed during a workout'
            print('update waits during the workout, with no pill')

            pg.get_by_label('Back to Today').click()
            pg.wait_for_timeout(4000)
            assert bundle(pg) != old, 'did not switch after leaving the workout'
            assert pg.get_by_text('What to beat today (B)').count() == 1
            print('update applied on leaving the workout')

            pg.get_by_role('link', name='Resume workout').click()
            assert pg.get_by_label('Set 1 weight in kilograms').first.input_value() == '22'
            ctx.set_offline(True)
            pg.reload()
            pg.wait_for_timeout(1500)
            assert pg.get_by_label('Set 1 weight in kilograms').first.input_value() == '22'
            print('workout kept, offline still works')
            browser.close()
    finally:
        server.terminate()
        shutil.rmtree(tmp, ignore_errors=True)
    assert not errors, errors
    print('E2E UPDATES PASSED')


if __name__ == '__main__':
    main()
