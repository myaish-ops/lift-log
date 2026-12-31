// Story-sized share images (1080 × 1920), drawn on the phone. Nothing is uploaded: the image goes to
// the share sheet (Instagram, Messages, Save Image…) or downloads on a computer.
// Look: bold numbers, clean layout, the person's accent colour.
import { saveFile } from './saveFile.js';
import { FRONT, BACK, BASE } from '../ui/bodyShapes.js';

const W = 1080;
const H = 1920;
const M = 96; // side margin
const FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Display", Inter, "Segoe UI", system-ui, sans-serif';
const INK = '#f3f6f3';
const MUTED = '#9aa39e';
const HINT = '#5d6661';
const GOOD = '#7ee2a8';

const css = (name, fallback) => (getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback);
const font = (g, size, weight = 700) => { g.font = `${weight} ${size}px ${FONT}`; };
const hexA = (hex, a) => {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
};
const totalText = (n) => (n >= 10000 ? `${Math.round(n / 100) / 10}k` : new Intl.NumberFormat('en-GB').format(Math.round(n)));
const shortDate = (d) => new Date(`${d}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function canvas(accent) {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#0b0d0c';
  g.fillRect(0, 0, W, H);
  // Two soft pools of the accent colour: top right, bottom left.
  for (const [x, y, r, a] of [[W * 0.95, -80, 1050, 0.30], [-120, H + 60, 900, 0.16]]) {
    const glow = g.createRadialGradient(x, y, 0, x, y, r);
    glow.addColorStop(0, hexA(accent, a));
    glow.addColorStop(1, hexA(accent, 0));
    g.fillStyle = glow;
    g.fillRect(0, 0, W, H);
  }
  g.textBaseline = 'alphabetic';
  return [c, g];
}

/** The Lift Log mark: a rounded square with a barbell, and the name. */
function brand(g, accent, y = 150) {
  roundRect(g, M, y - 52, 64, 64, 18);
  g.fillStyle = accent;
  g.fill();
  // A barbell: the bar across, two plates each side.
  const cy = y - 20;
  g.fillStyle = '#0b0d0c';
  roundRect(g, M + 8, cy - 2.5, 48, 5, 2.5); g.fill();
  for (const [x, h] of [[M + 15, 30], [M + 22, 22], [M + 37, 22], [M + 44, 30]]) { roundRect(g, x, cy - h / 2, 5, h, 2); g.fill(); }
  font(g, 36, 800);
  g.fillStyle = INK;
  g.fillText('Lift Log', M + 88, y - 8);
}

/** Text that wraps onto up to `maxLines` lines; returns the baseline of the last line. */
function wrap(g, text, x, y, maxW, lineH, maxLines = 2) {
  const words = String(text).split(/\s+/);
  let line = '';
  let n = 0;
  for (let i = 0; i < words.length; i += 1) {
    const test = line ? `${line} ${words[i]}` : words[i];
    if (g.measureText(test).width > maxW && line) {
      n += 1;
      if (n === maxLines) {
        let cut = line;
        while (g.measureText(`${cut}…`).width > maxW && cut.length > 1) cut = cut.slice(0, -1);
        g.fillText(`${cut}…`, x, y);
        return y;
      }
      g.fillText(line, x, y);
      y += lineH;
      line = words[i];
    } else line = test;
  }
  g.fillText(line, x, y);
  return y;
}

/** One-line text cut to fit. */
function fit(g, text, x, y, maxW) {
  let t = String(text);
  if (g.measureText(t).width <= maxW) { g.fillText(t, x, y); return; }
  while (g.measureText(`${t}…`).width > maxW && t.length > 1) t = t.slice(0, -1);
  g.fillText(`${t}…`, x, y);
}

/** Sets the largest bold font, from `max` down to `min`, at which `text` fits in `maxW`; returns the size. */
function sizeToFit(g, text, maxW, max, min) {
  let size = max;
  font(g, size, 800);
  while (size > min && g.measureText(text).width > maxW) { size -= 2; font(g, size, 800); }
  return size;
}

/** A big number with its unit and a small label under it. */
function bigStat(g, x, y, value, unit, label, size = 132) {
  font(g, size, 800);
  g.fillStyle = INK;
  g.fillText(value, x, y);
  const w = g.measureText(value).width;
  if (unit) {
    font(g, 44, 700);
    g.fillStyle = MUTED;
    g.fillText(unit, x + w + 12, y);
  }
  font(g, 32, 600);
  g.fillStyle = MUTED;
  g.fillText(label.toUpperCase(), x, y + 58);
}

/** The foot of a card: the person's name or handle if they set one, then "Tracked with Lift Log". */
function footer(g, accent, handle = '') {
  g.fillStyle = hexA(accent, 0.9);
  g.fillRect(M, H - 150, 56, 6);
  let x = M;
  const name = String(handle ?? '').trim();
  if (name) {
    font(g, 32, 800);
    g.fillStyle = INK;
    fit(g, name, x, H - 96, (W - 2 * M) * 0.55);
    x += Math.min(g.measureText(name).width, (W - 2 * M) * 0.55) + 22;
    font(g, 30, 600);
    g.fillStyle = HINT;
    g.fillText('·', x, H - 96);
    x += 30;
  }
  font(g, 30, 600);
  g.fillStyle = HINT;
  g.fillText('Tracked with Lift Log', x, H - 96);
}

const toBlob = (c) => new Promise((res) => c.toBlob(res, 'image/png'));

/**
 * @param {{ dayName: string, date: string, sets: number, volume: number, unit?: 'kg'|'lb', minutes: number|null,
 *   lines: {name: string, sets: string, loads?: number[]}[], records: {label: string, value: string, name: string}[],
 *   handle?: string }} w
 */
export async function drawWorkoutCard(w) {
  await document.fonts?.ready;
  const accent = css('--accent-vivid', '#7ee2a8');
  const [c, g] = canvas(accent);
  brand(g, accent);

  // Date and day name.
  font(g, 34, 700);
  g.fillStyle = accent;
  g.fillText(w.date.toUpperCase(), M, 300);
  font(g, 104, 800);
  g.fillStyle = INK;
  let y = wrap(g, w.dayName, M, 412, W - 2 * M, 112, 2);

  // The three big numbers.
  y += 210;
  const stats = [[String(w.sets), '', 'Sets'], [totalText(w.volume), w.unit ?? 'kg', 'Volume']];
  if (w.minutes) stats.push([String(w.minutes), 'min', 'Time']);
  const colW = (W - 2 * M) / stats.length;
  stats.forEach(([v, u, l], i) => bigStat(g, M + i * colW, y, v, u, l, stats.length === 3 ? 112 : 132));
  // Thin dividers between them.
  g.fillStyle = 'rgba(255,255,255,0.08)';
  for (let i = 1; i < stats.length; i += 1) g.fillRect(M + i * colW - 28, y - 100, 2, 170);
  y += 120;

  // Records stamp.
  if (w.records.length) {
    const rows = w.records.slice(0, 3);
    const boxH = 110 + rows.length * 66;
    roundRect(g, M - 8, y, W - 2 * M + 16, boxH, 40);
    g.fillStyle = 'rgba(126, 226, 168, 0.10)';
    g.fill();
    g.strokeStyle = 'rgba(126, 226, 168, 0.45)';
    g.lineWidth = 2;
    g.stroke();
    // Pill
    font(g, 30, 800);
    const pill = w.records.length === 1 ? '★  NEW RECORD' : `★  ${w.records.length} NEW RECORDS`;
    const pw = g.measureText(pill).width + 48;
    roundRect(g, M + 28, y + 30, pw, 56, 28);
    g.fillStyle = GOOD;
    g.fill();
    g.fillStyle = '#0b1a12';
    g.fillText(pill, M + 52, y + 69);
    rows.forEach((r, i) => {
      const ry = y + 140 + i * 66;
      font(g, 36, 700);
      g.fillStyle = INK;
      const val = r.value;
      const vw = g.measureText(val).width;
      g.fillText(val, W - M - 28 - vw, ry);
      font(g, 34, 500);
      g.fillStyle = MUTED;
      fit(g, `${r.name} · ${r.label}`, M + 28, ry, W - 2 * M - 80 - vw);
    });
    y += boxH + 64;
  } else {
    y += 24;
  }

  // Exercises: name, sets, and a little bar per set.
  const lines = w.lines;
  const room = H - 190 - y;
  const rowH = lines.length > 6 ? 100 : 118;
  const fitN = Math.max(1, Math.floor(room / rowH));
  const shown = lines.length > fitN ? lines.slice(0, fitN - 1) : lines;
  for (const l of shown) {
    const loads = (l.loads ?? []).filter((v) => v > 0);
    const barsW = loads.length ? Math.min(220, loads.length * 34) : 0;
    font(g, 42, 700);
    g.fillStyle = INK;
    fit(g, l.name, M, y + 46, W - 2 * M - barsW - 30);
    font(g, 34, 500);
    g.fillStyle = MUTED;
    fit(g, l.sets, M, y + (rowH === 118 ? 94 : 86), W - 2 * M - barsW - 30);
    if (loads.length) {
      const max = Math.max(...loads);
      const step = barsW / loads.length;
      loads.slice(0, 8).forEach((v, i) => {
        const bh = 18 + (v / max) * 62;
        const bh2 = rowH === 118 ? bh : bh * 0.85;
        roundRect(g, W - M - barsW + i * step + 6, y + (rowH === 118 ? 96 : 86) - bh2, step - 12, bh2, 6);
        g.fillStyle = accent;
        g.fill();
      });
    }
    g.fillStyle = 'rgba(255,255,255,0.06)';
    g.fillRect(M, y + rowH - 6, W - 2 * M, 2);
    y += rowH;
  }
  if (shown.length < lines.length) {
    font(g, 34, 600);
    g.fillStyle = MUTED;
    g.fillText(`+ ${lines.length - shown.length} more`, M, y + 50);
  }
  footer(g, accent, w.handle);
  return c;
}

/** A smooth line through the points that never overshoots them (monotone cubic, Fritsch–Carlson). */
function smooth(g, pts) {
  const n = pts.length;
  g.moveTo(pts[0][0], pts[0][1]);
  if (n === 2) { g.lineTo(pts[1][0], pts[1][1]); return; }
  const dx = [];
  const m = [];
  for (let i = 0; i < n - 1; i += 1) {
    dx.push(pts[i + 1][0] - pts[i][0] || 1e-6);
    m.push((pts[i + 1][1] - pts[i][1]) / (dx[i]));
  }
  const t = [m[0]];
  for (let i = 1; i < n - 1; i += 1) t.push(m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2);
  t.push(m[n - 2]);
  for (let i = 0; i < n - 1; i += 1) {
    if (m[i] === 0) { t[i] = 0; t[i + 1] = 0; continue; }
    const a = t[i] / m[i];
    const b = t[i + 1] / m[i];
    const h = a * a + b * b;
    if (h > 9) { const k = 3 / Math.sqrt(h); t[i] = k * a * m[i]; t[i + 1] = k * b * m[i]; }
  }
  for (let i = 0; i < n - 1; i += 1) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[i + 1];
    const d = dx[i] / 3;
    g.bezierCurveTo(x0 + d, y0 + t[i] * d, x1 - d, y1 - t[i + 1] * d, x1, y1);
  }
}

/** One body view (front or back) at x, y, `scale` times its 100 × 210 drawing. */
function bodyView(g, map, roles, accent, x, y, scale) {
  const draw = (sh) => {
    g.beginPath();
    if (sh.t === 'ellipse') g.ellipse(sh.cx, sh.cy, sh.rx, sh.ry, 0, 0, Math.PI * 2);
    else if (sh.t === 'rect') { roundRect(g, sh.x, sh.y, sh.w, sh.h, Math.min(sh.r, sh.w / 2, sh.h / 2)); }
    else if (sh.t === 'poly') {
      const p = sh.pts.split(/\s+/).map((xy) => xy.split(',').map(Number));
      g.moveTo(p[0][0], p[0][1]);
      for (const [px, py] of p.slice(1)) g.lineTo(px, py);
      g.closePath();
    }
    if (sh.t === 'path') g.fill(new Path2D(sh.d)); else g.fill();
  };
  g.save();
  g.translate(x, y);
  g.scale(scale, scale);
  g.fillStyle = 'rgba(255,255,255,0.12)';
  BASE.forEach(draw);
  for (const [m, shapes] of Object.entries(map)) {
    const role = roles[m];
    if (role === 'primary') { g.shadowColor = hexA(accent, 0.7); g.shadowBlur = 6; } else g.shadowBlur = 0;
    g.fillStyle = role === 'primary' ? accent : role === 'secondary' ? hexA(accent, 0.55) : 'rgba(255,255,255,0.16)';
    shapes.forEach(draw);
  }
  g.restore();
}

const DAY = 86_400_000;
/** "9 weeks", "12 days", "4 months" between two dates. */
function span(from, to) {
  const days = Math.max(1, Math.round((Date.parse(to) - Date.parse(from)) / DAY));
  if (days < 14) return `${days} ${days === 1 ? 'day' : 'days'}`;
  const weeks = Math.round(days / 7);
  if (weeks <= 20) return `${weeks} weeks`;
  return `${Math.round(days / 30.4)} months`;
}

/**
 * The headline under the lift's name, from its chart points.
 * @returns {{ text: string, newBest: boolean }}
 */
export function milestoneOf(points, unit, lowerIsBetter = false) {
  const r1 = (n) => Math.round(n * 10) / 10;
  if (points.length === 0) return { text: '', newBest: false };
  const first = points[0];
  const last = points.at(-1);
  const earlier = points.slice(0, -1).map((p) => p.value);
  const newBest = earlier.length > 0 && (lowerIsBetter ? last.value < Math.min(...earlier) : last.value > Math.max(...earlier));
  if (points.length === 1) return { text: 'First workout logged', newBest: false };
  const diff = r1(last.value - first.value);
  const better = lowerIsBetter ? diff < 0 : diff > 0;
  if (better) {
    const amount = `${diff > 0 ? '+' : '−'}${Math.abs(diff)} ${unit}`;
    return { text: `${lowerIsBetter ? `${amount} assistance` : amount} in ${span(first.date, last.date)}`, newBest };
  }
  if (diff === 0) return { text: `Holding steady at ${r1(last.value)} ${unit}`, newBest };
  return { text: `${points.length} workouts logged`, newBest };
}

/**
 * @param {{ name: string, title: string, unit: string, points: {date: string, value: number}[], lowerIsBetter?: boolean,
 *   muscles?: Record<string, 'primary'|'secondary'>, muscleNames?: string[],
 *   records?: {label: string, value: string}[], handle?: string }} l
 */
export async function drawLiftCard(l) {
  await document.fonts?.ready;
  const accent = css('--accent-vivid', '#7ee2a8');
  const [c, g] = canvas(accent);
  brand(g, accent);
  const pts = l.points;
  const first = pts[0];
  const last = pts.at(-1);
  const r1 = (n) => Math.round(n * 10) / 10;
  const muscles = l.muscles ?? {};
  const hasBody = Object.keys(muscles).length > 0;

  // Kicker: PROGRESS · the main muscles.
  font(g, 34, 700);
  g.fillStyle = accent;
  fit(g, ['PROGRESS', ...(l.muscleNames ?? []).slice(0, 3).map((n) => n.toUpperCase())].join('  ·  '), M, 290, W - 2 * M);
  font(g, 92, 800);
  g.fillStyle = INK;
  let y = wrap(g, l.name, M, 392, W - 2 * M, 100, 2);

  // Milestone headline, with a "new best" tag beside it when the last workout was the best yet.
  const ms = milestoneOf(pts, l.unit, l.lowerIsBetter);
  y += 92;
  font(g, 52, 800);
  g.fillStyle = accent;
  let tagX = M;
  if (ms.text) {
    const room = W - 2 * M - (ms.newBest ? 250 : 0);
    fit(g, ms.text, M, y, room);
    tagX = M + Math.min(g.measureText(ms.text).width, room) + 24;
  }
  if (ms.newBest) {
    font(g, 28, 800);
    const tag = '★ NEW BEST';
    const tw = g.measureText(tag).width + 36;
    roundRect(g, tagX, y - 42, tw, 50, 25);
    g.fillStyle = GOOD;
    g.fill();
    g.fillStyle = '#0b1a12';
    g.fillText(tag, tagX + 18, y - 8);
  }

  // Now, with the change since the first workout as a percentage.
  y += 210;
  bigStat(g, M, y, String(r1(last.value)), l.unit, l.title, 150);
  const diff = last.value - first.value;
  if (pts.length > 1 && diff !== 0 && first.value !== 0) {
    const better = l.lowerIsBetter ? diff < 0 : diff > 0;
    const pct = Math.round(Math.abs(diff / first.value) * 100);
    const txt = `${diff > 0 ? '▲' : '▼'} ${pct}%`;
    font(g, 44, 800);
    const pw = g.measureText(txt).width + 56;
    const px = W - M - pw;
    roundRect(g, px, y - 100, pw, 76, 38);
    g.fillStyle = better ? GOOD : '#f2a285';
    g.fill();
    g.fillStyle = better ? '#0b1a12' : '#2a1409';
    g.fillText(txt, px + 28, y - 46);
    font(g, 30, 600);
    g.fillStyle = MUTED;
    const since = `since ${shortDate(first.date)}`;
    g.fillText(since, W - M - g.measureText(since).width, y + 10);
  }

  // The bottom panel (body figure and records) sits above the footer; the chart fills the space between.
  const panelH = hasBody ? 420 : 250;
  const panelTop = H - 190 - panelH;
  const top = y + 130;
  const bottom = panelTop - 110;
  const left = M;
  const right = W - M;
  const vals = pts.map((p) => p.value);
  let lo = Math.min(...vals);
  let hi = Math.max(...vals);
  if (hi === lo) { lo -= 1; hi += 1; }
  const pad = (hi - lo) * 0.12;
  lo -= pad; hi += pad;
  const t0 = Date.parse(first.date);
  const t1 = Date.parse(last.date);
  const x = (p, i) => (pts.length === 1 ? (left + right) / 2 : t1 === t0 ? left + (i / (pts.length - 1)) * (right - left) : left + ((Date.parse(p.date) - t0) / (t1 - t0)) * (right - left));
  const yv = (v) => bottom - ((v - lo) / (hi - lo)) * (bottom - top);
  const xy = pts.map((p, i) => [x(p, i), yv(p.value)]);

  g.strokeStyle = 'rgba(255,255,255,0.07)';
  g.lineWidth = 2;
  for (let k = 0; k <= 4; k += 1) { const gy = top + ((bottom - top) * k) / 4; g.beginPath(); g.moveTo(left, gy); g.lineTo(right, gy); g.stroke(); }

  if (xy.length > 1) {
    g.beginPath();
    smooth(g, xy);
    g.lineTo(xy.at(-1)[0], bottom);
    g.lineTo(xy[0][0], bottom);
    g.closePath();
    const fill = g.createLinearGradient(0, top, 0, bottom);
    fill.addColorStop(0, hexA(accent, 0.35));
    fill.addColorStop(1, hexA(accent, 0));
    g.fillStyle = fill;
    g.fill();
    g.save();
    g.shadowColor = hexA(accent, 0.8);
    g.shadowBlur = 36;
    g.beginPath();
    smooth(g, xy);
    g.strokeStyle = accent;
    g.lineWidth = 9;
    g.lineJoin = 'round';
    g.lineCap = 'round';
    g.stroke();
    g.restore();
  }
  const dot = ([px, py], r) => { g.beginPath(); g.arc(px, py, r, 0, Math.PI * 2); g.fill(); };
  g.fillStyle = '#0b0d0c'; dot(xy.at(-1), 22);
  g.fillStyle = accent; dot(xy.at(-1), 14);
  if (xy.length > 1) { g.fillStyle = MUTED; dot(xy[0], 9); }

  font(g, 30, 600);
  g.fillStyle = MUTED;
  g.fillText(shortDate(first.date), left, bottom + 52);
  const endLabel = shortDate(last.date);
  g.fillText(endLabel, right - g.measureText(endLabel).width, bottom + 52);

  // Bottom panel.
  roundRect(g, M - 8, panelTop, W - 2 * M + 16, panelH, 40);
  g.fillStyle = 'rgba(255,255,255,0.035)';
  g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.08)';
  g.lineWidth = 2;
  g.stroke();

  const records = (l.records ?? []).slice(0, 3);
  let rx = M + 32;
  let rw = W - 2 * M - 64;
  if (hasBody) {
    // Front and back, side by side, with a small key.
    const scale = 1.62;
    const bw = 100 * scale;
    const by = panelTop + (panelH - 210 * scale) / 2 + 6;
    bodyView(g, FRONT, muscles, accent, M + 20, by, scale);
    bodyView(g, BACK, muscles, accent, M + 20 + bw + 6, by, scale);
    rx = M + 20 + 2 * bw + 56;
    rw = W - M - 32 - rx;
    g.fillStyle = 'rgba(255,255,255,0.08)';
    g.fillRect(rx - 26, panelTop + 40, 2, panelH - 80);
  }
  if (records.length) {
    if (hasBody) {
      // Stacked: label over value.
      const rowH = (panelH - 70) / records.length;
      records.forEach((r, i) => {
        const ty = panelTop + 36 + i * rowH;
        font(g, 26, 700);
        g.fillStyle = MUTED;
        fit(g, r.label.toUpperCase(), rx, ty + 30, rw);
        sizeToFit(g, r.value, rw, 54, 36);
        g.fillStyle = INK;
        g.fillText(r.value, rx, ty + 88);
      });
    } else {
      // Side by side across the panel.
      const cw = rw / records.length;
      // One size for the row, so the three values line up.
      const size = Math.min(...records.map((r) => sizeToFit(g, r.value, cw - 24, 60, 34)));
      records.forEach((r, i) => {
        font(g, size, 800);
        g.fillStyle = INK;
        fit(g, r.value, rx + i * cw, panelTop + panelH / 2 + 10, cw - 24);
        font(g, 26, 700);
        g.fillStyle = MUTED;
        fit(g, r.label.toUpperCase(), rx + i * cw, panelTop + panelH / 2 + 56, cw - 24);
      });
    }
  }
  footer(g, accent, l.handle);
  return c;
}

/** A rounded panel with a faint edge. */
function panel(g, y, h) {
  roundRect(g, M - 8, y, W - 2 * M + 16, h, 40);
  g.fillStyle = 'rgba(255,255,255,0.035)';
  g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.08)';
  g.lineWidth = 2;
  g.stroke();
}

/**
 * @param {{ month: string, year: string, soFar?: boolean, workouts: number, volume: number, unit: string, records: number,
 *   sets: number, time: string, improved: {name: string, change: string, detail: string}|null,
 *   roles: Record<string, 'primary'|'secondary'>, muscles: {name: string, sets: number}[], handle?: string }} m
 */
export async function drawRecapCard(m) {
  await document.fonts?.ready;
  const accent = css('--accent-vivid', '#7ee2a8');
  const [c, g] = canvas(accent);
  brand(g, accent);

  font(g, 34, 700);
  g.fillStyle = accent;
  g.fillText(`MONTHLY RECAP  ·  ${m.year}`, M, 290);
  sizeToFit(g, m.month, W - 2 * M, 128, 90);
  g.fillStyle = INK;
  g.fillText(m.month, M, 420);
  if (m.soFar) { const w = g.measureText(m.month).width; font(g, 44, 700); g.fillStyle = MUTED; g.fillText('so far', M + w + 24, 420); }

  const stats = [[String(m.workouts), '', m.workouts === 1 ? 'Workout' : 'Workouts'], [totalText(m.volume), m.unit, 'Volume'], [String(m.records), '', m.records === 1 ? 'New best' : 'New bests']];
  // Spread by width, so a long total never touches the next number.
  const wide = (size) => stats.map(([v, u, l]) => {
    font(g, size, 800);
    let w = g.measureText(v).width;
    if (u) { font(g, 44, 700); w += 12 + g.measureText(u).width; }
    font(g, 32, 600);
    return Math.max(w, g.measureText(l.toUpperCase()).width);
  });
  let size = 112;
  while (size > 70 && wide(size).reduce((a, b) => a + b, 0) > W - 2 * M - 120) size -= 4;
  const ws = wide(size);
  const gap = Math.min(100, (W - 2 * M - ws.reduce((a, b) => a + b, 0)) / 2);
  const xs = [M, M + ws[0] + gap, M + ws[0] + ws[1] + 2 * gap];
  stats.forEach(([v, u, l], i) => bigStat(g, xs[i], 610, v, u, l, size));
  g.fillStyle = 'rgba(255,255,255,0.08)';
  for (const x of xs.slice(1)) g.fillRect(x - gap / 2, 510, 2, 170);

  // Most improved lift, or sets and time when nothing went up.
  const py = 760;
  panel(g, py, 250);
  if (m.improved) {
    font(g, 28, 800);
    g.fillStyle = GOOD;
    g.fillText('MOST IMPROVED', M + 32, py + 64);
    font(g, 72, 800);
    const cw = g.measureText(m.improved.change).width;
    g.fillStyle = GOOD;
    g.fillText(m.improved.change, W - M - 32 - cw, py + 150);
    const room = W - 2 * M - 100 - cw;
    sizeToFit(g, m.improved.name, room, 60, 40);
    g.fillStyle = INK;
    fit(g, m.improved.name, M + 32, py + 145, room);
    font(g, 34, 600);
    g.fillStyle = MUTED;
    fit(g, m.improved.detail, M + 32, py + 204, W - 2 * M - 64);
  } else {
    bigStat(g, M + 32, py + 140, String(m.sets), '', 'Working sets', 90);
    bigStat(g, M + 460, py + 140, m.time, '', 'Trained', 90);
  }

  // Body figure and the most trained muscles.
  const by = 1050;
  const bh = 670;
  panel(g, by, bh);
  const scale = 2.75;
  bodyView(g, FRONT, m.roles, accent, M + 14, by + (bh - 210 * scale) / 2, scale);
  bodyView(g, BACK, m.roles, accent, M + 14 + 100 * scale, by + (bh - 210 * scale) / 2, scale);
  const lx = M + 14 + 200 * scale + 34;
  const lw = W - M - 20 - lx;
  font(g, 26, 800);
  g.fillStyle = accent;
  fit(g, 'MOST TRAINED', lx, by + 78, lw);
  m.muscles.slice(0, 5).forEach((x, i) => {
    const ty = by + 150 + i * 104;
    sizeToFit(g, x.name, lw, 42, 30);
    g.fillStyle = i < 3 ? INK : MUTED;
    fit(g, x.name, lx, ty, lw);
    font(g, 28, 600);
    g.fillStyle = MUTED;
    g.fillText(`${x.sets} ${x.sets === 1 ? 'set' : 'sets'}`, lx, ty + 38);
  });
  footer(g, accent, m.handle);
  return c;
}

/** Saves or shares a drawn card. */
export async function shareCard(c, name) {
  return saveFile(name, await toBlob(c));
}
