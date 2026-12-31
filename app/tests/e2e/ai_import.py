"""AI plan reading screen: photo preview, no tab bar, and a read that opens the editor with questions.

The AI service is answered by the test. Run from app/:
  VITE_ACCOUNTS_ENABLED=true VITE_AI_IMPORT_ENABLED=true npx vite build --outDir /tmp/aidist
  (cd /tmp/aidist && python3 -m http.server 4184 &)
  python3 tests/e2e/ai_import.py
"""
import os, sys, json
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from stage4 import FakeSupabase, SUPA
from playwright.sync_api import sync_playwright, expect
import os as _os, sys as _sys; _sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__))); import listview  # noqa: E402,F401
U='http://localhost:4184'
fake = FakeSupabase()
sent = {}
def read_plan(route):
    if route.request.method == 'OPTIONS':
        return route.fulfill(status=200, headers={'access-control-allow-origin': '*', 'access-control-allow-headers': '*'}, body='')
    body = route.request.post_data_json
    sent['image_len'] = len(body.get('image') or '')
    route.fulfill(status=200, headers={'access-control-allow-origin': '*', 'content-type': 'application/json'}, body=json.dumps({
        'plan_name': 'Photo plan', 'days': [{'name': 'Monday - Upper', 'exercises': [
            {'name': 'Bench press', 'sets_reps': '3x8', 'notes': '', 'superset': ''},
            {'name': 'Row', 'sets_reps': '', 'notes': 'heavy', 'superset': ''}]}],
        'questions': ['Is "Row" a barbell row or a cable row?'], 'remaining': 9}))
PHOTO = '/tmp/IMG_20261220_003512_long_name_from_camera.jpg'
Image.new('RGB', (3024, 4032), 'white').save(PHOTO, quality=90)

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width':390,'height':844}, device_scale_factor=2, is_mobile=True, has_touch=True, service_workers='block')
    ctx.route(f'{SUPA}/**', fake.handle)
    ctx.route(f'{SUPA}/functions/v1/read-plan', read_plan)  # registered last, so it wins
    pg = ctx.new_page(); errs=[]
    pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: m.type=='error' and errs.append(m.text))
    pg.goto(U+'/#/account')
    pg.get_by_label('Email').fill('me@example.com'); pg.get_by_role('button', name='Email me a code').click()
    pg.get_by_label('Code').fill('123456'); pg.get_by_role('button', name='Sign in').click()
    pg.wait_for_timeout(1500)
    assert pg.locator('nav').count() == 0, 'tab bar on account'
    pg.goto(U+'/#/import'); pg.get_by_role('tab', name='Photo or messy notes').click(); pg.wait_for_timeout(400)
    assert pg.locator('nav').count() == 0, 'tab bar on import'
    pg.locator('input[type=file]').set_input_files(PHOTO)
    pg.wait_for_timeout(600)
    expect(pg.get_by_text('Photo ready')).to_be_visible()
    assert pg.evaluate("() => document.documentElement.scrollWidth") <= 390, 'page wider than the phone'
    pg.get_by_role('button', name='Read my plan').click()
    expect(pg.get_by_role('heading', name='Check these')).to_be_visible(timeout=15000)
    assert 0 < sent.get('image_len', 0) < 6_000_000, sent
    qs = pg.locator('.issues li').all_inner_texts()
    assert qs == ['Is "Row" a barbell row or a cable row?', 'Row: add sets and reps, like 3x10.'], qs
    assert pg.get_by_label('Plan name').input_value() == 'Photo plan'
    b.close()
assert not errs, errs
print('E2E AI IMPORT PASSED')
