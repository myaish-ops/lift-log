"""Screen-by-screen audit at small and regular phone sizes.

For every screen (and open sheets): nothing wider than the screen, every button / link / box has a
name, tap targets at least 40×40 (24 for inline text links), no console errors, no text cut off by
its own box. Saves a screenshot per screen to /tmp/audit/ for a human look. Run on port 4184.
"""
import json, os, re, subprocess, sys, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from stage4 import FakeSupabase, SUPA
from fixtures import load_2027
from playwright.sync_api import sync_playwright, expect
import os as _os, sys as _sys; _sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__))); import listview  # noqa: E402,F401

U = 'http://localhost:4184'
OUT = '/tmp/audit'
os.makedirs(OUT, exist_ok=True)
backup = os.path.join(tempfile.mkdtemp(), 'b.json')
subprocess.run(['node', 'tests/e2e/make_backup.mjs', backup], check=True, stdout=subprocess.DEVNULL)

PROBE = r"""() => {
  const W = innerWidth, out = { wide: [], unnamed: [], small: [], clipped: [] };
  const vis = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && !e.closest('[aria-hidden="true"], .sr-only'); };
  const desc = (e) => (e.tagName.toLowerCase() + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/).join('.') : '') + ' "' + (e.innerText || e.getAttribute('aria-label') || e.value || '').trim().slice(0, 30) + '"');
  for (const e of document.querySelectorAll('#app *')) {
    if (!vis(e)) continue;
    const r = e.getBoundingClientRect();
    if (r.right > W + 1 && !e.closest('.chips, .sheet-list, .mb-track, .chart-plot')) out.wide.push(desc(e) + ' right=' + Math.round(r.right));
  }
  for (const e of document.querySelectorAll('#app button, #app a[href], #app input, #app select, #app textarea, #app [role=tab], #app [role=button]')) {
    if (!vis(e) || e.type === 'hidden' || (e.type === 'file' && getComputedStyle(e).opacity === '0')) continue;
    const name = (e.getAttribute('aria-label') || e.innerText || e.title || (e.labels && [...e.labels].map(l => l.innerText).join(' ')) || e.getAttribute('aria-labelledby') && document.getElementById(e.getAttribute('aria-labelledby'))?.innerText || e.placeholder || '').trim();
    if (!name) out.unnamed.push(desc(e));
    // A switch is as big as its row: tapping anywhere on the label flips it.
    const r = (e.closest('label.switch-row') ?? e).getBoundingClientRect();
    const inline = e.matches('a') && getComputedStyle(e).display === 'inline';
    const min = inline || e.classList.contains('link-btn') ? 24 : 40;
    if ((r.width < min || r.height < min) && !e.closest('.sr-only')) out.small.push(desc(e) + ` ${Math.round(r.width)}×${Math.round(r.height)}`);
  }
  for (const e of document.querySelectorAll('#app button, #app .tile-num, #app .name, #app .title, #app .card-title, #app h1, #app h2')) {
    if (!vis(e)) continue;
    const s = getComputedStyle(e);
    if (e.classList.contains('ripple')) continue; // the press effect is cut off by the button on purpose
    if ((s.overflow === 'hidden' || s.textOverflow === 'ellipsis') && e.scrollWidth > e.clientWidth + 1) out.clipped.push(desc(e));
  }
  // Text running past the edge of its card (its own box can be narrower than the words in it).
  const walk = document.createTreeWalker(document.getElementById('app'), NodeFilter.SHOW_TEXT);
  for (let t = walk.nextNode(); t; t = walk.nextNode()) {
    const e = t.parentElement;
    if (!t.data.trim() || !e || !vis(e) || e.closest('.chips, .sheet-list, svg, option, select')) continue;
    let clip = e; while (clip && getComputedStyle(clip).textOverflow !== 'ellipsis') clip = clip.parentElement;
    if (clip) continue;
    const range = document.createRange(); range.selectNodeContents(t);
    const box = (e.closest('.card, .btn-primary, .btn-secondary, .tile') ?? document.getElementById('app')).getBoundingClientRect();
    const r = range.getBoundingClientRect();
    if (r.width && r.right > box.right - 2) out.clipped.push(desc(e) + ` text ends ${Math.round(r.right)}, card ends ${Math.round(box.right)}`);
  }
  // Words that read wrong: "1 sets", "2 workout", NaN and the like.
  const words = document.getElementById('app').innerText;
  for (const re of [/(^|[^\d.,\/])1 (sets|exercises|workouts|days|weeks|records|lifts|reps|rows|years)\b/g, /\b([2-9]|\d{2,}) (set|exercise|workout|day|week|record|lift|row)\b(?!-)/g, /\b(NaN|undefined|null|Infinity|Invalid Date|\[object)/g])
    for (const m of words.matchAll(re)) out.clipped.push('odd words: "' + words.slice(Math.max(0, m.index - 15), m.index + 25).replace(/\s+/g, ' ') + '"');
  // Icons squashed by a tight row.
  for (const e of document.querySelectorAll('#app button svg, #app a svg')) {
    if (!vis(e) || e.closest('.body-map, .rest-ring, .plate-stack')) continue;
    const w = e.getBoundingClientRect().width, want = Number(e.getAttribute('width')) || 0;
    if (want && w < want - 1) out.clipped.push(desc(e.parentElement) + ` icon ${Math.round(w)}px of ${want}px`);
  }
  // Text spilling out of its button (runs into the next one).
  for (const e of document.querySelectorAll('#app button, #app a.btn-primary, #app a.btn-secondary')) {
    if (!vis(e)) continue;
    if (!e.classList.contains('ripple') && e.scrollWidth > e.clientWidth + 2) out.clipped.push(desc(e) + ` text ${e.scrollWidth}px in ${e.clientWidth}px`);
  }
  return out;
}"""

