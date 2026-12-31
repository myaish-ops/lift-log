// Front and back figure with the muscles shaded. An original, simplified drawing: each muscle is a
// few soft shapes, so the map reads at a glance on a phone.
//   mode "sets":   shade = hard sets this week (0 · 1–4 · 5–9 · 10–20 · over 20)
//   mode "roles":  main muscles full, helping muscles light (an exercise's page)
import { useState } from 'preact/hooks';
import { MUSCLES } from '../data/library.js';

import { FRONT, BACK, BASE } from './bodyShapes.js';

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
export function BodyMap({ mode, values, label, names = ['Main', 'Helps'] }) {
  const [picked, setPicked] = useState(null);
  const level = (m) => (mode === 'sets' ? setLevel(values[m] ?? 0) : values[m] === 'primary' ? 4 : values[m] === 'secondary' ? 2 : 0);
  const text = (m) => (mode === 'sets' ? `${MUSCLES[m]}: ${values[m] ?? 0} sets` : `${MUSCLES[m]}: ${values[m] === 'primary' ? names[0] === 'Main' ? 'main muscle' : names[0].toLowerCase() : values[m] === 'secondary' ? names[1].toLowerCase() : 'not worked'}`);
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
          : [[4, names[0]], [2, names[1]]].map(([lv, l]) => <span key={l} class="legend-item"><i class={`muscle-key lv${lv}`} />{l}</span>)}
      </figcaption>
    </figure>
  );
}

/** Today's muscles, small and quiet: main ones bright, helpers softer. No legend, nothing to tap. */
export function DayBody({ roles }) {
  const worked = Object.keys(roles).filter((m) => MUSCLES[m]);
  if (!worked.length) return null;
  const main = worked.filter((m) => roles[m] === 'primary');
  return (
    <div class="day-body" role="img" aria-label={`Today's muscles: ${(main.length ? main : worked).map((m) => MUSCLES[m].toLowerCase()).join(', ')}`}>
      {[FRONT, BACK].map((map, k) => (
        <svg key={k} viewBox="6 2 88 204" aria-hidden="true">
          <g class="body-base">{BASE.map((s, i) => <Shape key={i} s={s} />)}</g>
          {Object.entries(map).map(([m, shapes]) => <g key={m} class={`day-${roles[m] ?? 'rest'}`}>{shapes.map((s, i) => <Shape key={i} s={s} />)}</g>)}
        </svg>
      ))}
    </div>
  );
}
