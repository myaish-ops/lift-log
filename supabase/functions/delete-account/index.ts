// delete-account: deletes the signed-in person's account. Their records and AI-read counts
// go with it (the tables reference auth.users with "on delete cascade").
//
// Request: POST { confirm: "DELETE" } with the person's access token as Bearer.

import { createClient } from 'npm:@supabase/supabase-js@2';

const ALLOWED_ORIGINS = (Deno.env.get('ALLOWED_ORIGINS') ?? 'https://lift-log-v2.netlify.app,https://v2--lift-log-v2.netlify.app,http://localhost:5173,http://localhost:4173')
  .split(',').map((s) => s.trim());

function cors(origin: string | null) {
  const allow = origin && ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  };
}

const json = (body: unknown, status: number, origin: string | null) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(origin), 'Content-Type': 'application/json' } });

function adminClient() {
  const url = Deno.env.get('SUPABASE_URL')!;
  let key: string | undefined;
  try { key = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default; } catch { /* not set */ }
  key ??= Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) throw new Error('Server keys missing');
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

Deno.serve(async (req) => {
  const origin = req.headers.get('Origin');
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(origin) });
  if (req.method !== 'POST') return json({ error: 'Use POST.' }, 405, origin);

  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return json({ error: 'Sign in first.' }, 401, origin);

  let body: any = null;
  try { body = await req.json(); } catch { /* checked below */ }
  if (body?.confirm !== 'DELETE') return json({ error: 'Confirmation missing.' }, 400, origin);

  let admin;
  try { admin = adminClient(); } catch { return json({ error: 'The server is not set up.' }, 500, origin); }
  const { data, error } = await admin.auth.getUser(token);
  const user = data?.user;
  if (error || !user) return json({ error: 'Sign in again, then try once more.' }, 401, origin);

  const { error: delError } = await admin.auth.admin.deleteUser(user.id);
  if (delError) {
    console.error('delete failed', delError.message);
    return json({ error: 'The account could not be deleted. Try again in a moment.' }, 500, origin);
  }
  return json({ ok: true }, 200, origin);
});
