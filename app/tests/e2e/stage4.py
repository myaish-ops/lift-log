"""Stage 4 end-to-end: accounts, sync between two phones, sign-out, another account, backup, delete.

Two browser contexts act as two phones. Requests to Supabase are answered by a small stand-in
inside this test (sign-in codes, the records table with per-person separation, delete-account),
so no real accounts or data are created.

Run from app/:
  VITE_ACCOUNTS_ENABLED=true npx vite build --outDir /tmp/acctdist
  python3 tests/e2e/stage4.py /tmp/acctdist
"""
import base64
import faulthandler
import json
import os
import subprocess
import sys
import tempfile
import threading
import time
from datetime import datetime, timezone
from urllib.parse import urlparse, parse_qs

from playwright.sync_api import sync_playwright, expect
import os as _os, sys as _sys; _sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__))); import listview  # noqa: E402,F401
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from fixtures import load_2027, pick_day

DIST = sys.argv[1] if len(sys.argv) > 1 else '/tmp/acctdist'
PORT = 4183
URL = f'http://localhost:{PORT}'
SUPA = 'https://zijhrqggibzebtfhmmhu.supabase.co'


class FakeSupabase:
    """Just enough of Supabase Auth, PostgREST and Functions for the app's calls."""

    def __init__(self):
        self.users = {}      # email -> id
        self.records = {}    # (user_id, kind, id) -> row
        self.lock = threading.RLock()  # route.fulfill can run another handler on this same thread
        self.clock = 0
        self.calls = []
        self.refused = []    # (method, path) answered 401/403

    def now(self):
        self.clock += 1
        return datetime.fromtimestamp(1797700000 + self.clock / 1000, tz=timezone.utc).isoformat().replace('+00:00', 'Z')

    @staticmethod
    def b64(obj):
        return base64.urlsafe_b64encode(json.dumps(obj).encode()).decode().rstrip('=')

    def token_for(self, uid, email):
        exp = int(time.time()) + 3600
        return f"{self.b64({'alg': 'HS256', 'typ': 'JWT'})}.{self.b64({'sub': uid, 'email': email, 'exp': exp, 'aud': 'authenticated', 'role': 'authenticated'})}.sig"

    def user_from(self, headers):
        auth = headers.get('authorization', '')
        if not auth.startswith('Bearer '):
            return None
        try:
            payload = auth.split(' ')[1].split('.')[1]
            payload += '=' * (-len(payload) % 4)
            claims = json.loads(base64.urlsafe_b64decode(payload))
            return claims if claims.get('role') == 'authenticated' else None
        except Exception:
            return None

    def user_json(self, uid, email):
        return {'id': uid, 'aud': 'authenticated', 'role': 'authenticated', 'email': email, 'app_metadata': {'provider': 'email'},
                'user_metadata': {}, 'created_at': '2026-12-20T00:00:00Z', 'is_anonymous': False}

    def handle(self, route):
        req = route.request
        u = urlparse(req.url)
        path, q = u.path, parse_qs(u.query)
        body = req.post_data_json if req.method in ('POST', 'PATCH') and req.post_data else None
        self.calls.append((req.method, path))
        cors = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*',
                'access-control-expose-headers': '*'}
        if req.method == 'OPTIONS':
            return route.fulfill(status=200, headers=cors, body='')

        def reply(status, data=None):
            if status in (401, 403):
                self.refused.append((req.method, path))
                print('  refused:', req.method, path, status, 'token' if 'bearer' in req.headers.get('authorization', '').lower() else 'no token', flush=True)
            return route.fulfill(status=status, headers={**cors, 'content-type': 'application/json'},
                                 body='' if data is None else json.dumps(data))

        with self.lock:
            if path == '/auth/v1/otp':
                return reply(200, {})
            if path == '/auth/v1/verify':
                if body.get('token') != '123456':
                    return reply(403, {'code': 403, 'error_code': 'otp_expired', 'msg': 'Token has expired or is invalid'})
                email = body['email']
                uid = self.users.setdefault(email, f'00000000-0000-4000-8000-{len(self.users) + 1:012d}')
                return reply(200, {'access_token': self.token_for(uid, email), 'token_type': 'bearer', 'expires_in': 3600,
                                   'expires_at': int(time.time()) + 3600, 'refresh_token': f'r-{uid}', 'user': self.user_json(uid, email)})
            if path == '/auth/v1/user':
                c = self.user_from(req.headers)
                if not c or c['email'] not in self.users:
                    return reply(401, {'msg': 'invalid token'})
                return reply(200, self.user_json(c['sub'], c['email']))
            if path == '/auth/v1/logout':
                return route.fulfill(status=204, headers=cors, body='')
            if path == '/rest/v1/records':
                c = self.user_from(req.headers)
                if not c:
                    return reply(401, {'message': 'JWT required'})
                uid = c['sub']
                if req.method == 'POST':
                    for r in body:
                        if r['user_id'] != uid:
                            return reply(403, {'message': 'new row violates row-level security policy'})
                        self.records[(uid, r['kind'], r['id'])] = {**r, 'updated_at': self.now()}
                    return reply(201)
                if req.method == 'GET':
                    since = q.get('updated_at', ['gt.1970'])[0][3:]
                    rows = [r for (owner, _, _), r in self.records.items() if owner == uid and r['updated_at'] > since]
                    rows.sort(key=lambda r: (r['updated_at'], r['kind'], r['id']))
                    off = int(q.get('offset', ['0'])[0])
                    lim = int(q.get('limit', ['1000'])[0])
                    return reply(200, [{k: r[k] for k in ('kind', 'id', 'data', 'deleted', 'updated_at')} for r in rows[off:off + lim]])
            if path == '/functions/v1/delete-account':
                c = self.user_from(req.headers)
                if not c or (body or {}).get('confirm') != 'DELETE':
                    return reply(400, {'error': 'Confirmation missing.'})
                self.records = {k: v for k, v in self.records.items() if k[0] != c['sub']}
                self.users = {e: i for e, i in self.users.items() if i != c['sub']}
                return reply(200, {'ok': True})
        return reply(404, {'message': f'not faked: {req.method} {path}'})

    def count(self, email, kind=None, include_deleted=False):
        uid = self.users.get(email)
        return sum(1 for (o, k, _), r in self.records.items()
                   if o == uid and (kind is None or k == kind) and (include_deleted or not r['deleted']))


