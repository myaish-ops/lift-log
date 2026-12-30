// A plan as a link. The whole plan is inside the link, after the #, so nothing is stored anywhere and
// the part after # is never sent to a server. Only the plan goes in: no workouts, weights done or account.
//
// Format: "z" (deflated) or "j" (plain) + base64url of compact JSON + "E". The last letter shows the link
// arrived whole (chat apps sometimes cut long links) and keeps it from ending in "-" or "_", which some
// apps leave out when they make a link tappable.

const KINDS = ['weighted', 'bodyweight', 'assisted', 'distance', 'time'];
const MAX_LINK = 60_000;
const MAX_JSON = 400_000;
const LIMIT = { days: 21, exercises: 60, name: 80, planName: 60, notes: 280 };

const toB64 = (bytes) => {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const fromB64 = (t) => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

/** Reads a stream, stopping if it grows past `max` bytes (a small link could unpack to something huge). */
async function readAll(stream, max = Infinity) {
  const reader = stream.getReader();
  const parts = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > max) { await reader.cancel(); throw new Error('too big'); }
    parts.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
const through = (bytes, transform, max) => readAll(new Blob([bytes]).stream().pipeThrough(transform), max);

/** For phones without DecompressionStream (iPhones before iOS 16.4). Stops at the same size limit. */
async function unzipOld(bytes) {
  const { Inflate } = await import('fflate');
  const parts = [];
  let size = 0;
  const inflate = new Inflate((chunk) => {
    size += chunk.length;
    if (size > MAX_JSON) throw new Error('too big');
    parts.push(chunk);
  });
  for (let i = 0; i < bytes.length; i += 1024) inflate.push(bytes.subarray(i, i + 1024), i + 1024 >= bytes.length);
  const out = new Uint8Array(size);
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

const packTarget = (t) => (t ? [t.kind, t.min ?? 0, t.max ?? 0, t.perSide ? 1 : 0] : 0);

/** @param {object} draft a plan draft ({ name, days: [{ name, exercises }] }) */
export async function encodePlan(draft) {
  const data = [1, draft.name, draft.days.map((d) => [d.name, d.exercises.map((e) => {
    const row = [e.name, e.libKey ?? 0, Math.max(0, KINDS.indexOf(e.kind)), e.sets, packTarget(e.target), e.group ?? 0, e.notes || 0,
      e.steps?.length ? e.steps.map((s) => [s.min, s.max]) : 0, e.stepLoads?.length ? e.stepLoads : 0];
    while (row.at(-1) === 0) row.pop();
    return row;
  })])];
  const bytes = new TextEncoder().encode(JSON.stringify(data));
  if (typeof CompressionStream === 'function') {
    try { return `z${toB64(await through(bytes, new CompressionStream('deflate-raw')))}E`; } catch { /* old browser: send it plain */ }
  }
  return `j${toB64(bytes)}E`;
}

const text = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max) : '');
const int = (v, lo, hi) => (Number.isInteger(v) && v >= lo && v <= hi ? v : null);
const num = (v, lo, hi) => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : null);

function readTarget(t, kind) {
  if (!Array.isArray(t)) return null;
  const [k, min, max, side] = t;
  if (k === 'amrap') return { kind: 'amrap' };
  if (!['reps', 'time', 'distance'].includes(k)) return null;
  const top = k === 'reps' ? 1000 : 100_000;
  const a = num(min, 1, top);
  const b = num(max, 1, top);
  if (a === null || b === null || a > b) return null;
  if ((k === 'time') !== (kind === 'time') && kind === 'time') return null;
  return k === 'reps' ? { kind: k, min: a, max: b, perSide: side === 1 } : { kind: k, min: a, max: b };
}

/**
 * Reads a link's payload. Everything in it was made by someone else, so only known fields of the right
 * type and size are kept.
 * @returns {Promise<{ ok: true, draft: object } | { ok: false, error: string }>}
 */
export async function decodePlan(payload, isLibKey = () => true) {
  const p = String(payload ?? '').trim();
  const bad = { ok: false, error: "This link doesn't hold a Lift Log plan." };
  if (!/^[zj]/.test(p) || p.length > MAX_LINK) return bad;
  if (!p.endsWith('E') || !/^[\w-]+$/.test(p)) return { ok: false, error: 'This link was cut short. Ask for it again, and copy all of it.' };
  let data;
  try {
    let bytes = fromB64(p.slice(1, -1));
    if (p[0] === 'z') {
      bytes = typeof DecompressionStream === 'function'
        ? await through(bytes, new DecompressionStream('deflate-raw'), MAX_JSON)
        : await unzipOld(bytes);
    }
    data = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return { ok: false, error: 'This link is damaged. Ask for it again, and copy all of it.' };
  }
  if (!Array.isArray(data)) return bad;
  if (data[0] !== 1) return { ok: false, error: 'This plan was shared from a newer version of Lift Log. Update the app and open the link again.' };
  if (!Array.isArray(data[2])) return bad;
  const days = data[2].slice(0, LIMIT.days).filter(Array.isArray).map(([name, list], i) => ({
    name: text(name, LIMIT.name) || `Day ${i + 1}`,
    exercises: (Array.isArray(list) ? list : []).slice(0, LIMIT.exercises).filter(Array.isArray).map((r) => {
      const kind = KINDS[r[2]] ?? 'weighted';
      const steps = Array.isArray(r[7]) ? r[7].slice(0, 12).map((s) => ({ min: int(s?.[0], 1, 100), max: int(s?.[1], 1, 100) })) : null;
      const goodSteps = steps?.length && steps.every((s) => s.min !== null && s.max !== null) ? steps : null;
      const loads = goodSteps && Array.isArray(r[8]) && r[8].length === goodSteps.length && r[8].every((n) => num(n, 0, 1000) !== null) ? r[8] : null;
      return {
        name: text(r[0], LIMIT.name),
        libKey: typeof r[1] === 'string' && isLibKey(r[1]) ? r[1] : null,
        kind,
        sets: int(r[3], 1, 20) ?? 3,
        target: readTarget(r[4], kind) ?? (kind === 'time' ? { kind: 'time', min: 60, max: 60 } : kind === 'distance' ? { kind: 'distance', min: 40, max: 40 } : { kind: 'reps', min: 8, max: 10, perSide: false }),
        group: typeof r[5] === 'string' && /^[A-H]$/.test(r[5]) ? r[5] : null,
        notes: text(r[6], LIMIT.notes),
        steps: goodSteps,
        stepLoads: loads,
      };
    }).filter((e) => e.name),
  })).filter((d) => d.exercises.length);
  if (!days.length) return bad;
  return { ok: true, draft: { name: text(data[1], LIMIT.planName) || 'Shared plan', days } };
}

export const planUrl = (payload, origin = window.location.origin) => `${origin}/#/shared/${payload}`;

/** The payload in a pasted message ("Try this: https://…/#/shared/z…E"), or null. */
export function payloadIn(message) {
  return String(message ?? '').match(/#\/shared\/([\w-]+)/)?.[1] ?? null;
}

/** What "Share this plan" sends: one piece of text, so the link can't get separated from it. */
export const shareMessage = (name, url) => `My workout plan "${name}" on Lift Log:\n${url}`;

/** A pasted plan message whose link got lost on the way (earlier versions could do that when copied). */
export const lostLink = (message) => !payloadIn(message)
  && (/^\s*My workout plan ".*" on Lift Log:?\s*$/is.test(message) || /^\s*https?:\/\/\S*lift-log\S*\s*$/i.test(message));
