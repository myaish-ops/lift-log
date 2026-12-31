import { render } from 'preact';
import { App } from './app.jsx';
import { startUpdates } from './lib/updates.js';
import { startViewportFit } from './lib/viewport.js';
import { startTheme } from './lib/theme.js';
import { startPressEffects } from './lib/press.js';
import { startSync } from './data/sync.js';
import { finishRedirectSignIn } from './data/cloud.js';
import { ACCOUNTS_ENABLED } from './config.js';
import { countOpen } from './lib/count.js';
import { refreshHistoryKeys } from './data/db.js';
import { DEMO } from './lib/demo.js';
import './styles/tokens.css';
import './styles/base.css';

startTheme();
startPressEffects();
const show = () => { render(<App />, document.getElementById('app')); startViewportFit(); };
if (DEMO) import('./data/demo.js').then((m) => m.seedDemo()).catch((e) => console.error('[liftlog] sample data', e)).then(show);
else {
  refreshHistoryKeys().catch((e) => console.error('[liftlog] history keys', e));
  show();
}
startUpdates();
countOpen().catch(() => {});
if (ACCOUNTS_ENABLED) {
  finishRedirectSignIn().catch((e) => console.error('[liftlog] sign-in redirect failed', e));
  startSync();
}
