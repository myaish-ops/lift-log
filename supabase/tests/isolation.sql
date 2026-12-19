-- Two-person isolation check for public.records. Run in the SQL editor.
-- It always ends with an exception, so everything it creates is rolled back.
-- Expected: A sees own rows: 1 | B sees: 0 | B updates: 0 | B deletes: 0 |
--           B writing as A blocked: true | anon: no access | A row intact: 1
do $test$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  seen int;
  changed int;
  report text := '';
  blocked boolean;
begin
  insert into auth.users (id, email, aud, role, instance_id) values
    (a, 'isolation-a@example.invalid', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000'),
    (b, 'isolation-b@example.invalid', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000');

  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into public.records (kind, id, data) values ('sessions', 's1', '{"dayName":"A day"}');
  select count(*) into seen from public.records;
  report := report || 'A sees own rows: ' || seen;

  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select count(*) into seen from public.records;
  report := report || ' | B sees: ' || seen;
  update public.records set data = '{"hacked":true}' where id = 's1';
  get diagnostics changed = row_count;
  report := report || ' | B updates: ' || changed;
  delete from public.records where id = 's1';
  get diagnostics changed = row_count;
  report := report || ' | B deletes: ' || changed;

  begin
    insert into public.records (user_id, kind, id, data) values (a, 'sessions', 's2', '{}');
    blocked := false;
  exception when insufficient_privilege or check_violation then
    blocked := true;
  end;
  report := report || ' | B writing as A blocked: ' || blocked;

  reset role;
  set local role anon;
  begin
    select count(*) into seen from public.records;
    report := report || ' | anon sees: ' || seen;
  exception when insufficient_privilege then
    report := report || ' | anon: no access';
  end;

  reset role;
  select count(*) into seen from public.records where user_id = a and data->>'dayName' = 'A day';
  report := report || ' | A row intact: ' || seen;

  raise exception 'ISOLATION RESULT (rolled back): %', report;
end
$test$;
