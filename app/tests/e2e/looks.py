"""Every screen in every look: words readable against what is behind them, nothing sideways, no odd words.
python3 tests/e2e/looks.py [shots dir]   (build on :4184)"""
import os, re, sys
from playwright.sync_api import sync_playwright, expect
import os as _os, sys as _sys; _sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__))); from fixtures import start  # noqa: E402
U = 'http://localhost:4184'; SHOTS = sys.argv[1] if len(sys.argv) > 1 else None
if SHOTS: os.makedirs(SHOTS, exist_ok=True)
READ = r"""() => {
  const parse = (c) => { const m = c.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0, 0]; if (c.startsWith('color(')) return [m[0] * 255, m[1] * 255, m[2] * 255, m[3] ?? 1]; return [m[0], m[1], m[2], m[3] ?? 1]; };
  const over = (f, b) => { const a = f[3]; return [0, 1, 2].map((i) => f[i] * a + b[i] * (1 - a)).concat(1); };
  const lum = (c) => { const n = c.slice(0, 3).map((x) => x / 255).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * n[0] + 0.7152 * n[1] + 0.0722 * n[2]; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const behind = (el) => { const st = []; for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c[3] > 0) st.push(c); if (c[3] === 1) break; } let b = parse(getComputedStyle(document.documentElement).backgroundColor); if (b[3] < 1) b = [0, 0, 0, 1]; for (const c of st.reverse()) b = over(c, b); return b; };
  const out = []; const top = document.querySelector('[role=dialog]') ?? document.getElementById('app');
  const w = document.createTreeWalker(top, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) {
    const t = w.currentNode.textContent.trim(); const e = w.currentNode.parentElement; if (!t || !e) continue; const r = e.getBoundingClientRect(); const s = getComputedStyle(e);
    if (r.width < 2 || r.height < 2 || s.visibility === 'hidden' || e.closest('.sr-only, :disabled, [aria-hidden=true] .burst, svg, option')) continue;
    let op = 1; for (let x = e; x; x = x.parentElement) op *= Number(getComputedStyle(x).opacity); if (op < 0.4) continue;
    const bg = behind(e); const f = parse(s.color); f[3] *= op; const c = ratio(over(f, bg), bg); const px = parseFloat(s.fontSize); const need = px >= 24 || (px >= 18.6 && Number(s.fontWeight) >= 700) ? 3 : 4.4;
    if (c < need) out.push(`${c.toFixed(2)} "${t.slice(0, 30)}" .${String(e.className).slice(0, 30)}`);
  }
  const m = document.querySelector('main'); const bar = m?.querySelector('.save-bar'); /* runs edge to edge on purpose */ if (m && !bar && m.scrollWidth > m.clientWidth + 1) out.push('sideways scroll');
  const words = top.innerText.match(/undefined|NaN|\[object|null\b/); if (words) out.push('odd word: ' + words[0]);
  return [...new Set(out)];
}"""
bad = []; errors = []; seen = 0
with sync_playwright() as p:
    b = p.chromium.launch()
    for look in ('Dark', 'Midnight', 'Black', 'Light'):
        c = b.new_context(viewport={'width': 390, 'height': 760}, has_touch=True, is_mobile=True, service_workers='block', timezone_id='Asia/Colombo', reduced_motion='reduce'); pg = c.new_page(); pg.set_default_timeout(7000); pg.on('pageerror', lambda e: errors.append(f'{look}: {e}')); pg.on('console', lambda m: errors.append(f'{look}: {m.text}') if m.type == 'error' else None)
        def see(name):
            global seen
            pg.wait_for_timeout(450); seen += 1; f = pg.evaluate(READ); bad.extend(f'{look} {name}: {x}' for x in f)
            if SHOTS: pg.screenshot(path=f'{SHOTS}/{look}-{name}.png')
            for k in range(1, 9):  # further down the page
                if not pg.evaluate("() => { const m = document.querySelector('[role=dialog]') ?? document.querySelector('main'); const y = m.scrollTop; m.scrollTop += m.clientHeight - 60; return m.scrollTop > y + 2; }"): break
                if SHOTS: pg.wait_for_timeout(120); pg.screenshot(path=f'{SHOTS}/{look}-{name}-{k}.png')
        at = lambda r: pg.goto(U + '/#/' + r)
        pg.goto(U + '/?demo'); pg.locator('.hero-name').wait_for(); at('settings'); pg.get_by_role('radio', name=look, exact=True).click(); see('settings')
        at('today'); see('today')
        for r in ('history', 'progress', 'plans', 'help', 'account', 'starters', 'missed', 'import', 'edit/new'): at(r); see(r.replace('/', '-'))
        at('history'); pg.locator('main a[href*="session"]').first.click(); see('session')
        at('plans'); pg.locator('main a[href*="#/plan/"]').first.click(); see('plan')
        at('progress'); x = pg.get_by_role('link', name=re.compile('Monthly recap')); x.click(); see('recap')
        at('progress'); x = pg.locator('main a[href*="lift"], main a[href*="exercise"]'); (x.first.click(), see('lift')) if x.count() else None
        at('today'); a = pg.locator('.hero-ask .btn-secondary'); pg.wait_for_timeout(300); a.first.click() if a.count() else None; pg.locator('.tobeat summary').click(); see('today-open')
        start(pg); pg.locator('.focus-cta').wait_for(); see('focus'); pg.locator('.focus-cta .btn-big').click(); see('focus-asked'); pg.locator('.feel').first.click(); see('focus-said'); pg.locator('button.focus-sub').click(); see('focus-past'); pg.locator('button.focus-sub').click()
        pg.get_by_role('button', name=re.compile('^Options for')).click(); see('options'); pg.locator('.opt-row', has_text='Rest').click(); see('options-rest'); pg.get_by_role('button', name='Close').click()
        for _ in range(3): pg.wait_for_timeout(650); pg.locator('.focus-cta .btn-big').click()
        see('focus-all-done'); pg.get_by_role('button', name=re.compile('^Options for')).click(); pg.get_by_role('button', name='Add an exercise').click(); see('picker'); pg.keyboard.press('Escape'); x = pg.get_by_role('dialog').get_by_role('button', name='Close'); x.click() if x.count() else None
        pg.get_by_role('button', name=re.compile('^Options for')).click(); pg.get_by_role('button', name='See the whole workout').click(); see('list')
        pg.get_by_role('button', name='Finish').click(); pg.wait_for_url('**/#/summary/**'); see('summary');
        at('today'); pg.locator('.pick-day').click(); see('pick-day'); pg.get_by_role('listitem').first.click(); pg.get_by_role('button', name='Start workout').click(); pg.wait_for_timeout(250); (see('again') if pg.get_by_role('button', name='An extra').count() else pg.get_by_role('button', name=re.compile('^Options for')).click() or pg.get_by_role('button', name='Discard this workout').click() or pg.get_by_role('button', name='Discard', exact=True).click() or pg.wait_for_url('**/#/today'))
        at('today'); pg.locator('.pick-day').click(); pg.get_by_role('listitem').filter(has_text='Something else').click(); pg.get_by_role('region', name='What did you do').wait_for(); see('own-empty'); pg.get_by_role('region', name='What did you do').get_by_role('button').click(); pg.get_by_role('listitem').filter(has_text='Yoga').first.click(); pg.wait_for_timeout(300); pg.locator('.steppers input, input.num').first.fill('20'); pg.locator('.focus-cta .btn-big').click() if pg.locator('.focus-page').count() else pg.locator('.tick').first.click(); see('own-done'); c.close()
    b.close()
print(f'{seen} screens'); [print(' ', x) for x in dict.fromkeys(bad)]; [print('  ERROR', x) for x in dict.fromkeys(errors)]
if bad or errors: raise SystemExit(f'LOOKS: {len(set(bad))} findings, {len(set(errors))} errors')
print('E2E LOOKS PASSED')
