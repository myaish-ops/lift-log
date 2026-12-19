// Public settings for the cloud side. Both values are meant to be in the app:
// the publishable key only allows what Row Level Security and the functions allow.
// The secret (service-role) key and the AI key never go here: they live in Supabase secrets.
export const SUPABASE_URL = 'https://zijhrqggibzebtfhmmhu.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_WtRBOwfy3mb8h1ZiibZ71Q_CcZXbhGD';
export const AI_DAILY_LIMIT = 10;
// AI plan reading waits for sign-in emails (custom SMTP), planned with accounts in Stage 4.
export const AI_IMPORT_ENABLED = false;
