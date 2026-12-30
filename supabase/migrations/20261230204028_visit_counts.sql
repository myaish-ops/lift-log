-- Plain daily totals of how the app is used: how many opens, new phones, plan links opened…
-- No names, accounts, addresses or IDs are stored. Only the project owner can read it.
create table public.visit_counts (
  day date not null,
  site text not null check (site in ('main', 'test')),
  event text not null check (event in ('open', 'phone', 'link_open', 'link_use', 'starter_use', 'first_plan', 'first_workout')),
  n integer not null default 0,
  primary key (day, site, event)
);
alter table public.visit_counts enable row level security;
revoke all on public.visit_counts from anon, authenticated;

-- The app can only add one to a known counter, never read or change anything.
create function public.count_visit(p_site text, p_event text) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_site is null or p_site not in ('main', 'test')
    or p_event is null or p_event not in ('open', 'phone', 'link_open', 'link_use', 'starter_use', 'first_plan', 'first_workout') then
    return;
  end if;
  insert into public.visit_counts as v (day, site, event, n)
  values ((now() at time zone 'Asia/Colombo')::date, p_site, p_event, 1)
  on conflict (day, site, event) do update set n = v.n + 1 where v.n < 100000;
end;
$$;
revoke all on function public.count_visit(text, text) from public;
grant execute on function public.count_visit(text, text) to anon, authenticated;
