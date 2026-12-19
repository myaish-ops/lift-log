// Read a photo or messy notes with AI. Needs the internet and a sign-in (so nobody can run up the AI bill).
import { useEffect, useState } from 'preact/hooks';
import { cloudReady, readPlanWithAi } from '../data/cloud.js';
import { SignIn, useUser } from './Account.jsx';
import { draftFromRows, draftFromText, rowsFromAi } from '../data/planDraft.js';
import { listCustomExercises } from '../data/plans.js';
import { AI_DAILY_LIMIT, AI_IMPORT_ENABLED, ACCOUNTS_ENABLED } from '../config.js';
import { Icon } from '../ui/Icon.jsx';


/**
 * Shrinks a photo to at most 1280 px on its long side, as JPEG, and returns base64 without the data: prefix.
 * That keeps handwriting readable while the upload stays small (about 150–300 KB).
 */
async function photoToJpeg(file) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const url = canvas.toDataURL('image/jpeg', 0.8);
  return url.slice(url.indexOf(',') + 1);
}

export function AiImport({ onDraft, initialText = '' }) {
  const user = useUser();
  const [text, setText] = useState(initialText);
  const [photo, setPhoto] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState('');

  if (!AI_IMPORT_ENABLED || !ACCOUNTS_ENABLED || !cloudReady()) {
    return (
      <section class="card coming stack-3">
        <div class="row-gap"><Icon name="sparkle" size={18} /><h2 class="h2">Coming with accounts</h2></div>
        <p class="muted body">Reading a photo or messy notes with AI switches on with sign-in. For now, type or paste your plan, or use the spreadsheet. Both are read on your phone.</p>
      </section>
    );
  }
  if (user === undefined) return <section class="card" aria-busy="true" />;

  const run = async (fn) => {
    setError('');
    setBusy(true);
    try { await fn(); } catch (e) { setError(e.message); } finally { setBusy(false); setStage(''); }
  };

  if (!user) {
    return (
      <section class="card stack-3">
        <div class="row-gap"><Icon name="sparkle" size={18} /><h2 class="h2">Sign in to use AI reading</h2></div>
        <SignIn intro={`AI reading needs a free account, with ${AI_DAILY_LIMIT} reads a day, so nobody can use up the free allowance. Everything else works without one.`} />
      </section>
    );
  }

  const read = () => run(async () => {
    if (!photo && !text.trim()) throw new Error('Add a photo or paste your notes first');
    if (text.length > 20000) throw new Error('That text is very long. Paste one plan at a time.');
    const custom = await listCustomExercises();
    // Notes the phone can read cleanly need no AI at all: instant, and no daily read used.
    if (!photo) {
      const local = draftFromText(text, custom);
      if (local.draft.days.length > 0 && local.issues.length === 0) {
        await onDraft(local.draft, []);
        return;
      }
    }
    setStage(photo ? 'Getting the photo ready…' : 'Sending…');
    const image = photo ? await photoToJpeg(photo) : null;
    setStage('Reading…');
    const result = await readPlanWithAi({ text: text.trim() || null, image });
    const { draft, issues } = draftFromRows(rowsFromAi(result), custom);
    const asked = (result.questions ?? []).map((q, i) => ({ row: 1000 + i, level: 'question', message: q }));
    await onDraft({ ...draft, name: result.plan_name ?? '' }, [...asked, ...issues]);
  });


  return (
    <section class="card stack-3">
      <div class="row-between">
        <div class="row-gap"><Icon name="sparkle" size={18} /><h2 class="h2">Read with AI</h2></div>
      </div>
      <p class="muted small">Signed in as {user.email}. A photo of a handwritten or printed plan works, or paste notes in any shape. You check everything before it's saved.</p>
      <PhotoPick photo={photo} busy={busy} onChange={(f) => { setPhoto(f); setError(''); }} />
      <label class="field">
        <span class="field-label">Or paste your notes</span>
        <textarea class="text-input" value={text} placeholder={'e.g. mon chest/tris — bench 4 sets 6-8, inclines 3x10, flys, dips till failure…'} onInput={(e) => { setText(e.currentTarget.value); setError(''); }} />
      </label>
      {error && <span class="field-msg" role="status">{error}</span>}
      <button class="btn-primary" disabled={busy} onClick={read}>{busy ? <Elapsed label={stage || 'Reading…'} /> : 'Read my plan'}</button>
      {busy && <p class="muted small" role="status">A photo usually takes 10–20 seconds. You can leave this screen open.</p>}
      <p class="muted small">Your photo or text goes to Google's Gemini to be read. On its free plan, Google may use what's sent to improve its products, so leave out anything private. Lift Log doesn't keep it.</p>
    </section>
  );
}

/** The chosen photo as a small preview, with Change and Remove, or a button to pick one. */
function PhotoPick({ photo, busy, onChange }) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    if (!photo) { setUrl(null); return undefined; }
    const u = URL.createObjectURL(photo);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [photo]);

  const picker = (label, cls) => (
    <label class={`${cls} file-btn${busy ? ' disabled' : ''}`}>
      {label}
      <input type="file" accept="image/*" disabled={busy} onChange={(e) => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ''; if (f) onChange(f); }} />
    </label>
  );

  if (!photo) return picker(<><Icon name="camera" size={18} />Take or choose a photo</>, 'btn-secondary');
  return (
    <div class="photo-pick">
      {url && <img src={url} alt="The photo to read" />}
      <div class="info">
        <div class="name">Photo ready</div>
        <div class="file-name">{photo.name}</div>
      </div>
      <div class="stack-1">
        {picker('Change', 'btn-small')}
        <button class="btn-small" disabled={busy} onClick={() => onChange(null)}>Remove</button>
      </div>
    </div>
  );
}

/** "Reading… 12 s", counting up, so a slow read doesn't look frozen. */
function Elapsed({ label }) {
  const [start] = useState(Date.now());
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const s = Math.floor((now - start) / 1000);
  return <>{label}{s >= 2 ? ` ${s} s` : ''}</>;
}
