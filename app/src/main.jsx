import { render } from 'preact';
import { App } from './app.jsx';
import { startUpdates } from './lib/updates.js';
import { startViewportFit } from './lib/viewport.js';
import { startSync } from './data/sync.js';
import { finishRedirectSignIn } from './data/cloud.js';
import { ACCOUNTS_ENABLED } from './config.js';
import './styles/tokens.css';
import './styles/base.css';

render(<App />, document.getElementById('app'));
startViewportFit();
startUpdates();
if (ACCOUNTS_ENABLED) {
  finishRedirectSignIn().catch((e) => console.error('[liftlog] sign-in redirect failed', e));
  startSync();
}
