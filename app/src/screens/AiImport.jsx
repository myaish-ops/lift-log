// Read a photo or messy notes with AI. Needs the internet and a sign-in (so nobody can run up the AI bill).
import { useEffect, useState } from 'preact/hooks';
import { cloudReady, currentUser, sendCode, verifyCode, signOut, readPlanWithAi } from '../data/cloud.js';
import { draftFromRows, rowsFromAi } from '../data/planDraft.js';
import { listCustomExercises } from '../data/plans.js';
import { AI_DAILY_LIMIT, AI_IMPORT_ENABLED } from '../config.js';
import { Icon } from '../ui/Icon.jsx';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Shrinks a photo to at most 1600 px on its long side, as JPEG, and returns base64 without the data: prefix. */
async function photoToJpeg(file) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const url = canvas.toDataURL('image/jpeg', 0.85);
  return url.slice(url.indexOf(',') + 1);
}

export function AiImport({ onDraft }) {
  const [user, setUser] = useState(undefined);
  const [step, setStep] = useState('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [text, setText] = useState('');
  const [photo, setPhoto] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (AI_IMPORT_ENABLED) currentUser().then(setUser, () => setUser(null)); }, []);

  if (!AI_IMPORT_ENABLED || !cloudReady()) {
    return (
      <section class="card coming stack-3">
        <div class="row-gap"><Icon name="sparkle" size={18} /><h2 class="h2">Coming with accounts</h2></div>
        <p class="muted body">Reading a photo or messy notes with AI arrives with sign-in, in Stage 4. For now, type or paste your plan, or use the spreadsheet. Both are read on your phone.</p>
      </section>
    );
  }
  if (user === undefined) return <section class="card" aria-busy="true" />;

  const run = async (fn) => {
    setError('');
    setBusy(true);
    try { await fn(); } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  if (!user) {
    return (
      <section class="card stack-3">
        <div class="row-gap"><Icon name="sparkle" size={18} /><h2 class="h2">Sign in to use AI reading</h2></div>
        <p class="muted small">AI reading costs a little each time, so it needs a sign-in, with {AI_DAILY_LIMIT} reads a day. Everything else works without an account.</p>
        {step === 'email' ? (
          <>
            <label class="field">
              <span class="field-label">Email</span>
              <input class="text-input" type="email" inputmode="email" autocomplete="email" value={email} aria-invalid={!!error} onInput={(e) => { setEmail(e.currentTarget.value); setError(''); }} />
              {error && <span class="field-msg">{error}</span>}
            </label>
            <button class="btn-primary" disabled={busy} onClick={() => run(async () => {
              if (!EMAIL.test(email.trim())) throw new Error('Enter a valid email address');
              await sendCode(email.trim());
              setStep('code');
            })}>{busy ? 'Sending…' : 'Email me a code'}</button>
          </>
        ) : (
          <>
            <p class="body">We sent a 6-digit code to {email.trim()}.</p>
            <label class="field">
              <span class="field-label">Code</span>
              <input class="text-input" inputmode="numeric" autocomplete="one-time-code" maxLength={8} value={code} aria-invalid={!!error} onInput={(e) => { setCode(e.currentTarget.value.replace(/\D/g, '')); setError(''); }} />
              {error && <span class="field-msg">{error}</span>}
            </label>
            <button class="btn-primary" disabled={busy} onClick={() => run(async () => {
              if (code.length < 6) throw new Error('Enter the code from the email');
              setUser(await verifyCode(email.trim(), code));
            })}>{busy ? 'Checking…' : 'Sign in'}</button>
            <button class="link-btn" onClick={() => { setStep('email'); setCode(''); setError(''); }}>Use a different email</button>
          </>
        )}
      </section>
    );
  }

  const read = () => run(async () => {
    if (!photo && !text.trim()) throw new Error('Add a photo or paste your notes first');
    if (text.length > 20000) throw new Error('That text is very long. Paste one plan at a time.');
    const image = photo ? await photoToJpeg(photo) : null;
    const result = await readPlanWithAi({ text: text.trim() || null, image });
    const custom = await listCustomExercises();
    const { draft, issues } = draftFromRows(rowsFromAi(result), custom);
    const asked = (result.questions ?? []).map((q, i) => ({ row: 1000 + i, level: 'question', message: q }));
    await onDraft({ ...draft, name: result.plan_name ?? '' }, [...asked, ...issues]);
  });

  return (
    <section class="card stack-3">
      <div class="row-between">
        <div class="row-gap"><Icon name="sparkle" size={18} /><h2 class="h2">Read with AI</h2></div>
        <button class="link-btn" onClick={() => run(async () => { await signOut(); setUser(null); setStep('email'); })}>Sign out</button>
      </div>
      <p class="muted small">Signed in as {user.email}. A photo of a handwritten or printed plan works, or paste notes in any shape. You check everything before it's saved.</p>
      <label class={`btn-secondary file-btn${busy ? ' disabled' : ''}`}>
        <Icon name="camera" size={18} />{photo ? `Photo: ${photo.name}` : 'Take or choose a photo'}
        <input type="file" accept="image/*" disabled={busy} onChange={(e) => { setPhoto(e.currentTarget.files?.[0] ?? null); setError(''); }} />
      </label>
      {photo && <button class="link-btn" onClick={() => setPhoto(null)}>Remove photo</button>}
      <label class="field">
        <span class="field-label">Or paste your notes</span>
        <textarea class="text-input" value={text} placeholder={'e.g. mon chest/tris — bench 4 sets 6-8, inclines 3x10, flys, dips till failure…'} onInput={(e) => { setText(e.currentTarget.value); setError(''); }} />
      </label>
      {error && <span class="field-msg" role="status">{error}</span>}
      <button class="btn-primary" disabled={busy} onClick={read}>{busy ? 'Reading… (up to 30 s)' : 'Read my plan'}</button>
      <p class="muted small">Your photo or text is sent to Lift Log's server and an AI service to be read, and isn't kept there.</p>
    </section>
  );
}
