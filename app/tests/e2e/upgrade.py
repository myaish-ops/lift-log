"""From the version people have now to the new one, in the middle of a workout: nothing lost, same numbers, new look on.
python3 tests/e2e/upgrade.py <old build> <new build>"""
import os, re, shutil, subprocess, sys, tempfile, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright, expect
from fixtures import load_2027  # noqa: E402
OLD, NEW = sys.argv[1], sys.argv[2]; PORT = 4197; U = f'http://127.0.0.1:{PORT}'
def check(ok, msg):
    if not ok: raise AssertionError(msg)
    print('ok', msg)
DUMP = """() => new Promise((res) => { const q = indexedDB.open('liftlog'); q.onsuccess = () => { const d = q.result; const names = ['plans', 'planVersions', 'planDays', 'planExercises', 'sessions', 'sessionExercises', 'sets', 'exercises']; const t = d.transaction(names); const o = {}; let n = names.length; for (const k of names) { const g = t.objectStore(k).getAll(); g.onsuccess = () => { o[k] = JSON.stringify(g.result); n -= 1; if (!n) { d.close(); res(o); } }; } }; })"""
tmp = tempfile.mkdtemp(); site = os.path.join(tmp, 'site'); shutil.copytree(OLD, site); bk = os.path.join(tmp, 'b.json'); subprocess.run(['node', 'tests/e2e/make_backup.mjs', bk], check=True, capture_output=True)
srv = subprocess.Popen(['python3', '-m', 'http.server', str(PORT), '-d', site], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1); errors = []
try:
    with sync_playwright() as p:
        b = p.chromium.launch(); c = b.new_context(viewport={'width': 390, 'height': 700}, has_touch=True, is_mobile=True, timezone_id='Asia/Colombo'); c.route('https://*.supabase.co/**', lambda r: r.abort()); pg = c.new_page(); pg.set_default_timeout(9000); pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.goto(U + '/#/account'); pg.locator('input[type=file]').set_input_files(bk); pg.get_by_role('button', name='Restore', exact=True).click(); expect(pg.get_by_text('Restored')).to_be_visible()
        pg.goto(U + '/#/plans'); pg.wait_for_timeout(600); sw = pg.get_by_role('radio', name='Violet'); sw.click() if sw.count() else None; load_2027(pg, U)
        pg.goto(U + '/#/today'); pg.wait_for_timeout(600); a = pg.get_by_role('button', name=re.compile('^Go to|Skip for this week')); a.first.click() if a.count() else None
        pg.get_by_role('button', name=re.compile('Start workout|Do it')).first.click(); pg.wait_for_url('**/#/log/**'); u = pg.get_by_role('button', name=re.compile("I don't know")); pg.wait_for_timeout(500)
        for _ in range(u.count()): u.first.click(); pg.wait_for_timeout(150)
        row = pg.locator('.set-grid:not(.head)').first; row.locator('input').nth(0).fill('61.5'); row.locator('input').nth(1).fill('7'); row.locator('.tick').click(); pg.wait_for_timeout(500); log = pg.url.split('#')[1]
        before = pg.evaluate(DUMP); print('   version before:', len(before['sets']) // 1000, 'k of sets')
        for f in os.listdir(site): q = os.path.join(site, f); shutil.rmtree(q) if os.path.isdir(q) else os.remove(q)
        shutil.copytree(NEW, site, dirs_exist_ok=True, copy_function=shutil.copyfile)  # today's dates, or this simple server says "not changed"
        pg.goto(U + '/#/today'); pg.evaluate('() => navigator.serviceWorker.getRegistration().then((r) => r?.update())'); pg.wait_for_timeout(5000)
        for _ in range(4):
            if pg.evaluate("() => !!document.documentElement.dataset.look"): break
            try: pg.reload()
            except Exception: pass  # the app was reloading itself for the update
            pg.wait_for_timeout(2500)
        check(pg.evaluate("() => document.documentElement.dataset.look") == 'dark', 'the new version took over, in the Dark look')
        after = pg.evaluate(DUMP); check(all(before[k] == after[k] for k in before), 'every plan, workout and set is exactly the same')
        check(pg.evaluate("() => document.documentElement.dataset.accent") in ('violet', 'green'), 'colour: ' + pg.evaluate("() => document.documentElement.dataset.accent"))
        pg.get_by_role('link', name=re.compile('Resume')).click(); pg.wait_for_timeout(700); check(pg.url.endswith(log), 'the workout in progress carries on'); t = pg.locator('main').inner_text(); print('   opens in:', 'Focus' if pg.locator('.focus-page').count() else 'List')
        if pg.locator('.focus-page').count(): check('61.5 × 7' in t, 'with the set already done')
        else: check(pg.locator('.set-grid.done').count() == 1, 'with the set already done')
        t = pg.get_by_role('button', name='Try it'); t.click() if t.count() else (pg.get_by_role('button', name='Show one exercise at a time').click() if pg.locator('.focus-page').count() == 0 else None)
        cta = pg.locator('.focus-cta .btn-big'); cta.wait_for(); w = pg.get_by_label(re.compile('weight in')); expect(w).not_to_have_value(''); check(True, 'the next set has its weight ready'); cta.click(); expect(pg.locator('.focus-slot')).to_contain_text('saved')
        pg.get_by_role('button', name=re.compile('^Options for')).click(); pg.get_by_role('button', name='Finish workout').click(); pg.wait_for_url('**/#/summary/**'); expect(pg.locator('#headline')).to_be_visible(); check(True, 'and finishes')
        check(not errors, f'no page errors {errors}'); b.close()
finally: srv.terminate()
print('E2E UPGRADE PASSED')
