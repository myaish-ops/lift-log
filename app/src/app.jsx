import { useEffect } from 'preact/hooks';
import { useRoute } from './router.js';
import { TabBar } from './ui/TabBar.jsx';
import { Today, History, Progress, Plans } from './screens/Screens.jsx';

const SCREENS = { today: Today, history: History, progress: Progress, plans: Plans };
const TITLES = { today: 'Today', history: 'History', progress: 'Progress', plans: 'Plans' };

export function App() {
  const route = useRoute();
  const Screen = SCREENS[route];

  useEffect(() => {
    document.title = `${TITLES[route]} · Lift Log`;
    window.scrollTo(0, 0);
  }, [route]);

  return (
    <>
      <Screen />
      <TabBar route={route} />
    </>
  );
}
