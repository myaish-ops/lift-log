// Account, sync and backup. The app works fully without an account; an account keeps the
// data safe and puts it on every device you sign in on.
import { useEffect, useState } from 'preact/hooks';
import {
  cloudReady, googleReady, currentUser, sendCode, verifyCode, signInWithGoogle, signOut, onAuthChange, deleteAccount,
} from '../data/cloud.js';
import {
  syncNow, syncStatus, onSyncStatus, pendingChanges, clearPhoneData, adoptPhoneForCurrentUser, pauseSync,
} from '../data/sync.js';
import { downloadBackup, downloadSetsCsv, readBackupFile, restoreBackup } from '../data/backup.js';
import { ACCOUNTS_ENABLED } from '../config.js';
import { DEMO } from '../lib/demo.js';
import { getMeta } from '../data/db.js';
import { Icon } from '../ui/Icon.jsx';
import { href } from '../router.js';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const accountsOn = () => ACCOUNTS_ENABLED && cloudReady();

/** The signed-in person, kept up to date. undefined while loading. */
export function useUser() {
  const [user, setUser] = useState(undefined);
  useEffect(() => {
    if (!accountsOn()) { setUser(null); return undefined; }
    let stop = () => {};
    currentUser().then(setUser, () => setUser(null));
    onAuthChange(setUser).then((fn) => { stop = fn; });
    return () => stop();
  }, []);
  return user;
}

function useSyncStatus() {
  const [s, setS] = useState(syncStatus());
  useEffect(() => onSyncStatus(setS), []);
  return s;
}

const timeAgo = (iso) => {
  if (!iso) return '';
  const mins = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const h = Math.round(mins / 60);
  return h < 24 ? `${h} h ago` : new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
};

// ---------- sign in ----------

