import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../../src/styles/tokens.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const theme = readFileSync(new URL('../../src/lib/theme.js', import.meta.url), 'utf8');
const rules = [...css.matchAll(/:root((?:\[[^\]]+\])*)\s*\{([^}]*)\}/g)].map(([, sel, body]) => ({
  want: Object.fromEntries([...sel.matchAll(/data-(\w+)='(\w+)'/g)].map(([, k, v]) => [k, v])),
  vars: Object.fromEntries([...body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map(([, k, v]) => [k, v.trim()])),
}));
const looks = [...theme.matchAll(/\['(\w+)', '\w+', '\w+', '#\w+'\]/g)].map((m) => m[1]);
const accents = [...theme.matchAll(/\['(\w+)', '\w+', '(#\w+)', '(#\w+)'\]/g)].map((m) => ({ key: m[1], dark: m[2], light: m[3] }));

function resolve(look, accent) {
  const out = {};
  for (const r of rules.filter((x) => (!x.want.look || x.want.look === look) && (!x.want.accent || x.want.accent === accent)).sort((a, b) => Object.keys(a.want).length - Object.keys(b.want).length)) Object.assign(out, r.vars);
  const get = (k) => { const m = /^var\((--[\w-]+)\)$/.exec(out[k]); return m ? get(m[1]) : out[k]; };
  return get;
}
const lum = (hex) => { const n = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * n[0] + 0.7152 * n[1] + 0.0722 * n[2]; };
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

test('every look and colour together stays readable', () => {
  assert.equal(looks.length, 4); assert.equal(accents.length, 6);
  const bad = [];
  for (const look of looks) for (const a of accents) {
    const v = resolve(look, a.key);
    const need = (fg, bg, min) => { const c = contrast(v(fg), v(bg)); if (c < min) bad.push(`${look}/${a.key}: ${fg} on ${bg} is ${c.toFixed(2)}, needs ${min}`); };
    for (const bg of ['--bg', '--surface', '--surface-2']) { need('--text', bg, 7); need('--text-muted', bg, 4.5); need('--accent', bg, 4.5); }
    for (const bg of ['--bg', '--surface']) { need('--text-hint', bg, 4.5); need('--good', bg, 4.5); need('--drop', bg, 4.5); need('--best', bg, 4.5); need('--series', bg, 3); }
    need('--accent-ink', '--accent', 4.5); need('--good-ink', '--good', 4.5); need('--drop-ink', '--drop', 4.5);
    assert.equal(v('--accent'), look === 'light' ? a.light : a.dark, `${look}/${a.key}: the swatch in Settings shows the real colour`);
  }
  assert.deepEqual(bad, []);
});
