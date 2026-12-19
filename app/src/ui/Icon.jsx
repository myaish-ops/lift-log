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
  timer: 'M12 9v4l2.5 2M9 2h6',
  star: 'M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z',
  list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  drop: 'M12 5v10M8 11l4 4 4-4M6 19h12',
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
  timer: <circle cx="12" cy="13" r="8" />,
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