export function SignIn({ intro }) {
  const [step, setStep] = useState('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const run = async (fn) => {
    setError('');
    setBusy(true);
    try { await fn(); } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  return (
    <div class="stack-3">
      {intro && <p class="muted body">{intro}</p>}
      {googleReady() && step === 'email' && (
        <>
          <button class="btn-secondary" disabled={busy} onClick={() => run(signInWithGoogle)}>Continue with Google</button>
          <div class="divider small muted">or with email</div>
        </>
      )}
      {step === 'email' ? (
        <>
          <label class="field">
            <span class="field-label">Email</span>
            <input class="text-input" type="email" inputmode="email" autocomplete="email" value={email} aria-invalid={!!error} onInput={(e) => { setEmail(e.currentTarget.value); setError(''); }} />
            {error && <span class="field-msg" role="status">{error}</span>}
          </label>
          <button class="btn-primary" disabled={busy} onClick={() => run(async () => {
            if (!EMAIL.test(email.trim())) throw new Error('Enter a valid email address');
            await sendCode(email.trim());
            setStep('code');
          })}>{busy ? 'Sending…' : 'Email me a code'}</button>
          <p class="muted small">No password: we email you a code each time you sign in on a new device.</p>
        </>
      ) : (
        <>
          <p class="body">We sent a code to <strong>{email.trim()}</strong>. It can take a minute to arrive.</p>
          <label class="field">
            <span class="field-label">Code</span>
            <input class="text-input" inputmode="numeric" autocomplete="one-time-code" maxLength={8} value={code} aria-invalid={!!error} onInput={(e) => { setCode(e.currentTarget.value.replace(/\D/g, '')); setError(''); }} />
            {error && <span class="field-msg" role="status">{error}</span>}
          </label>
          <button class="btn-primary" disabled={busy} onClick={() => run(async () => {
            if (code.length < 6) throw new Error('Enter the code from the email');
            await verifyCode(email.trim(), code);
            syncNow();
          })}>{busy ? 'Checking…' : 'Sign in'}</button>
          <div class="row-between">
            <button class="link-btn" onClick={() => { setStep('email'); setCode(''); setError(''); }}>Use a different email</button>
            <button class="link-btn" disabled={busy} onClick={() => run(() => sendCode(email.trim()))}>Send a new code</button>
          </div>
        </>
      )}
    </div>
  );
}

// ---------- the screen ----------

export function Account() {
  const user = useUser();
  return (
    <main class="screen">
      <header class="row-gap-12">
        <a class="icon-btn" href={href('plans')} aria-label="Back"><Icon name="back" size={20} /></a>
        <div class="stack-1">
          <div class="kicker">Your data</div>
          <h1 class="title">Account &amp; backup</h1>
        </div>
      </header>

      {!accountsOn() ? (
        <section class="card coming stack-2">
          <div class="row-gap"><Icon name="cloud" size={18} /><h2 class="h2">{DEMO ? 'No account in the sample' : 'Sign-in is almost ready'}</h2></div>
          <p class="muted body">{DEMO ? 'Accounts and syncing are switched off here, so sample workouts can\'t mix with yours. Tap Exit to go back to your own.' : 'Accounts and syncing between devices switch on once sign-in emails are set up. Until then, everything stays on this phone. Use a backup below to keep a copy.'}</p>
        </section>
      ) : user === undefined ? (
        <section class="card" aria-busy="true" />
      ) : user ? (
        <SignedIn user={user} />
      ) : (
        <section class="card stack-3">
          <div class="row-gap"><Icon name="cloud" size={18} /><h2 class="h2">Sign in to back up and sync</h2></div>
          <SignIn intro="Optional. With an account, your plans and workouts are kept safe and appear on every device you sign in on. What's already on this phone moves into your account." />
        </section>
      )}

      <Backup />
    </main>
  );
}

function SignedIn({ user }) {
  const s = useSyncStatus();
  const [owner, setOwner] = useState(undefined);
  const [leaving, setLeaving] = useState(null); // null | 'ask' | 'pending'
  const [pending, setPending] = useState(0);
  const [deleting, setDeleting] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Who this phone's data belongs to: re-read when a sync finishes, since the first sync claims it.
  useEffect(() => { getMeta('syncUser').then((o) => setOwner(o ?? null)); }, [user.id, s.state]);
  // One sync when the screen opens. (Not on every status change: that loops.)
  useEffect(() => { syncNow(); }, [user.id]);

  if (owner === undefined) return <section class="card" aria-busy="true" />;

  if (owner && owner !== user.id) {
    return (
      <section class="card card-warn stack-3" role="alert">
        <h2 class="h2">This phone has another account's data</h2>
        <p class="body">You're signed in as {user.email}, but the plans and workouts on this phone belong to a different account. They're safe in that account.</p>
        <p class="muted small">To use this phone with {user.email}, remove the other account's data from it. Your own data then loads from your account.</p>
        <div class="row-gap-8">
          <button class="btn-secondary grow" disabled={busy} onClick={async () => { setBusy(true); const resume = await pauseSync(); await signOut(); resume(); setBusy(false); }}>Sign out</button>
          <button class="btn-danger grow" disabled={busy} onClick={async () => { setBusy(true); await adoptPhoneForCurrentUser(); setOwner(user.id); setBusy(false); }}>Remove it and continue</button>
        </div>
      </section>
    );
  }

  const startLeaving = async () => {
    setError('');
    setBusy(true);
    try {
      if (navigator.onLine) await syncNow();
      const n = await pendingChanges();
      setPending(n);
      setLeaving(n > 0 ? 'pending' : 'ask');
    } finally {
      setBusy(false);
    }
  };

  const leave = async (removeFromPhone) => {
    setBusy(true);
    const resume = await pauseSync();
    try {
      await signOut();
      if (removeFromPhone) await clearPhoneData();
    } finally {
      resume();
      setBusy(false);
      setLeaving(null);
    }
  };

  const doDelete = async () => {
    setError('');
    setBusy(true);
    const resume = await pauseSync();
    try {
      await deleteAccount();
      await signOut().catch(() => {});
      await clearPhoneData();
      setDeleting(false);
    } catch (e) {
      setError(e.message);
    } finally {
      resume();
      setBusy(false);
    }
  };

  const statusLine = {
    syncing: 'Syncing…',
    offline: 'Offline. Changes are saved on this phone and sync when you’re back online.',
    error: s.message || 'Sync didn’t finish. It will try again.',
    idle: s.at ? `Synced ${timeAgo(s.at)}` : 'Ready to sync',
    'signed-out': 'Signed out',
  }[s.state] ?? '';

  return (
    <>
      <section class="card stack-3">
        <div class="row-between">
          <div class="stack-1">
            <div class="kicker">Signed in</div>
            <div class="name">{user.email}</div>
          </div>
          <Icon name="cloud" size={20} />
        </div>
        <div class={`sync-line ${s.state}`} role="status">{statusLine}</div>
        <button class="btn-secondary" disabled={s.state === 'syncing' || !navigator.onLine} onClick={() => syncNow()}>
          <Icon name="rotate" size={16} />Sync now
        </button>
        {!leaving && <button class="btn-ghost" disabled={busy} onClick={startLeaving}>Sign out</button>}
        {leaving === 'pending' && (
          <div class="card card-warn stack-3" role="alert">
            <div class="body">{pending} change{pending === 1 ? ' hasn’t' : 's haven’t'} reached your account yet, because you're offline. Signing out now keeps them on this phone only.</div>
            <div class="row-gap-8">
              <button class="btn-secondary grow" onClick={() => setLeaving(null)}>Stay signed in</button>
              <button class="btn-danger grow" disabled={busy} onClick={() => leave(false)}>Sign out anyway</button>
            </div>
          </div>
        )}
        {leaving === 'ask' && (
          <div class="card stack-3" role="alert">
            <div class="body">Everything is safe in your account. Keep a copy on this phone?</div>
            <p class="muted small">Remove it if someone else uses this phone. Signing in again brings it back.</p>
            <div class="row-gap-8">
              <button class="btn-secondary grow" disabled={busy} onClick={() => leave(false)}>Keep on phone</button>
              <button class="btn-secondary grow" disabled={busy} onClick={() => leave(true)}>Remove from phone</button>
            </div>
            <button class="link-btn" onClick={() => setLeaving(null)}>Cancel</button>
          </div>
        )}
      </section>

      <section class="card stack-3">
        <h2 class="h2">Delete account</h2>
        {!deleting ? (
          <>
            <p class="muted small">Deletes your account and every plan and workout in it, from all devices. Download a backup first if you might want them later.</p>
            <button class="btn-ghost" onClick={() => setDeleting(true)}><Icon name="trash" size={16} />Delete my account</button>
          </>
        ) : (
          <div class="stack-3" role="alert">
            <p class="body">This deletes {user.email} and all its data for good. It can't be undone.</p>
            <label class="field">
              <span class="field-label">Type DELETE to confirm</span>
              <input class="text-input" autocapitalize="characters" value={confirmText} onInput={(e) => setConfirmText(e.currentTarget.value)} />
            </label>
            {error && <span class="field-msg" role="status">{error}</span>}
            <div class="row-gap-8">
              <button class="btn-secondary grow" onClick={() => { setDeleting(false); setConfirmText(''); setError(''); }}>Keep my account</button>
              <button class="btn-danger grow" disabled={busy || confirmText.trim() !== 'DELETE'} onClick={doDelete}>{busy ? 'Deleting…' : 'Delete'}</button>
            </div>
          </div>
        )}
      </section>
    </>
  );
}

function Backup() {
  const [checked, setChecked] = useState(null);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [busy, setBusy] = useState(false);

  const choose = async (file) => {
    setError('');
    setDone('');
    setChecked(null);
    if (!file) return;
    const r = await readBackupFile(file);
    if (!r.ok) { setError(r.error); return; }
    setChecked(r);
  };

  const restore = async () => {
    setBusy(true);
    try {
      await restoreBackup(checked.backup);
      setDone(`Restored ${checked.plans} plan${checked.plans === 1 ? '' : 's'} and ${checked.workouts} workout${checked.workouts === 1 ? '' : 's'}.`);
      setChecked(null);
    } catch (e) {
      console.error('[liftlog] restore failed', e);
      setError('The backup could not be restored. Nothing was changed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section class="card stack-3">
      <h2 class="h2">Backup</h2>
      <p class="muted small">A backup file holds every plan and workout. The spreadsheet lists every set, for Excel or Google Sheets.</p>
      <div class="row-pair">
        <button class="btn-secondary grow" onClick={downloadBackup}><Icon name="down" size={16} />Backup (.json)</button>
        <button class="btn-secondary grow" onClick={downloadSetsCsv}><Icon name="down" size={16} />Sets (.csv)</button>
      </div>
      <label class="btn-ghost file-btn">
        <Icon name="upload" size={16} />Restore from a backup
        <input type="file" accept=".json,application/json" onChange={(e) => choose(e.currentTarget.files?.[0])} />
      </label>
      {error && <span class="field-msg" role="status">{error}</span>}
      {done && <span class="field-hint" role="status">{done}</span>}
      {checked && (
        <div class="card stack-3" role="alert">
          <div class="body">This backup has {checked.plans} plan{checked.plans === 1 ? '' : 's'} and {checked.workouts} finished workout{checked.workouts === 1 ? '' : 's'}.</div>
          <p class="muted small">They're added to what's on this phone. Anything with the same name in both is replaced by the backup's copy. Nothing else is removed.</p>
          <div class="row-gap-8">
            <button class="btn-secondary grow" onClick={() => setChecked(null)}>Cancel</button>
            <button class="btn-primary grow" disabled={busy} onClick={restore}>Restore</button>
          </div>
        </div>
      )}
    </section>
  );
}
