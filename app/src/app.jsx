import { useEffect } from 'preact/hooks';
import { useRoute, tabFor } from './router.js';
import { TabBar } from './ui/TabBar.jsx';
import { Today } from './screens/Today.jsx';
import { Logger } from './screens/Logger.jsx';
import { Summary } from './screens/Summary.jsx';
import { History, Progress } from './screens/Screens.jsx';
import { Plans, PlanView, PlanEditor, ImportPlan } from './screens/PlanScreens.jsx';
import { Account } from './screens/Account.jsx';

const TITLES = {
  today: 'Today', history: 'History', progress: 'Progress', plans: 'Plans', log: 'Workout', summary: 'Summary', session: 'Session', plan: 'Plan', edit: 'Edit plan', import: 'Import', account: 'Account',
};

export function App() {
  const { name, param } = useRoute();

  useEffect(() => {
    document.title = `${TITLES[name]} · Lift Log`;
    window.scrollTo(0, 0);
  }, [name, param]);

  let screen;
  if (name === 'log' && param) screen = <Logger id={param} />;
  else if (name === 'summary' && param) screen = <Summary id={param} mode="summary" />;
  else if (name === 'session' && param) screen = <Summary id={param} mode="view" />;
  else if (name === 'history') screen = <History />;
  else if (name === 'plans') screen = <Plans />;
  else if (name === 'plan' && param) screen = <PlanView id={param} />;
  else if (name === 'edit' && param) screen = <PlanEditor id={param} />;
  else if (name === 'import') screen = <ImportPlan />;
  else if (name === 'account') screen = <Account />;
  else if (name === 'progress') screen = <Progress />;
  else screen = <Today />;

  return (
    <>
      {screen}
      {name !== 'log' && <TabBar active={tabFor(name)} />}
    </>
  );
}
