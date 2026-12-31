"""Import this in a suite that tests the List workout view. New people get Focus, so each page opened by
the suite is told "list" as soon as the app's database exists (unless the suite picked a view itself)."""
from playwright.sync_api import Browser
PICK = """(() => { const go = () => { const again = () => setTimeout(go, 15); let q; try { q = indexedDB.open('liftlog'); } catch { return; }
  q.onupgradeneeded = () => q.transaction.abort(); // not made yet: leave that to the app
  q.onerror = (e) => { e.preventDefault(); again(); };
  q.onsuccess = () => { const d = q.result; if (!d.objectStoreNames.contains('meta')) { d.close(); return again(); }
    const st = d.transaction('meta', 'readwrite').objectStore('meta'); const g = st.get('workoutView'); g.onsuccess = () => { if (!g.result) st.put({ key: 'workoutView', value: 'list' }); d.close(); }; }; }; go(); })()"""
_new = Browser.new_context
def new_context(self, *a, **k):
    c = _new(self, *a, **k); c.add_init_script(PICK); return c
Browser.new_context = new_context
