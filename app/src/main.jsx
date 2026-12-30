import { render } from 'preact';
import { App } from './app.jsx';
import { startUpdates } from './lib/updates.js';
import { startViewportFit } from './lib/viewport.js';
import { startTheme } from './lib/theme.js';
import { startSync } from './data/sync.js';
import { finishRedirectSignIn } from './data/cloud.js';
import { ACCOUNTS_ENABLED } from './config.js';
import { countOpen } from './lib/count.js';
import { refreshHistoryKeys } from './data/db.js';
import './styles/tokens.css';
import './styles/base.css';

startTheme();
refreshHistoryKeys().catch((e) => console.error('[liftlog] history keys', e));
render(<App />, document.getElementById('app'));
startViewportFit();
startUpdates();
countOpen().catch(() => {});
if (ACCOUNTS_ENABLED) {
  finishRedirectSignIn().catch((e) => console.error('[liftlog] sign-in redirect failed', e));
  startSync();
}
