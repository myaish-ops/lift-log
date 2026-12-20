// Story-sized share images (1080 × 1920), drawn on the phone. Nothing is uploaded: the image goes to
// the share sheet (Instagram, Messages, Save Image…) or downloads on a computer.
// Look: bold numbers, clean layout, the person's accent colour.
import { saveFile } from './saveFile.js';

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
const kgText = (n) => (n >= 10000 ? `${Math.round(n / 100) / 10}k` : new Intl.NumberFormat('en-GB').format(Math.round(n)));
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

function footer(g, accent) {
  g.fillStyle = hexA(accent, 0.9);
  g.fillRect(M, H - 150, 56, 6);
  font(g, 30, 600);
  g.fillStyle = HINT;
  g.fillText('Tracked with Lift Log', M, H - 96);
}

const toBlob = (c) => new Promise((res) => c.toBlob(res, 'image/png'));

/**
 * @param {{ dayName: string, date: string, sets: number, volumeKg: number, minutes: number|null,
 *   lines: {name: string, sets: string, loads?: number[]}[], records: {label: string, value: string, name: string}[] }} w
 */
export async function drawWorkoutCard(w) {
  await document.fonts?.ready;
  const accent = css('--accent', '#7ee2a8');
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
  const stats = [[String(w.sets), '', 'Sets'], [kgText(w.volumeKg), 'kg', 'Volume']];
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
  footer(g, accent);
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

/**
 * @param {{ name: string, title: string, unit: string, points: {date: string, value: number}[], best: string, lowerIsBetter?: boolean }} l
 */
export async function drawLiftCard(l) {
  await document.fonts?.ready;
  const accent = css('--accent', '#7ee2a8');
  const [c, g] = canvas(accent);
  brand(g, accent);
  const pts = l.points;
  const first = pts[0];
  const last = pts.at(-1);
  const r1 = (n) => Math.round(n * 10) / 10;

  font(g, 34, 700);
  g.fillStyle = accent;
  g.fillText('PROGRESS', M, 300);
  font(g, 96, 800);
  g.fillStyle = INK;
  let y = wrap(g, l.name, M, 404, W - 2 * M, 104, 2);

  // Now, and the change since the first workout.
  y += 230;
  bigStat(g, M, y, String(r1(last.value)), l.unit, l.title, 168);
  const diff = r1(last.value - first.value);
  if (pts.length > 1 && diff !== 0) {
    const better = l.lowerIsBetter ? diff < 0 : diff > 0;
    const txt = `${diff > 0 ? '+' : '−'}${Math.abs(diff)} ${l.unit}`;
    font(g, 44, 800);
    const pw = g.measureText(txt).width + 56;
    const px = W - M - pw;
    roundRect(g, px, y - 108, pw, 76, 38);
    g.fillStyle = better ? GOOD : '#f2a285';
    g.fill();
    g.fillStyle = better ? '#0b1a12' : '#2a1409';
    g.fillText(txt, px + 28, y - 54);
    font(g, 30, 600);
    g.fillStyle = MUTED;
    const since = `since ${shortDate(first.date)}`;
    g.fillText(since, W - M - g.measureText(since).width, y + 2);
  }

  // The chart.
  const top = y + 170;
  const bottom = H - 460;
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
    // Fill under the line.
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
    // The line, with a glow.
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
  // End points.
  const dot = ([px, py], r) => { g.beginPath(); g.arc(px, py, r, 0, Math.PI * 2); g.fill(); };
  g.fillStyle = '#0b0d0c'; dot(xy.at(-1), 22);
  g.fillStyle = accent; dot(xy.at(-1), 14);
  if (xy.length > 1) { g.fillStyle = MUTED; dot(xy[0], 9); }

  // Start and end labels under the chart.
  font(g, 30, 600);
  g.fillStyle = MUTED;
  g.fillText(shortDate(first.date), left, bottom + 54);
  const endLabel = shortDate(last.date);
  g.fillText(endLabel, right - g.measureText(endLabel).width, bottom + 54);

  // Small stats row.
  const sy = bottom + 190;
  const cols = [[String(pts.length), 'Workouts'], [l.best, 'Best'], [`${r1(first.value)} ${l.unit}`, 'First']];
  const cw = (W - 2 * M) / 3;
  cols.forEach(([v, lab], i) => {
    font(g, 52, 800);
    g.fillStyle = INK;
    fit(g, v, M + i * cw, sy, cw - 24);
    font(g, 28, 600);
    g.fillStyle = MUTED;
    g.fillText(lab.toUpperCase(), M + i * cw, sy + 48);
  });
  footer(g, accent);
  return c;
}

/** Saves or shares a drawn card. */
export async function shareCard(c, name) {
  return saveFile(name, await toBlob(c));
}
