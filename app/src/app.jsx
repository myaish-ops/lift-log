import { useEffect, useState } from 'preact/hooks';
import { cloneElement } from 'preact';
import { useRoute, tabFor } from './router.js';
import { TabBar } from './ui/TabBar.jsx';
import { Today } from './screens/Today.jsx';
import { Logger } from './screens/Logger.jsx';
import { Summary } from './screens/Summary.jsx';
import { History } from './screens/Screens.jsx';
import { Progress, ExerciseProgress } from './screens/Progress.jsx';
import { Plans, PlanView, PlanEditor, ImportPlan } from './screens/PlanScreens.jsx';
import { Account } from './screens/Account.jsx';
import { Starters } from './screens/Starters.jsx';
import { MissedWorkout, BringHistory } from './screens/AddHistory.jsx';
import { Recap } from './screens/Recap.jsx';
import { SharedPlan } from './screens/SharedPlan.jsx';
import { Help } from './screens/Help.jsx';
import { Settings } from './screens/Settings.jsx';
import { Icon } from './ui/Icon.jsx';
import { DEMO, exitDemo } from './lib/demo.js';
import { updateReady, onUpdateReady, applyUpdate, BUSY_SCREENS } from './lib/updates.js';

const TITLES = {
  today: 'Today', history: 'History', progress: 'Progress', plans: 'Plans', log: 'Workout', summary: 'Summary', session: 'Session', plan: 'Plan', edit: 'Edit plan', import: 'Import', account: 'Account', exercise: 'Exercise', help: 'Help', shared: 'Shared plan', recap: 'Monthly recap', starters: 'Starter plans', missed: 'Missed workout', bring: 'Bring your history', settings: 'Settings',
};

// Screens with their own back button and text boxes or a workout in progress: no tab bar,
// so nothing fixed at the bottom jumps about when the keyboard or a photo picker opens.
const NO_TABS = new Set(['log', 'edit', 'import', 'account']);

// Shows once a new version has downloaded; never during a workout or while editing a plan.
function UpdatePill({ name }) {
  const [ready, setReady] = useState(updateReady());
  useEffect(() => onUpdateReady(setReady), []);
  if (!ready || BUSY_SCREENS.has(name)) return null;
  return (
    <button type="button" class="update-pill" onClick={applyUpdate}>
      <Icon name="rotate" size={16} /> New version ready · <strong>Update</strong>
    </button>
  );
}

export function App() {
  const { name, param } = useRoute();

  useEffect(() => {
    document.title = `${TITLES[name]} · Lift Log`;
    document.body.classList.toggle('no-tabs', NO_TABS.has(name));
    document.querySelector('main')?.scrollTo(0, 0);
  }, [name, param]);

  let screen;
  if (name === 'log' && param) screen = <Logger id={param} />;
  else if (name === 'summary' && param) screen = <Summary id={param} mode="summary" />;
  else if (name === 'session' && param) screen = <Summary id={param} mode="view" />;
  else if (name === 'history') screen = <History filter={param ? decodeURIComponent(param) : null} />;
  else if (name === 'plans') screen = <Plans />;
  else if (name === 'plan' && param) screen = <PlanView id={param} />;
  else if (name === 'edit' && param) screen = <PlanEditor id={param} />;
  else if (name === 'import') screen = <ImportPlan />;
  else if (name === 'account') screen = <Account />;
  else if (name === 'shared' && param) screen = <SharedPlan payload={param} />;
  else if (name === 'recap' && param) screen = <Recap month={param} />;
  else if (name === 'starters') screen = <Starters id={param} />;
  else if (name === 'missed') screen = <MissedWorkout />;
  else if (name === 'bring') screen = <BringHistory />;
  else if (name === 'settings') screen = <Settings />;
  else if (name === 'help') screen = <Help />;
  else if (name === 'progress') screen = <Progress />;
  else if (name === 'exercise' && param) screen = <ExerciseProgress id={decodeURIComponent(param)} />;
  else screen = <Today />;

  // A new key per screen, so each screen fades in fresh (CSS, and only without Reduce Motion).
  screen = cloneElement(screen, { key: `${name}/${param ?? ''}` });

  return (
    <>
      {DEMO && <div class="demo-bar"><span>Sample workouts, not yours</span><button type="button" onClick={exitDemo}>Exit</button></div>}
      {screen}
      <UpdatePill name={name} />
      {!NO_TABS.has(name) && <TabBar active={tabFor(name)} />}
    </>
  );
}
