-- Run ONLY against disposable local Supabase, like the existing assessment concurrency tests.
begin;
create extension if not exists pgtap with schema extensions;
create extension if not exists dblink with schema extensions;
set local search_path=public,extensions;
select no_plan();
select set_config('test.hu23_ip',encode(sha256(convert_to(gen_random_uuid()::text,'UTF8')),'hex'),true);
select dblink_connect(n,'dbname='||current_database()||' user=postgres host='||host(inet_server_addr())||' port=5432 password=postgres') from unnest(array['hu23a','hu23b']) n;
select dblink_exec('hu23a','begin');
-- First independent transaction consumes the exact quota, leaving its advisory lock held.
select is(n,60::bigint,'T1 MM1 first instance reserves 60 requests') from dblink('hu23a',format('select count(*) from generate_series(1,60) g where (public.abuse_public_read(%L)->>''allowed'')::boolean',current_setting('test.hu23_ip'))) t(n bigint);
select dblink_exec('hu23b','begin');
select dblink_send_query('hu23b',format('select public.abuse_public_read(%L)->>''abuse''',current_setting('test.hu23_ip')));
select dblink_exec('hu23a','commit');
select is(outcome,'RATE_LIMITED','T2 MM1 concurrent second instance cannot exceed shared quota') from dblink_get_result('hu23b') t(outcome text);
select * from dblink_get_result('hu23b') t(outcome text);
-- Roll back test-only denied request; remove allowed counter records from disposable fixture.
select dblink_exec('hu23b','rollback');
select dblink_exec('hu23a',format('delete from private.abuse_actions where subject=%L',current_setting('test.hu23_ip')));
select dblink_disconnect(n) from unnest(array['hu23a','hu23b']) n;
select * from finish();
rollback;
