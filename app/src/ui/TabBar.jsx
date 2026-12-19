import { Icon } from './Icon.jsx';
import { href } from '../router.js';

const TABS = [
  { route: 'today', label: 'Today' },
  { route: 'history', label: 'History' },
  { route: 'progress', label: 'Progress' },
  { route: 'plans', label: 'Plans' },
];

export function TabBar({ active }) {
  return (
    <nav class="tabbar" aria-label="Main">
      {TABS.map((t) => (
        <a key={t.route} href={href(t.route)} aria-current={active === t.route ? 'page' : undefined}>
          <Icon name={t.route} />
          {t.label}
        </a>
      ))}
    </nav>
  );
}
