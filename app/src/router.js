// A tiny hash router: #/today, #/history, #/progress, #/plans.
// Hash routes work on any static host with no rewrite rules.
import { useEffect, useState } from 'preact/hooks';

export const ROUTES = ['today', 'history', 'progress', 'plans'];
const DEFAULT = 'today';

export function currentRoute(hash = window.location.hash) {
  const name = hash.replace(/^#\/?/, '').split(/[/?]/)[0];
  return ROUTES.includes(name) ? name : DEFAULT;
}

export function useRoute() {
  const [route, setRoute] = useState(currentRoute());
  useEffect(() => {
    const onChange = () => setRoute(currentRoute());
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}

export const href = (name) => `#/${name}`;
