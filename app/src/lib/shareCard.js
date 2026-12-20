// Story-sized share images (1080 × 1920), drawn on the phone. Nothing is uploaded: the image goes to
// the share sheet (Instagram, Messages, Save Image…) or downloads on a computer.
import { saveFile } from './saveFile.js';

const W = 1080;
const H = 1920;
const FONT = 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif';
const css = (name, fallback) => (getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback);

function canvas() {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#141917');
  bg.addColorStop(1, '#0a0c0b');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  // A soft glow of the accent colour in the corner.
  const glow = g.createRadialGradient(W, 0, 0, W, 0, 900);
  glow.addColorStop(0, `${css('--accent', '#7ee2a8')}33`);
  glow.addColorStop(1, 'transparent');
  g.fillStyle = glow;
  g.fillRect(0, 0, W, H);
  return [c, g];
}

const font = (g, size, weight = 700) => { g.font = `${weight} ${size}px ${FONT}`; };

/** Draws text, wrapping onto up to `maxLines` lines; returns the y below it. */
function wrap(g, text, x, y, maxW, lineH, maxLines = 2) {
  const words = String(text).split(/\s+/);
  let line = '';
  let lines = 0;
  for (let i = 0; i < words.length; i += 1) {
    const test = line ? `${line} ${words[i]}` : words[i];
    if (g.measureText(test).width > maxW && line) {
      lines += 1;
      if (lines === maxLines) { g.fillText(`${line}…`, x, y); return y + lineH; }
      g.fillText(line, x, y);
      y += lineH;
      line = words[i];
    } else line = test;
  }
  g.fillText(line, x, y);
  return y + lineH;
}

function header(g, kicker, title) {
  const accent = css('--accent', '#7ee2a8');
  font(g, 34, 800);
  g.fillStyle = accent;
  g.fillText('LIFT LOG', 90, 170);
  font(g, 34, 600);
  g.fillStyle = '#9aa39e';
  g.fillText(kicker.toUpperCase(), 90, 250);
  font(g, 88, 800);
  g.fillStyle = '#eef1ee';
  return wrap(g, title, 90, 350, W - 180, 100, 2);
}

function stat(g, x, y, value, unit, label) {
  font(g, 96, 800);
  g.fillStyle = '#eef1ee';
  g.fillText(value, x, y);
  const w = g.measureText(value).width;
  font(g, 40, 600);
  g.fillStyle = '#9aa39e';
  g.fillText(unit, x + w + 12, y);
  font(g, 34, 500);
  g.fillText(label, x, y + 56);
}

function footer(g) {
  font(g, 30, 500);
  g.fillStyle = '#6f7873';
  g.fillText('Logged with Lift Log', 90, H - 120);
}

const toBlob = (c) => new Promise((res) => c.toBlob(res, 'image/png'));
const kgText = (n) => (n >= 10000 ? `${Math.round(n / 100) / 10}k` : new Intl.NumberFormat('en-GB').format(Math.round(n)));

/**
 * @param {{ dayName: string, date: string, sets: number, volumeKg: number, minutes: number|null,
 *   lines: {name: string, sets: string}[], records: {label: string, value: string, name: string}[] }} w
 */
export async function drawWorkoutCard(w) {
  await document.fonts?.ready;
  const [c, g] = canvas();
  let y = header(g, w.date, w.dayName) + 40;
  stat(g, 90, y + 60, String(w.sets), 'sets', 'Working sets');
  stat(g, 420, y + 60, kgText(w.volumeKg), 'kg', 'Volume');
  if (w.minutes) stat(g, 790, y + 60, String(w.minutes), 'min', 'Time');
  y += 200;
  if (w.records.length) {
    const accent = css('--good', '#7ee2a8');
    g.fillStyle = 'rgba(126, 226, 168, 0.12)';
    const boxH = 90 + Math.min(3, w.records.length) * 70;
    g.beginPath(); g.roundRect?.(70, y, W - 140, boxH, 36); g.fill();
    font(g, 44, 800);
    g.fillStyle = accent;
    g.fillText(w.records.length === 1 ? '★ New record' : `★ ${w.records.length} new records`, 110, y + 70);
    font(g, 36, 600);
    g.fillStyle = '#eef1ee';
    w.records.slice(0, 3).forEach((r, i) => {
      g.fillText(`${r.name} · ${r.label} ${r.value}`.slice(0, 48), 110, y + 140 + i * 70);
    });
    y += boxH + 60;
  }
  for (const l of w.lines.slice(0, 8)) {
    if (y > H - 260) break;
    font(g, 44, 700);
    g.fillStyle = '#eef1ee';
    y = wrap(g, l.name, 90, y + 50, W - 180, 54, 1);
    font(g, 36, 500);
    g.fillStyle = '#9aa39e';
    g.fillText(l.sets, 90, y + 4);
    y += 40;
  }
  footer(g);
  return c;
}

/**
 * @param {{ name: string, title: string, unit: string, points: {date: string, value: number}[], best: string }} l
 */
export async function drawLiftCard(l) {
  await document.fonts?.ready;
  const [c, g] = canvas();
  const pts = l.points;
  const first = pts[0];
  const last = pts.at(-1);
  let y = header(g, 'Progress', l.name) + 40;
  stat(g, 90, y + 60, `${Math.round(last.value * 10) / 10}`, l.unit, l.title);
  const diff = Math.round((last.value - first.value) * 10) / 10;
  if (pts.length > 1 && diff !== 0) {
    font(g, 40, 700);
    g.fillStyle = css('--good', '#7ee2a8');
    g.fillText(`${diff > 0 ? '+' : '−'}${Math.abs(diff)} ${l.unit} since ${new Date(`${first.date}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`, 90, y + 190);
  }
  // The trend line.
  const top = y + 280;
  const bottom = H - 420;
  const vals = pts.map((p) => p.value);
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  const span = hi - lo || 1;
  const x = (i) => 90 + (pts.length === 1 ? (W - 180) / 2 : (i / (pts.length - 1)) * (W - 180));
  const yv = (v) => bottom - ((v - lo) / span) * (bottom - top);
  g.strokeStyle = '#2a302d';
  g.lineWidth = 2;
  for (let k = 0; k <= 3; k += 1) { const gy = top + ((bottom - top) * k) / 3; g.beginPath(); g.moveTo(90, gy); g.lineTo(W - 90, gy); g.stroke(); }
  const accent = css('--accent', '#7ee2a8');
  g.strokeStyle = accent;
  g.lineWidth = 8;
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.beginPath();
  pts.forEach((p, i) => (i ? g.lineTo(x(i), yv(p.value)) : g.moveTo(x(i), yv(p.value))));
  g.stroke();
  g.fillStyle = accent;
  g.beginPath(); g.arc(x(pts.length - 1), yv(last.value), 16, 0, Math.PI * 2); g.fill();
  font(g, 36, 500);
  g.fillStyle = '#9aa39e';
  g.fillText(`${pts.length} workouts · best ${l.best}`, 90, bottom + 90);
  footer(g);
  return c;
}

/** Saves or shares a drawn card. */
export async function shareCard(c, name) {
  return saveFile(name, await toBlob(c));
}