def main():
    faulthandler.dump_traceback_later(int(os.environ.get('E2E_WATCHDOG', '240')), exit=True)
    fake = FakeSupabase()
    server = subprocess.Popen(['python3', '-m', 'http.server', str(PORT)], cwd=DIST, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    errors = []
    try:
        time.sleep(1)
        with sync_playwright() as p:
            browser = p.chromium.launch()

            def phone(name):
                ctx = browser.new_context(viewport={'width': 390, 'height': 844}, timezone_id='Asia/Colombo', service_workers='block', accept_downloads=True)
                ctx.route(f'{SUPA}/**', fake.handle)
                pg = ctx.new_page()
                pg.set_default_timeout(15000)
                pg.on('pageerror', lambda e: errors.append(f'{name}: {e}'))
                # Refused requests are checked against the stand-in's list below, not from the console.
                pg.on('console', lambda m: m.type == 'error' and 'sync failed' not in m.text
                      and 'Failed to load resource' not in m.text and errors.append(f'{name}: {m.text}'))
                return ctx, pg

            def sign_in(pg, email, code='123456'):
                pg.goto(f'{URL}/#/account')
                pg.get_by_label('Email').fill(email)
                pg.get_by_role('button', name='Email me a code').click()
                pg.get_by_label('Code').fill(code)
                pg.get_by_role('button', name='Sign in').click()

            def synced(pg):
                # "Synced" can be left over from an earlier sync: wait until no sync is running too.
                pg.wait_for_timeout(300)
                expect(pg.get_by_role('button', name='Sync now')).to_be_enabled(timeout=15000)
                expect(pg.get_by_role('status').filter(has_text='Synced')).to_be_visible(timeout=15000)

            # ---- Phone A: use the app signed out, then sign in.
            ctx_a, a = phone('A')
            load_2027(a, URL); pick_day(a, 'Monday')
            a.get_by_role('button', name='Start workout').click()
            a.get_by_label('Set 1 weight in kilograms').first.fill('22')
            a.get_by_label('Set 1 reps').first.fill('10')
            a.get_by_label('Mark set 1 done').first.click()
            a.get_by_role('button', name='Finish').click()
            expect(a.get_by_text('Workout complete')).to_be_visible()

            a.goto(f'{URL}/#/account')
            expect(a.get_by_role('heading', name='Sign in to back up and sync')).to_be_visible()
            a.get_by_label('Email').fill('not-an-email')
            a.get_by_role('button', name='Email me a code').click()
            expect(a.get_by_text('Enter a valid email address')).to_be_visible()
            a.get_by_label('Email').fill('me@example.com')
            a.get_by_role('button', name='Email me a code').click()
            a.get_by_label('Code').fill('999999')
            a.get_by_role('button', name='Sign in').click()
            expect(a.get_by_text("That code didn't work. Check it, or send a new one.")).to_be_visible()
            a.get_by_label('Code').fill('123456')
            a.get_by_role('button', name='Sign in').click()
            synced(a)
            # Sitting on the Account screen must not keep syncing.
            before = sum(1 for m, p in fake.calls if p == '/rest/v1/records')
            a.wait_for_timeout(6000)
            after = sum(1 for m, p in fake.calls if p == '/rest/v1/records')
            assert after - before <= 2, f'kept syncing while idle: {after - before} requests in 6 s'
            print('idle on the Account screen: no repeat syncing')
            assert fake.count('me@example.com', 'sessions') == 1, fake.count('me@example.com', 'sessions')
            assert fake.count('me@example.com', 'sets') >= 3
            assert fake.count('me@example.com', 'settings') == 2  # activePlanId, workoutView
            print('phone A: signed-out data moved into the account:', fake.count('me@example.com'), 'records')

            # ---- Phone B: sign in, everything arrives.
            ctx_b, b = phone('B')
            sign_in(b, 'me@example.com')
            synced(b)
            b.goto(f'{URL}/#/history')
            expect(b.get_by_text('Monday – Upper (upper chest + lats)')).to_be_visible()
            b.goto(f'{URL}/#/today')
            expect(b.get_by_text('Tuesday – Lower (quads) + abs')).to_be_visible()  # rotation continued from A's workout
            print('phone B: plan, workout and rotation arrived')

            # ---- A change on B reaches A.
            b.goto(f'{URL}/#/settings')
            b.get_by_label('Week starts on').select_option('Sunday')
            b.wait_for_timeout(5000)  # background sync after a change
            assert any(k[1] == 'settings' and k[2] == 'weekStart' for k in fake.records), 'week start not sent'
            a.goto(f'{URL}/#/account')
            a.get_by_role('button', name='Sync now').click()
            synced(a)
            a.goto(f'{URL}/#/today')
            assert a.locator('.week-day').first.inner_text().strip() == 'S'
            print('setting changed on B shows on A')

            # ---- A workout logged on B shows on A, offline changes wait.
            b.goto(f'{URL}/#/today')
            b.get_by_role('button', name='Start workout').click()
            b.get_by_role('button', name='Finish').click()
            expect(b.get_by_text('No sets are ticked yet.')).to_be_visible()  # asks before saving an empty workout
            b.get_by_role('button', name='Finish anyway').click()
            expect(b.get_by_text('Workout complete')).to_be_visible()
            ctx_b.set_offline(True)
            b.goto(f'{URL}/#/account')
            expect(b.get_by_role('status').filter(has_text='Offline')).to_be_visible(timeout=10000)
            ctx_b.set_offline(False)
            b.evaluate("() => window.dispatchEvent(new Event('online'))")
            synced(b)
            a.goto(f'{URL}/#/account')
            a.get_by_role('button', name='Sync now').click()
            synced(a)
            a.goto(f'{URL}/#/history')
            expect(a.locator('main a[href^="#/session/"]')).to_have_count(2)
            print('workout logged on B (after being offline) shows on A')

            # ---- Deleting on A removes it on B.
            a.goto(f'{URL}/#/plans')
            a.locator('[aria-label="Your plans"] .link-card').filter(has_text='2027 programme').click()
            a.get_by_role('button', name='Delete this plan').click()
            a.get_by_role('button', name='Delete', exact=True).click()
            a.wait_for_timeout(5000)
            b.goto(f'{URL}/#/account')
            b.get_by_role('button', name='Sync now').click()
            synced(b)
            b.goto(f'{URL}/#/plans')
            expect(b.get_by_text('No plans yet')).to_be_visible()
            b.goto(f'{URL}/#/history')
            expect(b.locator('main a[href^="#/session/"]')).to_have_count(2)  # workouts stay
            print('plan deleted on A is gone on B; workouts kept')

            # ---- Backup from A restores on a fresh phone C (no account).
            a.goto(f'{URL}/#/account')
            with a.expect_download() as dl:
                a.get_by_role('button', name='Backup (.json)').click()
            backup_path = os.path.join(tempfile.mkdtemp(), 'backup.json')
            dl.value.save_as(backup_path)
            with a.expect_download() as dl2:
                a.get_by_role('button', name='Sets (.csv)').click()
            csv_path = os.path.join(tempfile.mkdtemp(), 'sets.csv')
            dl2.value.save_as(csv_path)
            csv = open(csv_path, encoding='utf-8-sig').read().splitlines()
            assert csv[0].startswith('Date,Plan,Day,Exercise'), csv[0]
            assert any(',22,10,' in line for line in csv), csv[:4]
            ctx_c, c = phone('C')
            c.goto(f'{URL}/#/account')
            c.locator('input[type=file]').set_input_files(backup_path)
            expect(c.get_by_text('This backup has 0 plans and 2 finished workouts.')).to_be_visible()
            c.get_by_role('button', name='Restore', exact=True).click()
            expect(c.get_by_text('Restored 0 plans and 2 workouts.')).to_be_visible()
            c.goto(f'{URL}/#/history')
            expect(c.locator('main a[href^="#/session/"]')).to_have_count(2)
            print('backup and CSV downloaded; backup restored on a third phone')

            # ---- Signing out, then a different account on phone A.
            a.goto(f'{URL}/#/account')
            a.get_by_role('button', name='Sign out').click()
            expect(a.get_by_text('Everything is safe in your account. Keep a copy on this phone?')).to_be_visible()
            a.get_by_role('button', name='Keep on phone').click()
            expect(a.get_by_role('heading', name='Sign in to back up and sync')).to_be_visible()
            sign_in(a, 'friend@example.com')
            expect(a.get_by_role('heading', name="This phone has another account's data")).to_be_visible()
            assert fake.count('friend@example.com') == 0, 'the other account got data it should not'
            a.get_by_role('button', name='Remove it and continue').click()
            synced(a)
            a.goto(f'{URL}/#/history')
            expect(a.locator('main a[href^="#/session/"]')).to_have_count(0)
            print("another account on phone A: asked first, nothing leaked, phone cleared")

            # ---- Deleting an account.
            load_2027(a, URL)
            a.wait_for_timeout(5000)
            assert fake.count('friend@example.com', 'plans') == 1
            a.goto(f'{URL}/#/account')
            a.get_by_role('button', name='Delete my account').click()
            expect(a.get_by_role('button', name='Delete', exact=True)).to_be_disabled()
            a.get_by_label('Type DELETE to confirm').fill('DELETE')
            a.get_by_role('button', name='Delete', exact=True).click()
            expect(a.get_by_role('heading', name='Sign in to back up and sync')).to_be_visible()
            assert 'friend@example.com' not in fake.users and fake.count('friend@example.com') == 0
            a.goto(f'{URL}/#/plans')
            expect(a.get_by_text('No plans yet')).to_be_visible()
            assert fake.count('me@example.com', 'sessions') == 2, 'deleting one account touched another'
            print("account deleted: cloud and phone cleared, the other account untouched")

            # The only refused request was the deliberately wrong sign-in code.
            assert fake.refused == [('POST', '/auth/v1/verify')], fake.refused
            print('nothing was refused except the wrong code')
            browser.close()
    finally:
        server.terminate()
    print('errors:', errors)
    assert not errors, errors
    print('E2E STAGE 4 PASSED')


if __name__ == '__main__':
    main()
