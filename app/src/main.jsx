import { render } from 'preact';
import { App } from './app.jsx';
import { startUpdates } from './lib/updates.js';
import './styles/tokens.css';
import './styles/base.css';

render(<App />, document.getElementById('app'));
startUpdates();
