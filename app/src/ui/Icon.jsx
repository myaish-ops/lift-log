// Line icons, one style everywhere. Decorative by default (aria-hidden);
// give icon-only buttons an aria-label instead.
const PATHS = {
  today: 'M6.5 6.5v11M17.5 6.5v11M3 9.5v5M21 9.5v5M6.5 12h11',
  history: 'M12 7v5l3 2',
  progress: 'M4 19h16M6 15l4-4 3 3 5-6',
  plans: 'M8 9h8M8 13h8M8 17h5',
  arrowRight: 'M5 12h14M13 6l6 6-6 6',
  up: 'M12 19V5M6 11l6-6 6 6',
  down: 'M12 5v14M6 13l6 6 6-6',
  flat: 'M5 12h14',
  plus: 'M12 5v14M5 12h14',
  rotate: 'M21 12a9 9 0 1 1-2.6-6.4M21 4v5h-5',
};

const EXTRA = {
  history: <circle cx="12" cy="12" r="9" />,
  plans: <rect x="4" y="4" width="16" height="16" rx="3" />,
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
