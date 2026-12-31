// Line icons, one style everywhere. Decorative by default (aria-hidden);
// give icon-only buttons an aria-label instead.
const PATHS = {
  today: 'M6.5 6.5v11M17.5 6.5v11M3 9.5v5M21 9.5v5M6.5 12h11',
  history: 'M12 7v5l3 2',
  progress: 'M4 19h16M6 15l4-4 3 3 5-6',
  plans: 'M8 9h8M8 13h8M8 17h5',
  arrowRight: 'M5 12h14M13 6l6 6-6 6',
  back: 'M15 6l-6 6 6 6',
  up: 'M12 19V5M6 11l6-6 6 6',
  down: 'M12 5v14M6 13l6 6 6-6',
  flat: 'M5 12h14',
  plus: 'M12 5v14M5 12h14',
  rotate: 'M21 12a9 9 0 1 1-2.6-6.4M21 4v5h-5',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  close: 'M6 6l12 12M18 6L6 18',
  repeat: 'M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3',
  target: 'M12 12h.01',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  timer: 'M12 9v4l2.5 2M9 2h6',
  star: 'M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z',
  list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  drop: 'M12 5v10M8 11l4 4 4-4M6 19h12',
  note: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 13h6M9 17h4',
  swap: 'M7 4L3 8l4 4M3 8h13M17 20l4-4-4-4M21 16H8',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  search: 'M20 20l-4.5-4.5',
  upload: 'M12 16V4M7 9l5-5 5 5M5 20h14',
  camera: 'M4 8h3l2-3h6l2 3h3v11H4zM12 17a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7',
  text: 'M5 6h14M5 11h14M5 16h9',
  edit: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  sparkle: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z',
  cloud: 'M7 18h10a4 4 0 0 0 .6-8 6 6 0 0 0-11.5 1.5A3.3 3.3 0 0 0 7 18z',
  sliders: 'M4 7h9M19 7h1M4 17h1M11 17h9',
  focus: 'M4 9V6a2 2 0 0 1 2-2h3M15 4h3a2 2 0 0 1 2 2v3M20 15v3a2 2 0 0 1-2 2h-3M9 20H6a2 2 0 0 1-2-2v-3M9 12h6',
  minus: 'M5 12h14',
  next: 'M9 6l6 6-6 6',
  flame: 'M12 3c1 3 4 4.5 4 9a4 4 0 0 1-8 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-5 0-8z',
};

const EXTRA = {
  history: <circle cx="12" cy="12" r="9" />,
  plans: <rect x="4" y="4" width="16" height="16" rx="3" />,
  target: (
    <>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="5" />
    </>
  ),
  sliders: <><circle cx="16" cy="7" r="3" /><circle cx="8" cy="17" r="3" /></>,
  timer: <circle cx="12" cy="13" r="8" />,
  search: <circle cx="11" cy="11" r="6.5" />,
};

export function Icon({ name, size = 22, strokeWidth = 2 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width={strokeWidth}
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {EXTRA[name]}
      <path d={PATHS[name]} />
    </svg>
  );
}
