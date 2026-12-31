// A tiny hash router: #/today, #/log/<id>, #/summary/<id>, #/history, #/session/<id>, #/progress,
// #/plans, #/plan/<id>, #/edit/<id|new>, #/import, #/account, #/exercise/<history key>, #/help,
// #/shared/<plan link>, #/recap/<YYYY-MM>,
// #/starters/<id>, #/missed (add a past workout), #/bring (history from another app), #/settings.
// Hash routes work on any static host with no rewrite rules.
import { useEffect, useState } from 'preact/hooks';

export const TABS = ['today', 'history', 'progress', 'plans'];
const SCREENS = [...TABS, 'log', 'summary', 'session', 'plan', 'edit', 'import', 'account', 'exercise', 'help', 'shared', 'recap', 'starters', 'missed', 'bring', 'settings'];
const DEFAULT = 'today';

export function parseRoute(hash = window.location.hash) {
  const [name = '', param = null] = hash.replace(/^#\/?/, '').split(/[?]/)[0].split('/');
  return SCREENS.includes(name) ? { name, param } : { name: DEFAULT, param: null };
}

export function useRoute() {
  const [route, setRoute] = useState(parseRoute);
  useEffect(() => {
    const onChange = () => setRoute(parseRoute());
    window.addEventListener('hashchange', onChange);
    // The address can change while the app is still starting (a quick tap, a link opened as it
    // loads); that hashchange fired before this listener existed, so read the address again now.
    onChange();
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}

export const href = (name, param) => (param ? `#/${name}/${param}` : `#/${name}`);
export const go = (name, param) => { window.location.hash = href(name, param); };

/** Which tab a screen belongs to, for the tab bar. */
export const tabFor = (name) => ({ log: 'today', summary: 'today', session: 'history', plan: 'plans', edit: 'plans', import: 'plans', account: 'plans', help: 'plans', settings: 'today', shared: 'plans', starters: 'plans', missed: 'history', bring: 'history', recap: 'progress', exercise: 'progress' }[name] ?? name);
