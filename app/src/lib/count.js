// Counts how often the app and shared links are used. Totals only: the phone remembers what it has
// already counted, and what's sent is one word ("open", "link_open"…), with no name, account or ID.
import { SUPABASE_URL, SUPABASE_KEY } from '../config.js';
import { DEMO } from './demo.js';
import { getMeta, setMeta } from '../data/db.js';

const SITES = { 'lift-log-v2.netlify.app': 'main', 'v2--lift-log-v2.netlify.app': 'test' };
const optedOut = () => navigator.globalPrivacyControl === true || navigator.doNotTrack === '1';

async function send(event) {
  const site = SITES[window.location.hostname];
  if (!site || DEMO || optedOut()) return false;
  try {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/count_visit`, {
      method: 'POST', keepalive: true, headers: { apikey: SUPABASE_KEY, 'content-type': 'application/json' }, body: JSON.stringify({ p_site: site, p_event: event }),
    });
    return r.ok;
  } catch { return false; } // offline: not counted
}

/** Counts something each time it happens. */
export const count = (event) => { send(event); };

/** Counts something once on this phone (for `tag`, if given). */
export async function countOnce(event, tag = 'ever') {
  const key = `counted:${event}`;
  const seen = (await getMeta(key)) ?? [];
  if (seen.includes(tag)) return;
  if (await send(event)) await setMeta(key, [...seen, tag].slice(-50));
}

/** The app was opened: once a day per phone, and once ever for a new phone. */
export async function countOpen() {
  await countOnce('open', new Date().toLocaleDateString('en-CA'));
  await countOnce('phone');
}
