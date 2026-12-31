import { DEMO } from './lib/demo.js';

// Public settings for the cloud side. Both values are meant to be in the app:
// the publishable key only allows what Row Level Security and the functions allow.
// The secret (service-role) key and the AI key never go here: they live in Supabase secrets.
export const SUPABASE_URL = 'https://zijhrqggibzebtfhmmhu.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_WtRBOwfy3mb8h1ZiibZ71Q_CcZXbhGD';
export const AI_DAILY_LIMIT = 10;
// AI plan reading and accounts are off until sign-in emails can carry a code (custom SMTP).
// Builds turn them on with VITE_ACCOUNTS_ENABLED=true and VITE_AI_IMPORT_ENABLED=true.
export const AI_IMPORT_ENABLED = import.meta.env?.VITE_AI_IMPORT_ENABLED === 'true' && !DEMO;
// Turned on once a Google OAuth client is set up in Supabase (Authentication → Providers → Google).
export const GOOGLE_SIGNIN_ENABLED = false;
// Sign-in and sync.
export const ACCOUNTS_ENABLED = import.meta.env?.VITE_ACCOUNTS_ENABLED === 'true' && !DEMO;
