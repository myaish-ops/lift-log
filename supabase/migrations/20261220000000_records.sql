-- Everything a person logs, synced from their devices. One row per on-device record
-- (a plan, a day, a workout, a set...), stored as JSON. The phone is the source of truth
-- while offline; this table is what keeps it safe and shares it between devices.
--
-- Row Level Security: each person can read and change only their own rows.

create table if not exists public.records (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null check (kind in (
    'plans', 'planVersions', 'planDays', 'planExercises',
    'sessions', 'sessionExercises', 'sets', 'exercises', 'settings'
  )),
  id text not null check (char_length(id) between 1 and 100),
  data jsonb,
  deleted boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, kind, id),
  -- A single record is small; this stops anyone using the table as file storage.
  constraint records_data_size check (data is null or pg_column_size(data) < 32768)
);

create index if not exists records_user_updated on public.records (user_id, updated_at);

alter table public.records enable row level security;

drop policy if exists "Read your own records" on public.records;
create policy "Read your own records" on public.records
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "Add your own records" on public.records;
create policy "Add your own records" on public.records
  for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists "Change your own records" on public.records;
create policy "Change your own records" on public.records
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Remove your own records" on public.records;
create policy "Remove your own records" on public.records
  for delete to authenticated using ((select auth.uid()) = user_id);

-- The server's clock decides updated_at, so devices with wrong clocks can't confuse syncing.
create or replace function public.records_touch()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  if tg_op = 'UPDATE' then
    new.user_id := old.user_id;
  end if;
  return new;
end;
$$;

drop trigger if exists records_touch on public.records;
create trigger records_touch
  before insert or update on public.records
  for each row execute function public.records_touch();

-- Signed-out visitors get nothing at all.
revoke all on public.records from anon;
grant select, insert, update, delete on public.records to authenticated;
