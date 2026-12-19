// Re-runs a database query whenever the data it reads changes.
import { useEffect, useState } from 'preact/hooks';
import { liveQuery } from 'dexie';

export function useLive(query, deps = []) {
  const [value, setValue] = useState(undefined);
  useEffect(() => {
    const sub = liveQuery(query).subscribe({
      next: setValue,
      error: (e) => console.error('[liftlog] query failed', e),
    });
    return () => sub.unsubscribe();
  }, deps);
  return value;
}
