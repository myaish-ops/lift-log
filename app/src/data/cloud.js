// The Supabase client, loaded only when a cloud feature is used, so the logger stays small and offline-first.
import { SUPABASE_URL, SUPABASE_KEY } from '../config.js';

let clientPromise = null;

export const cloudReady = () => Boolean(SUPABASE_URL && SUPABASE_KEY);

export function cloud() {
  if (!cloudReady()) return Promise.reject(new Error('The cloud side is not set up yet.'));
  clientPromise ??= import('@supabase/supabase-js').then(({ createClient }) => createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  }));
  return clientPromise;
}

/** Sends a 6-digit sign-in code to an email address. */
export async function sendCode(email) {
  const sb = await cloud();
  const { error } = await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
  if (error) throw new Error(friendlyAuthError(error));
}

export async function verifyCode(email, token) {
  const sb = await cloud();
  const { data, error } = await sb.auth.verifyOtp({ email, token, type: 'email' });
  if (error) throw new Error(friendlyAuthError(error));
  return data.user;
}

export async function currentUser() {
  if (!cloudReady()) return null;
  const sb = await cloud();
  const { data } = await sb.auth.getSession();
  return data.session?.user ?? null;
}

export async function signOut() {
  const sb = await cloud();
  await sb.auth.signOut();
}

function friendlyAuthError(error) {
  const m = String(error?.message ?? '');
  if (/rate|too many|security purposes/i.test(m)) return 'Too many tries. Wait a minute and try again.';
  if (/expired|invalid/i.test(m)) return "That code didn't work. Check it, or send a new one.";
  if (/fetch|network/i.test(m)) return 'No connection. Signing in needs the internet.';
  return 'Something went wrong signing in. Try again.';
}

/**
 * Sends a plan (text, or a photo as base64 JPEG) to the read-plan function.
 * @returns {Promise<{plan_name:string, days:{name:string, exercises:{name:string, sets_reps:string, notes?:string, superset?:string}[]}[], questions:string[], remaining:number}>}
 */
export async function readPlanWithAi({ text = null, image = null }) {
  const sb = await cloud();
  const { data, error } = await sb.functions.invoke('read-plan', { body: { text, image } });
  if (error) {
    let detail = null;
    try { detail = await error.context?.json?.(); } catch { /* no body */ }
    throw new Error(detail?.error ?? (navigator.onLine ? 'The AI reader had a problem. Try again in a moment.' : 'No connection. AI reading needs the internet.'));
  }
  return data;
}
