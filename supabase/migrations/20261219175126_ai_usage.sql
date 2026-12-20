-- AI plan reading: a daily count per person, so nobody can run up the AI bill.
-- People can read their own count; only the read-plan function (service role) can change it.

create table if not exists public.ai_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  reads integer not null default 0 check (reads >= 0),
  primary key (user_id, day)
);

alter table public.ai_usage enable row level security;

drop policy if exists "Read your own AI usage" on public.ai_usage;
create policy "Read your own AI usage"
  on public.ai_usage for select
  to authenticated
  using ((select auth.uid()) = user_id);

-- No insert, update or delete policies: signed-in people can't change counts.

-- Adds one read for today (UTC) if under the limit. Returns the new count, or -1 when the limit is reached.
create or replace function public.use_ai_read(p_user uuid, p_limit integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  insert into public.ai_usage (user_id, day, reads)
  values (p_user, (now() at time zone 'utc')::date, 1)
  on conflict (user_id, day) do update
    set reads = public.ai_usage.reads + 1
    where public.ai_usage.reads < p_limit
  returning reads into n;
  return coalesce(n, -1);
end;
$$;

-- Gives a read back when the AI call itself failed, so failures don't use up the day.
create or replace function public.refund_ai_read(p_user uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.ai_usage set reads = greatest(reads - 1, 0)
  where user_id = p_user and day = (now() at time zone 'utc')::date;
$$;

revoke all on function public.use_ai_read(uuid, integer) from public, anon, authenticated;
revoke all on function public.refund_ai_read(uuid) from public, anon, authenticated;
grant execute on function public.use_ai_read(uuid, integer) to service_role;
grant execute on function public.refund_ai_read(uuid) to service_role;
