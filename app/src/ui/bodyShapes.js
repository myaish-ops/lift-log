// The body figure's shapes, shared by the on-screen map and the share pictures.
// Each view is 100 wide and 210 tall: an original, simplified drawing.
const sym = (shape, cx, ...rest) => [shape(cx, ...rest), shape(100 - cx, ...rest)];
const el = (cx, cy, rx, ry) => ({ t: 'ellipse', cx, cy, rx, ry });
const rr = (x, y, w, h, r = 4) => ({ t: 'rect', x, y, w, h, r });
const poly = (pts) => ({ t: 'poly', pts });
const path = (d) => ({ t: 'path', d });

export const FRONT = {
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
export const BACK = {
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
export const BASE = [
  el(50, 16, 9.5, 11), rr(46, 25, 8, 10, 3),
  path('M30,40 C34,34 66,34 70,40 L66,64 L63,94 C56,98 44,98 37,94 L34,64 Z'),
  path('M37,92 L63,92 L66,110 C58,114 42,114 34,110 Z'),
  ...sym(el, 21.5, 76, 6.5, 33),
  ...sym(el, 41, 140, 8.5, 38), ...sym(el, 41, 172, 6, 25), ...sym(el, 40.5, 198, 6, 5.5),
];

