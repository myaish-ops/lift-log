// One-series line chart over time, drawn in SVG at the width it's given.
// Tap or drag across it (or use the arrow keys) to read any point; "Show as a table" lists them all.
import { useEffect, useRef, useState } from 'preact/hooks';

const H = 190;
const PAD = { top: 16, right: 16, bottom: 26, left: 40 };
const dayMs = 86400000;
const toTime = (d) => Date.parse(`${d}T12:00:00Z`);
const monthFmt = new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' });
const dayFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const longFmt = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/** Clean axis ticks: 0, 20, 40… or 52.5, 55, 57.5… */
export function niceTicks(min, max, count = 4) {
  if (min === max) { min -= 1; max += 1; }
  const raw = (max - min) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const out = [];
  for (let v = lo; v <= hi + step / 2; v += step) out.push(Math.round(v * 100) / 100);
  return out;
}

const fmt = (v) => (Math.abs(v) >= 1000 ? `${Math.round(v / 100) / 10}k` : String(Math.round(v * 10) / 10));

/**
 * @param {{ points: {date:string, value:number, label?:string}[], unit: string, title: string, lowerIsBetter?: boolean }} props
 */
export function LineChart({ points, unit, title }) {
  const box = useRef(null);
  const [w, setW] = useState(340);
  const [sel, setSel] = useState(points.length - 1);
  const [table, setTable] = useState(false);

  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(([e]) => setW(Math.max(240, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => { setSel(points.length - 1); }, [points.length]);

  if (points.length === 0) return null;
  const times = points.map((p) => toTime(p.date));
  let t0 = Math.min(...times);
  let t1 = Math.max(...times);
  if (t1 - t0 < 7 * dayMs) { t0 -= 3 * dayMs; t1 += 3 * dayMs; }
  const values = points.map((p) => p.value);
  const ticks = niceTicks(Math.min(...values), Math.max(...values));
  const y0 = ticks[0];
  const y1 = ticks.at(-1);
  const plotW = w - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const x = (t) => PAD.left + ((t - t0) / (t1 - t0)) * plotW;
  const y = (v) => PAD.top + plotH - ((v - y0) / (y1 - y0 || 1)) * plotH;
  const xy = points.map((p, i) => [x(times[i]), y(p.value)]);
  const path = xy.map(([px, py], i) => `${i ? 'L' : 'M'}${px.toFixed(1)},${py.toFixed(1)}`).join('');
  const area = `${path}L${xy.at(-1)[0].toFixed(1)},${PAD.top + plotH}L${xy[0][0].toFixed(1)},${PAD.top + plotH}Z`;

  // Up to 4 date labels, spread across the range.
  const span = t1 - t0;
  const xTicks = [];
  for (let i = 0; i < 4; i += 1) xTicks.push(t0 + (span * (i + 0.5)) / 4);
  const xLabel = (t) => (span > 120 * dayMs ? monthFmt : dayFmt).format(new Date(t));

  const pick = (clientX) => {
    const r = box.current.getBoundingClientRect();
    const px = clientX - r.left;
    let best = 0;
    for (let i = 1; i < xy.length; i += 1) if (Math.abs(xy[i][0] - px) < Math.abs(xy[best][0] - px)) best = i;
    setSel(best);
  };
  const cur = points[Math.min(sel, points.length - 1)];
  const [cx, cy] = xy[Math.min(sel, points.length - 1)];
  const first = points[0];
  const change = cur.value - first.value;

  return (
    <div class="chart">
      <div class="chart-readout" aria-live="polite">
        <div class="chart-value">{fmt(cur.value)} <span class="muted">{unit}</span></div>
        <div class="muted small">{longFmt.format(new Date(toTime(cur.date)))}{cur.label ? ` · ${cur.label}` : ''}</div>
        {points.length > 1 && sel === points.length - 1 && (
          <div class="small chart-change">{change === 0 ? 'Same as your first logged workout' : `${change > 0 ? '+' : '−'}${fmt(Math.abs(change))} ${unit} since ${dayFmt.format(new Date(toTime(first.date)))}`}</div>
        )}
      </div>
      <div
        ref={box}
        class="chart-plot"
        tabIndex={0}
        role="img"
        aria-label={`${title}, ${points.length} workouts, from ${fmt(first.value)} to ${fmt(points.at(-1).value)} ${unit}. Use the arrow keys to read each point.`}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture?.(e.pointerId); pick(e.clientX); }}
        onPointerMove={(e) => { if (e.buttons || e.pointerType === 'mouse') pick(e.clientX); }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') { setSel((s) => Math.max(0, s - 1)); e.preventDefault(); }
          if (e.key === 'ArrowRight') { setSel((s) => Math.min(points.length - 1, s + 1)); e.preventDefault(); }
        }}
      >
        <svg width={w} height={H} viewBox={`0 0 ${w} ${H}`} aria-hidden="true">
          {ticks.map((t) => (
            <g key={t}>
              <line class="chart-grid" x1={PAD.left} x2={w - PAD.right} y1={y(t)} y2={y(t)} />
              <text class="chart-axis" x={PAD.left - 8} y={y(t) + 4} text-anchor="end">{fmt(t)}</text>
            </g>
          ))}
          {points.length > 1 && xTicks.map((t) => (
            <text key={t} class="chart-axis" x={x(t)} y={H - 6} text-anchor="middle">{xLabel(t)}</text>
          ))}
          {points.length > 1 && <path class="chart-area" d={area} />}
          {points.length > 1 && <path class="chart-line" d={path} />}
          <line class="chart-cross" x1={cx} x2={cx} y1={PAD.top} y2={PAD.top + plotH} />
          {points.length <= 40 && xy.map(([px, py], i) => <circle key={i} class="chart-dot" cx={px} cy={py} r={i === sel ? 5 : 3.5} />)}
          {points.length > 40 && <circle class="chart-dot" cx={cx} cy={cy} r={5} />}
        </svg>
      </div>
      <button class="link-btn small" aria-expanded={table} onClick={() => setTable((t) => !t)}>{table ? 'Hide table' : 'Show as a table'}</button>
      {table && (
        <table class="chart-table">
          <thead><tr><th scope="col">Date</th><th scope="col">{title} ({unit})</th><th scope="col">Sets</th></tr></thead>
          <tbody>
            {[...points].reverse().map((p) => (
              <tr key={p.sessionId ?? p.date}><td>{dayFmt.format(new Date(toTime(p.date)))}</td><td>{fmt(p.value)}</td><td class="muted">{p.label}</td></tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
