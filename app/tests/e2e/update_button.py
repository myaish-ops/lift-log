"""Settings "Check for updates" and the "New version ready" pill.

Builds two versions (B has another version number), serves A, then swaps in B and checks:
1. Check for updates on the latest version says so.
2. With B on the server, the pill shows on Today and Update switches to B.
3. With A back on the server, Check for updates in Settings switches straight to it.
4. Offline, the check says you are offline.

Run from app/:  python3 tests/e2e/update_button.py
"""
import json
import os
import subprocess
import sys
import tempfile

from playwright.sync_api import sync_playwright, expect
import os as _os, sys as _sys; _sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__))); import listview  # noqa: E402,F401
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from updates import build, copy_into, poll  # noqa: E402

PORT = 4187
URL = f'http://localhost:{PORT}'
APP = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
PKG = os.path.join(APP, 'package.json')


def check(ok, msg):
    if not ok:
        raise AssertionError(msg)
    print('  ok -', msg)


def version_text(pg):
    return pg.locator('.app-version p').first.inner_text()


def main():
    tmp = tempfile.mkdtemp()
    a, b, served = (os.path.join(tmp, x) for x in ('a', 'b', 'served'))
    build(a)
    original = open(PKG).read()
    try:
        pkg = json.loads(original)
        pkg['version'] = '9.9.9-b'
        open(PKG, 'w').write(json.dumps(pkg, indent=2) + '\n')
        build(b)
    finally:
        open(PKG, 'w').write(original)
    a_version = json.loads(original)['version']
    os.makedirs(served)
    copy_into(a, served)
    server = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT)], cwd=served,
                              stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch()
            ctx = browser.new_context(viewport={'width': 390, 'height': 844})
            pg = ctx.new_page()
            errors = []
            pg.on('pageerror', lambda e: errors.append(str(e)))
            pg.goto(f'{URL}/#/settings')
            check(poll(pg, '() => !!navigator.serviceWorker.controller'), 'offline support is running')
            pg.reload()
            pg.wait_for_selector('.app-version')
            check(a_version in version_text(pg), f'Settings shows version {a_version}')

            pg.get_by_role('button', name='Check for updates').click()
            expect(pg.get_by_role('status').filter(has_text='latest')).to_be_visible(timeout=20000)
            check(True, 'check on the newest version says "You have the latest version."')
            check(pg.locator('.update-pill').count() == 0, 'no update pill when nothing is waiting')

            # B goes live; the app notices when it comes back to the front, on Today.
            copy_into(b, served)
            pg.goto(f'{URL}/#/today')
            pg.evaluate("() => navigator.serviceWorker.getRegistration().then(r => r.update())")
            pill = pg.locator('.update-pill')
            expect(pill).to_be_visible(timeout=30000)
            check(True, 'the "New version ready · Update" pill shows on Today')
            box = pill.bounding_box()
            tabs = pg.locator('.tabbar').bounding_box()
            check(box['y'] + box['height'] <= tabs['y'], 'the pill sits above the tab bar')
            with pg.expect_navigation(timeout=20000):
                pill.click()
            pg.goto(f'{URL}/#/settings')
            pg.wait_for_selector('.app-version')
            check('9.9.9-b' in version_text(pg), 'tapping Update switched to the new version')

            # A goes live again: Check for updates fetches and switches straight away.
            copy_into(a, served)
            with pg.expect_navigation(timeout=40000):
                pg.get_by_role('button', name='Check for updates').click()
            pg.wait_for_selector('.app-version')
            check(a_version in version_text(pg), 'Check for updates found the newer build and switched to it')

            # The page is an old one but the newer version is already installed: reload, don't say "latest".
            pg.evaluate("""() => { const el = document.querySelector('script[src*="assets/index-"]'); el.setAttribute('src', '/assets/index-OLDOLD00.js'); }""")
            with pg.expect_navigation(timeout=20000):
                pg.get_by_role('button', name='Check for updates').click()
            pg.wait_for_selector('.app-version')
            pg.get_by_role('button', name='Check for updates').click()
            expect(pg.get_by_role('status').filter(has_text='latest')).to_be_visible(timeout=20000)
            check(True, 'an old page with the new version installed reloads once, then says "latest"')

            ctx.set_offline(True)
            pg.get_by_role('button', name='Check for updates').click()
            expect(pg.get_by_role('status').filter(has_text='offline')).to_be_visible(timeout=10000)
            check(True, 'offline, the check says you are offline')
            ctx.set_offline(False)

            check(not errors, f'no page errors {errors}')
            browser.close()
    finally:
        server.terminate()
    print('E2E UPDATE BUTTON PASSED')


if __name__ == '__main__':
    main()
