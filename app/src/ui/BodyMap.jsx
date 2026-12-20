// Front and back figure with the muscles shaded. An original, simplified drawing: each muscle is a
// few soft shapes, so the map reads at a glance on a phone.
//   mode "sets":   shade = hard sets this week (0 · 1–4 · 5–9 · 10–20 · over 20)
//   mode "roles":  main muscles full, helping muscles light (an exercise's page)
import { useState } from 'preact/hooks';
import { MUSCLES } from '../data/library.js';

const sym = (shape, cx, ...rest) => [shape(cx, ...rest), shape(100 - cx, ...rest)];
const el = (cx, cy, rx, ry) => ({ t: 'ellipse', cx, cy, rx, ry });
const rr = (x, y, w, h, r = 4) => ({ t: 'rect', x, y, w, h, r });
const poly = (pts) => ({ t: 'poly', pts });
const path = (d) => ({ t: 'path', d });

// Each view is 100 wide and 210 tall. Shapes per muscle.
const FRONT = {
  front_delts: sym(el, 31, 45, 7, 7),
  side_delts: sym(el, 24, 48, 4.5, 8),
  chest: [path('M49,40 C42,38 36,40 35,46 C35,54 40,58 49,57 Z'), path('M51,40 C58,38 64,40 65,46 C65,54 60,58 51,57 Z')],
  biceps: sym(el, 22, 68, 5.5, 12),
  forearms: sym(el, 18, 95, 4.5, 13),
  abs: [rr(43.5, 60, 6, 9, 2), rr(50.5, 60, 6, 9, 2), rr(43.5, 70, 6, 9, 2), rr(50.5, 70, 6, 9, 2), rr(44, 80, 5.5, 11, 2), rr(50.5, 80, 5.5, 11, 2)],
  obliques: [path('M37,62 L42,61 L42,90 L38,86 Z'), path('M63,62 L58,61 L58,90 L62,86 Z')],
  quads: sym(el, 40.5, 128, 8, 22),
  adductors: [rr(47, 112, 2.6, 26, 1.3), rr(50.4, 112, 2.6, 26, 1.3)],
};
const BACK = {
  traps: [poly('50,30 63,40 56,50 50,56 44,50 37,40')],
  rear_delts: sym(el, 31, 45, 7, 7),
  side_delts: sym(el, 24, 48, 4.5, 8),
  upper_back: [path('M42,50 L58,50 L56,64 L44,64 Z')],
  lats: [path('M36,50 C38,49 41,50 42,52 L44,66 L47,82 C42,80 38,72 36,62 Z'), path('M64,50 C62,49 59,50 58,52 L56,66 L53,82 C58,80 62,72 64,62 Z')],
  lower_back: [path('M46,68 L54,68 L56,92 L44,92 Z')],
  triceps: sym(el, 22, 68, 5.5, 12),
  forearms: sym(el, 18, 95, 4.5, 13),
  glutes: sym(el, 43, 104, 8.5, 9),
  hamstrings: sym(el, 41, 134, 7, 19),
  calves: sym(el, 41, 172, 5.5, 14),
};
// The rest of the body, drawn quietly underneath.
const BASE = [
  el(50, 16, 9.5, 11), rr(46, 25, 8, 10, 3),
  path('M30,40 C34,34 66,34 70,40 L66,64 L63,94 C56,98 44,98 37,94 L34,64 Z'),
  path('M37,92 L63,92 L66,110 C58,114 42,114 34,110 Z'),
  ...sym(el, 21.5, 76, 6.5, 33),
  ...sym(el, 41, 140, 8.5, 38), ...sym(el, 41, 197, 5.5, 6),
];

function Shape({ s, ...props }) {
  if (s.t === 'ellipse') return <ellipse cx={s.cx} cy={s.cy} rx={s.rx} ry={s.ry} {...props} />;
  if (s.t === 'rect') return <rect x={s.x} y={s.y} width={s.w} height={s.h} rx={s.r} {...props} />;
  if (s.t === 'path') return <path d={s.d} {...props} />;
  return <polygon points={s.pts} {...props} />;
}

export const SET_STEPS = [[0, 'None'], [1, '1–4'], [5, '5–9'], [10, '10–20'], [21, 'Over 20']];
export function setLevel(n) {
  if (!n) return 0;
  if (n < 5) return 1;
  if (n < 10) return 2;
  if (n <= 20) return 3;
  return 4;
}

/**
 * @param {{ mode: 'sets'|'roles', values: Record<string, number>|Record<string,'primary'|'secondary'>, label: string }} props
 */
export function BodyMap({ mode, values, label }) {
  const [picked, setPicked] = useState(null);
  const level = (m) => (mode === 'sets' ? setLevel(values[m] ?? 0) : values[m] === 'primary' ? 4 : values[m] === 'secondary' ? 2 : 0);
  const text = (m) => (mode === 'sets' ? `${MUSCLES[m]}: ${values[m] ?? 0} sets` : `${MUSCLES[m]}: ${values[m] === 'primary' ? 'main muscle' : values[m] === 'secondary' ? 'helps' : 'not worked'}`);
  const view = (name, map) => (
    <svg viewBox="0 0 100 210" class="body-view" aria-hidden="true">
      <g class="body-base">{BASE.map((s, i) => <Shape key={i} s={s} />)}</g>
      {Object.entries(map).map(([m, shapes]) => (
        <g key={m} class={`muscle lv${level(m)}${picked === m ? ' picked' : ''}`} onClick={() => setPicked(picked === m ? null : m)}>
          <title>{text(m)}</title>
          {shapes.map((s, i) => <Shape key={i} s={s} />)}
        </g>
      ))}
      <text x="50" y="208" class="body-caption">{name}</text>
    </svg>
  );
  const worked = Object.keys(MUSCLES).filter((m) => level(m) > 0);
  return (
    <figure class="body-map" role="img" aria-label={`${label}. ${worked.length ? worked.map(text).join('; ') : 'No muscles worked yet'}.`}>
      <div class="body-views">
        {view('Front', FRONT)}
        {view('Back', BACK)}
      </div>
      <figcaption class="body-legend" aria-hidden="true">
        {picked ? <span class="body-picked">{text(picked)}</span> : mode === 'sets'
          ? SET_STEPS.map(([n, l], i) => <span key={n} class="legend-item"><i class={`muscle-key lv${i}`} />{l}</span>)
          : [[4, 'Main'], [2, 'Helps']].map(([lv, l]) => <span key={l} class="legend-item"><i class={`muscle-key lv${lv}`} />{l}</span>)}
      </figcaption>
    </figure>
  );
}