report = {}
errors = []
with sync_playwright() as p:
    b = p.chromium.launch()
    for (w, h) in [(320, 568), (390, 844)]:
        ctx = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2, is_mobile=True, has_touch=True,
                            service_workers='block', timezone_id='Asia/Colombo', accept_downloads=True)
        fake = FakeSupabase()
        ctx.route(f'{SUPA}/**', fake.handle)
        pg = ctx.new_page(); pg.set_default_timeout(10000)
        pg.on('pageerror', lambda e: errors.append(f'{w}: {e}'))
        pg.on('console', lambda m: m.type == 'error' and errors.append(f'{w}: {m.text}'))

        def audit(name, settle=400):
            pg.wait_for_timeout(settle)
            r = pg.evaluate(PROBE)
            pg.screenshot(path=f'{OUT}/{w}-{name}.png')
            pg.evaluate("() => { const m = document.querySelector('main'); if (m) m.scrollTop = m.scrollHeight; }")
            pg.wait_for_timeout(150)
            r2 = pg.evaluate(PROBE)
            pg.screenshot(path=f'{OUT}/{w}-{name}-end.png')
            pg.evaluate("() => { const m = document.querySelector('main'); if (m) m.scrollTop = 0; }")
            merged = {k: sorted(set(r[k] + r2[k])) for k in r}
            report[f'{w} {name}'] = {k: v for k, v in merged.items() if v}

        pg.goto(U + '/#/today'); audit('today-empty')
        pg.goto(U + '/#/progress'); audit('progress-empty')
        pg.goto(U + '/#/history'); audit('history-empty')
        pg.goto(U + '/#/plans'); audit('plans-empty')
        pg.goto(U + '/#/help'); audit('help')
        pg.evaluate("() => document.querySelectorAll('.faq details').forEach((d) => { d.open = true; })"); audit('help-open')
        pg.goto(U + '/#/import'); pg.locator('textarea').fill('Day 1:\nBench press 3x8'); pg.get_by_role('button', name='Read it').click()
        expect(pg.get_by_text('One more step: save your plan')).to_be_visible(); audit('editor-save-step', 700)
        pg.goto(U + '/#/today'); audit('today-unsaved-plan')
        pg.goto(U + '/#/edit/new'); pg.get_by_role('button', name='Cancel').click(); pg.wait_for_url('**/#/plans')
        pg.goto(U + '/#/account'); audit('account-signed-out')
        pg.locator('input[type=file]').set_input_files(backup)
        pg.get_by_role('button', name='Restore', exact=True).click()
        expect(pg.get_by_text('Restored')).to_be_visible()
        load_2027(pg, U); audit('today')
        pg.get_by_role('button', name='Pick another day').click(); audit('today-pick-day'); pg.get_by_role('button', name='Pick another day').click()
        pg.goto(U + '/#/today')
        pg.get_by_role('button', name='Start workout').click(); pg.wait_for_function("() => location.hash.startsWith('#/log/')")
        card = pg.locator('section.card.exercise').first
        card.get_by_label('Set 1 weight in kilograms').fill('22'); card.get_by_label('Set 1 reps').fill('10')
        card.get_by_role('button', name='Mark set 1 done').click(); audit('logger-rest-timer')
        card.get_by_role('button', name=re.compile('Show notes')).click(); audit('logger-notes')
        pg.get_by_role('button', name=re.compile('^Options for ')).first.click(); audit('logger-options'); pg.get_by_role('button', name='Swap for another exercise').click(); audit('logger-swap-sheet')
        pg.get_by_role('button', name='Close').first.click() if pg.get_by_role('button', name='Close').count() else pg.keyboard.press('Escape')
        card.get_by_label('Set 2 reps').fill('abc'); card.get_by_label('Set 2 reps').blur(); audit('logger-field-error')
        card.get_by_label('Set 2 reps').fill('9')
        # the Focus view of the same workout
        pg.get_by_role('button', name='Show one exercise at a time').click(); expect(pg.locator('.steppers')).to_be_visible(); audit('focus')
        audit('focus-asking'); easy = pg.locator('.feel-row').get_by_role('button', name='Easy'); easy.click() if easy.count() else None; audit('focus-feel'); past = pg.locator('button.focus-sub'); past.click() if past.count() else None; audit('focus-past'); past.click() if past.count() else None
        pg.get_by_label(re.compile('weight in')).fill('102.5'); pg.get_by_label(re.compile('weight in')).blur(); audit('focus-long-number'); pg.get_by_label(re.compile('Set . reps')).fill('abc'); pg.locator('.focus-cta .btn-big').click(); audit('focus-error'); pg.get_by_label(re.compile('Set . reps')).fill('9')
        pg.get_by_role('button', name=re.compile('^Options for')).click(); audit('focus-options')
        for word, tag in (('^Rest', 'rest'), ('^Machine note', 'note'), ('^Add a set', 'sets'), ('^Change the order', 'order')): pg.get_by_role('dialog').get_by_role('button', name=re.compile(word)).click(); audit('focus-options-' + tag); pg.get_by_role('button', name='Back to all options').click()
        pg.get_by_role('button', name='Close').click(); pg.get_by_role('button', name='Next exercise').click(); audit('focus-next')
        for _ in range(12):
            if pg.get_by_role('button', name='Next exercise').is_disabled(): break
            pg.get_by_role('button', name='Next exercise').click()
        audit('focus-last'); pg.get_by_role('button', name=re.compile('^Options for')).click(); pg.get_by_role('button', name='See the whole workout').click()
        pg.get_by_role('button', name='Finish').click(); expect(pg.get_by_role('heading', name='Workout complete')).to_be_visible(); audit('summary')
        pg.get_by_role('radio', name='Tough').click(); audit('summary-feel')
        pg.goto(U + '/#/history'); audit('history')
        pg.get_by_role('button', name='Filter by exercise').click(); audit('history-filter-sheet')
        pg.get_by_role('dialog').locator('.choice').first.click(); audit('history-filtered')
        pg.goto(U + '/#/history')
        pg.locator('main a[href^="#/session/"]').nth(1).click(); audit('session')
        pg.goto(U + '/#/progress'); audit('progress')
        pg.get_by_role('tab', name='Last week').click(); audit('progress-last-week')
        bw = pg.get_by_role('region', name='Body weight')
        bw.get_by_role('button', name='Add your weight').click(); bw.get_by_role('button', name='Save weight').click(); audit('body-weight-error')
        bw.get_by_label('Weight (kg)').fill('73'); bw.get_by_label('Day').fill('2026-12-01'); bw.get_by_role('button', name='Save weight').click(); audit('body-weight-one')
        bw.get_by_role('button', name='Add', exact=True).click(); bw.get_by_label('Weight (kg)').fill('72.5'); bw.get_by_role('button', name='Save weight').click()
        bw.get_by_role('button', name='Edit entries').click(); audit('body-weight-chart')
        pg.goto(U + '/#/exercise/k%3Abarbell-bench-press'); audit('exercise-weighted')
        pg.get_by_role('button', name='Show as a table').click(); audit('exercise-table')
        pg.get_by_role('button', name='Same as…').click(); audit('exercise-same-as')
        pg.goto(U + '/#/exercise/k%3Aplank'); audit('exercise-time')
        pg.goto(U + '/#/exercise/k%3Apull-up'); audit('exercise-bodyweight')
        pg.goto(U + '/#/plans'); audit('plans'); pg.goto(U + '/#/settings'); audit('settings'); pg.goto(U + '/#/plans')
        pg.locator('[aria-label="Your plans"] .link-card').first.click(); audit('plan-view')
        pg.get_by_role('link', name=re.compile('Edit')).first.click(); audit('plan-edit')
        pg.locator('.ed-ex .ed-name').first.click(); audit('picker')
        pg.get_by_role('dialog').get_by_role('button', name='Legs', exact=True).click(); audit('picker-legs')
        pg.get_by_role('dialog').get_by_role('button', name=re.compile('Add .*your own|Add your own')).first.click(); audit('picker-add-own')
        pg.keyboard.press('Escape')
        pg.goto(U + '/#/plans'); pg.goto(U + '/#/edit/new')
        if pg.get_by_role('button', name='Start over').count(): pg.get_by_role('button', name='Start over').click()
        audit('plan-new')
        pg.goto(U + '/#/import'); audit('import-text')
        pg.get_by_role('tab', name='Spreadsheet').click(); audit('import-spreadsheet')
        pg.get_by_role('tab', name=re.compile('Photo')).click(); audit('import-ai-signed-out')
        pg.goto(U + '/#/account'); audit('account')
        # recap, a shared plan, and everything again in pounds
        pg.goto(U + '/#/progress'); pg.get_by_role('link', name=re.compile('Monthly recap')).click(); audit('recap')
        pg.goto(U + '/#/plans'); pg.locator('[aria-label="Your plans"] .link-card').first.click()
        pg.evaluate("() => { navigator.clipboard.writeText = async (t) => { window.__link = t; }; }")
        pg.get_by_role('button', name=re.compile('Copy (plan )?link')).click(); pg.wait_for_function('() => window.__link'); audit('plan-shared')
        link = pg.evaluate('() => window.__link')
        pg.goto(link); expect(pg.get_by_text('You already have this plan')).to_be_visible(); audit('shared-have')
        pg.goto(U + '/#/plans'); pg.locator('[aria-label="Your plans"] .link-card').first.click(); pg.get_by_role('link', name=re.compile('Edit')).first.click()
        pg.get_by_label('Plan name').fill('5-Day Push/Pull/Legs/Upper/Lower Split'); pg.get_by_role('button', name=re.compile('^Save ')).click(); pg.wait_for_url('**/#/plan/**'); audit('plan-long-name')
        pg.goto(U + '/#/plans'); audit('plans-long-name'); pg.goto(U + '/#/today'); audit('today-long-name')
        pg.goto(link); expect(pg.get_by_role('button', name='Use this plan')).to_be_visible(); audit('shared-preview')
        pg.goto(link[:-30]); expect(pg.get_by_text("Can't open this plan")).to_be_visible(); audit('shared-broken')
        pg.goto(U + '/#/settings'); pg.get_by_role('radio', name='Pounds (lb)').click(); audit('settings-lb')
        pg.goto(U + '/#/progress'); audit('progress-lb')
        pg.goto(U + '/#/exercise/k%3Abarbell-bench-press'); audit('exercise-lb')
        pg.goto(U + '/#/today'); audit('today-lb')
        pg.get_by_role('button', name='Start workout').click(); pg.wait_for_function("() => location.hash.startsWith('#/log/')")
        lb = pg.locator('section.card.exercise', has=pg.get_by_role('button', name=re.compile("I don't know"))).first
        if lb.count():
            lb.get_by_role('button', name=re.compile("I don't know")).click()
        audit('logger-lb')
        for warm in pg.get_by_role('button', name='Suggest warm-ups').all()[:1]:
            warm.click(); audit('logger-warmups')
        # options, notes, skipping, adding; starters; missed workouts; history from other apps
        ex = pg.locator('section.exercise').first; name = ex.locator('h2').inner_text()
        ex.get_by_role('button', name=re.compile('^Options for')).click(); pg.get_by_role('dialog').get_by_role('button', name=re.compile('^Machine note')).click(); pg.get_by_role('dialog').get_by_label('Machine note').fill('Seat 4, pin 7, a rather long note about the narrow grip handles and foot position')
        pg.evaluate("() => { const s = document.querySelector('.sheet'); s.scrollTop = s.scrollHeight; }"); audit('logger-options-end')
        (pg.get_by_role('button', name='Back to all options').click() if pg.get_by_role('button', name='Back to all options').count() else None, pg.get_by_role('button', name='Skip it today').click()); audit('logger-skipped'); pg.get_by_role('button', name=re.compile('^Bring back')).click(); audit('logger-note')
        pg.get_by_role('button', name='Add an exercise').click(); audit('logger-add'); pg.get_by_label('Search exercises').fill('leg press'); pg.get_by_role('listitem').filter(has_text='Leg press').first.click()
        extra = pg.get_by_role('region', name='Leg press', exact=True).last; extra.get_by_label(re.compile('^Set 1 weight')).fill('200'); extra.get_by_label('Set 1 reps').fill('10'); extra.get_by_role('button', name='Mark set 1 done').click()
        pg.get_by_role('button', name='Finish').click(); expect(pg.get_by_role('region', name='Added exercises')).to_be_visible(); audit('summary-extra')
        pg.goto(U + '/#/starters'); audit('starters'); pg.goto(U + '/#/starters/ppl-upper-lower-5'); audit('starter')
        pg.goto(U + '/#/missed'); audit('missed'); pg.get_by_role('button', name=re.compile('Something else')).click(); pg.wait_for_function("() => location.hash.startsWith('#/log/')"); audit('missed-log'); pg.get_by_role('region', name='What did you do').get_by_role('button').click(); pg.get_by_role('listitem').filter(has_text='Yoga').first.click(); pg.wait_for_timeout(300); audit('own-sport')
        pg.goto(U + '/#/history'); audit('history-unfinished'); pg.goto(U + '/#/bring'); audit('bring')
        csv = os.path.join(tempfile.mkdtemp(), 'h.csv')
        open(csv, 'w').write('Date,Exercise,Weight,Reps\n03/04/2026,Incline Bench Press (Smith Machine),50,8\n04/04/2026,A very long exercise name from some other app (Single Arm Cable Crossbody),20,12\n05/04/2026,Squat,,')
        pg.locator('input[type=file]').set_input_files(csv); expect(pg.get_by_role('region', name='What we found')).to_be_visible(); audit('bring-found')
        pg.get_by_role('radio', name='kg').click(); pg.get_by_role('radio', name='Day/month/year').click(); pg.get_by_role('button', name='Add 2 workouts').click(); audit('bring-done')
        pg.get_by_role('button', name='Undo').first.click(); audit('bring-undo')
        ctx.close()
    b.close()

json.dump(report, open(f'{OUT}/report.json', 'w'), indent=1)
issues = {k: v for k, v in report.items() if v}
for k, v in issues.items():
    print(k)
    for kind, items in v.items():
        for it in items[:6]:
            print(f'   {kind}: {it}')
print('console errors:', errors)
print(f'AUDIT DONE: {len(report)} screens, {len(issues)} with findings')
