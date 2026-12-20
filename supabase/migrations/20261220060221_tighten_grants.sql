-- Signed-in and signed-out visitors only need the four row actions, each still limited by
-- Row Level Security to their own rows. Remove the leftover table-wide permissions
-- (TRUNCATE ignores Row Level Security).
revoke truncate, references, trigger on table public.records from anon, authenticated;
revoke all on table public.ai_usage from anon;
revoke truncate, references, trigger, insert, update, delete on table public.ai_usage from authenticated;
revoke all on table public.records from anon;
