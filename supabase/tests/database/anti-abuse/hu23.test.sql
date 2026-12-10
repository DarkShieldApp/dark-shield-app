-- HU-23: real PostgreSQL integration tests. Each test rolls back all synthetic data.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select no_plan();
insert into auth.users(id) select ('23000000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid from generate_series(1,8) i;
update public.profiles set role_code='admin' where id='23000000-0000-4000-8000-000000000008';
create function pg_temp.actor(i int) returns uuid language sql immutable as $$ select ('23000000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid $$;
create function pg_temp.report(i int, tag text, page text) returns jsonb language sql as $$
 select public.create_verified_report(pg_temp.actor(i),'HU23 title '||tag,'HU23 description '||tag,'Steps to reproduce HU23','other',page,'example.com','example.com') $$;
create function pg_temp.vote(i int, r uuid, action text) returns jsonb language plpgsql as $$
begin
 perform set_config('request.jwt.claim.sub',pg_temp.actor(i)::text,true);
 return public.submit_report_assessment(r,action,(select revision from private.assessment_policy where singleton));
end $$;
select is((select array_agg(max_requests order by objective) from private.abuse_rules where objective in ('reports','evidences','assessments','public_reports','login')),array[30,20,5,60,5],'RF1 RF2 exact defaults');
select is((select window_seconds from private.abuse_rules where objective='login'),900,'RF2 15 minute window');
select is((select block_duration from private.abuse_rules where objective='login'),900,'RF2 15 minute block');
-- T1 counts per identity and per rolling window, without sleeping or changing production thresholds.
select is((public.abuse_public_read(repeat('a',64))->>'count')::int,1,'T1 P1 first IP action');
select is((public.abuse_public_read(repeat('a',64))->>'count')::int,2,'T1 P1 shared counter');
select is((public.abuse_public_read(repeat('b',64))->>'count')::int,1,'T1 P1 independent IP');
update private.abuse_actions set occurred_at=clock_timestamp()-interval '61 seconds' where subject=repeat('a',64);
select is((public.abuse_public_read(repeat('a',64))->>'count')::int,1,'T1 P1 expired window resets count');
-- T2 exercises the real write RPC, the public RPC and all write rules.
select ok((pg_temp.report(1,'limit-'||g,'https://example.com/limit-'||g)) ? 'id','T3 P3 legitimate report '||g) from generate_series(1,5) g;
select is(pg_temp.report(1,'limit-6','https://example.com/limit-6')->>'abuse','RATE_LIMITED','T2 P2 sixth report refused');
select is((select count(*) from public.reports where author_id=pg_temp.actor(1)),5::bigint,'T2 P2 refused write not stored');
select ok((public.abuse_public_read(repeat('c',64)))->>'allowed'='true','T3 P3 allowed public read '||g) from generate_series(1,60) g;
select is(public.abuse_public_read(repeat('c',64))->>'abuse','RATE_LIMITED','T2 P2 scraping 61st read denied');
select ok((private.abuse_rate('evidences',pg_temp.actor(2)::text,pg_temp.actor(2))->>'allowed')::boolean,'T3 P3 evidence allowance '||g) from generate_series(1,20) g;
select is(private.abuse_rate('evidences',pg_temp.actor(2)::text,pg_temp.actor(2))->>'abuse','RATE_LIMITED','T2 P2 evidence 21 denied');
select ok((private.abuse_rate('assessments',pg_temp.actor(3)::text,pg_temp.actor(3))->>'allowed')::boolean,'T3 P3 assessment allowance '||g) from generate_series(1,30) g;
select is(private.abuse_rate('assessments',pg_temp.actor(3)::text,pg_temp.actor(3))->>'abuse','RATE_LIMITED','T2 P2 assessment 31 denied');
-- T4 duplicate same page and normalized title/description, including another author.
create temp table hu23_target as select (pg_temp.report(4,'original','https://example.com/original')->>'id')::uuid as id;
select ok((select id is not null from hu23_target),'T3 P3 valid different author');
create function pg_temp.evidence(i int,r uuid,e uuid) returns jsonb language plpgsql as $$
declare path text:='verified/'||r::text||'/'||e::text||'.png';
begin
 insert into storage.objects(bucket_id,name) values('report-evidences',path);
 return public.confirm_verified_evidence(e,r,pg_temp.actor(i),path,'capture.png','image/png',100,encode(sha256(convert_to(e::text,'UTF8')),'hex'));
end $$;
select ok(pg_temp.evidence(6,(select id from hu23_target),'23000000-0000-4000-8000-000000000101') ? 'id','RF1 actual evidence RPC allows legitimate user');
select is(pg_temp.evidence(2,(select id from hu23_target),'23000000-0000-4000-8000-000000000102')->>'abuse','RATE_LIMITED','RF1 actual evidence RPC denies quota');
select ok(not exists(select from public.report_evidences where id='23000000-0000-4000-8000-000000000102'),'RF1 denied evidence not stored');
select is(pg_temp.vote(3,(select id from hu23_target),'validate')->>'abuse','RATE_LIMITED','RF1 actual assessment RPC denies quota');

select is(pg_temp.report(4,'different','https://example.com/original')->>'abuse','DUPLICATE','T4 P4 same author page within 24h');
select is(pg_temp.report(5,'original','https://example.com/other')->>'abuse','DUPLICATE','T4 P4 equal hash across authors');
select is(private.abuse_content_hash(' A  title ','DESCRIPTION'),private.abuse_content_hash('a title','description'),'T4 P4 normalized hash');
select ok((pg_temp.vote(5,(select id from hu23_target),'validate')) ? 'id','T3 P3 valid assessment');
select is(pg_temp.vote(5,(select id from hu23_target),'validate')->>'abuse','DUPLICATE','T4 P4 duplicate vote rejected');
select is((select count(*) from public.report_assessments where assessor_id=pg_temp.actor(5)),1::bigint,'T4 P4 duplicate vote not stored');
-- T5 three distinct accounts voting in same direction on same target in the configured window.
select ok((pg_temp.vote(6,(select id from hu23_target),'validate')) ? 'id','T5 P5 second distinct vote');
select ok((pg_temp.vote(7,(select id from hu23_target),'validate')) ? 'id','T5 P5 third distinct vote');
select is((select count(distinct f.assessment_id) from private.abuse_vote_flags f join public.report_assessments a on a.id=f.assessment_id where a.report_id=(select id from hu23_target)),3::bigint,'T5 P5 all coordinated votes flagged');
select is((select validations from public.report_credibility_inputs(array[(select id from hu23_target)])),0,'T5 MM4 pending suspicious votes have zero weight');
-- T6 administrator sees pending alerts; normal user cannot read or alter audit.
select set_config('request.jwt.claim.sub',pg_temp.actor(8)::text,true);
select ok(exists(select from jsonb_array_elements(public.abuse_admin_list()->'alerts') e where e->>'kind'='coordinated_votes' and e->>'decision' is null),'T6 P6 pending coordination alert visible to admin');
select ok(exists(select from private.abuse_alerts where kind='duplicate'),'T6 P6 rejected duplicate alert committed');
select ok(exists(select from private.abuse_alerts where kind='rate_limit'),'T6 P6 rate alert committed');
select ok((public.abuse_admin_mutate('review',alert_id=>(select max(id) from private.abuse_alerts where kind='coordinated_votes'),review_decision=>'dismissed')->>'ok')::boolean,'RF6 admin dismisses false positive');
select is((select validation_trust_sum from public.report_credibility_inputs(array[(select id from hu23_target)])),60,'T5 MM4 dismissed votes restore actual trust weighting');
select throws_ok($$update private.abuse_alerts set kind='forged'$$,'42501',null,'T6 MM6 audit update blocked even for owner');
select throws_ok($$delete from private.abuse_alerts$$,'42501',null,'T6 MM6 audit delete blocked');
select ok(not has_table_privilege('authenticated','private.abuse_alerts','SELECT'),'T6 MM6 audit table private');
select ok(not has_function_privilege('authenticated','assessment_internal.abuse_original_submit(uuid,text,uuid)','EXECUTE'),'MM5 old write RPC closed');
select ok(not has_function_privilege('authenticated','public.abuse_original_report(uuid,text,text,text,text,text,text,text)','EXECUTE'),'MM5 old report RPC closed');
select ok(not has_function_privilege('anon','public.abuse_public_read(text)','EXECUTE'),'MM5 client cannot manufacture IP counter');
select ok(not has_column_privilege('anon','public.reports','description','SELECT') and not has_column_privilege('authenticated','public.reports','id','SELECT'),'MM5 direct report scrape denied');
select set_config('request.jwt.claim.sub',pg_temp.actor(6)::text,true);
select throws_ok($$select public.abuse_admin_list()$$,'42501',null,'RF6 T6 non-admin denied');
select throws_ok($$select public.abuse_admin_mutate('impose',target_user=>pg_temp.actor(4))$$,'42501',null,'RF6 non-admin cannot sanction');
-- T7 three infractions produce 24h automatic write suspension, not deletion.
select is(pg_temp.report(1,'limit-7','https://example.com/limit-7')->>'abuse','RATE_LIMITED','T7 second infringement');
select is(pg_temp.report(1,'limit-8','https://example.com/limit-8')->>'abuse','RATE_LIMITED','T7 third infringement');
select is(pg_temp.report(1,'limit-9','https://example.com/limit-9')->>'abuse','WRITE_SUSPENDED','T7 P7 cross-operation write suspension');
select is(private.abuse_rate('evidences',pg_temp.actor(1)::text,pg_temp.actor(1))->>'abuse','WRITE_SUSPENDED','T7 P7 evidence also suspended');
select ok(exists(select from private.abuse_sanctions where actor=pg_temp.actor(1) and scope='write' and automatic and expires_at-created_at between interval '23 hours 59 minutes' and interval '24 hours 1 minute'),'T7 P7 automatic duration 24h');
-- Owner-only simulation of elapsed clock; no delays, no production test RPC.
update private.abuse_sanctions set created_at=clock_timestamp()-interval '25 hours',expires_at=clock_timestamp()-interval '1 hour' where actor=pg_temp.actor(1);
update private.abuse_actions set occurred_at=clock_timestamp()-interval '25 hours' where subject=pg_temp.actor(1)::text;
select ok(pg_temp.report(1,'recovered','https://example.com/recovered') ? 'id','T7 P7 auto expiration recovers write access');
select ok(exists(select from auth.users where id=pg_temp.actor(1)) and (select count(*) from public.reports where author_id=pg_temp.actor(1))=6,'T7 P7 user and report history preserved');
select set_config('request.jwt.claim.sub',pg_temp.actor(8)::text,true);
select ok((public.abuse_admin_mutate('impose',target_user=>pg_temp.actor(4))->>'ok')::boolean,'RF5 admin manual indefinite reversible');
select is(pg_temp.report(4,'manual','https://example.com/manual')->>'abuse','WRITE_SUSPENDED','RF5 manual blocks');
select ok((public.abuse_admin_mutate('lift',sanction_id=>(select id from private.abuse_sanctions where actor=pg_temp.actor(4) and not automatic))->>'ok')::boolean,'RF5 admin lifts');
select ok(pg_temp.report(4,'manual','https://example.com/manual') ? 'id','RF5 lifted write access');
-- RF2 same IP and account, 5 failures, other IP not blocked, successful login not counted.
create function pg_temp.login_fail(a text, ip text) returns jsonb language sql as $$
 select public.abuse_login_finish((public.abuse_login_begin(a,ip)->>'token')::uuid,'failed') $$;
select ok((pg_temp.login_fail(repeat('d',64),repeat('e',64))->>'allowed')::boolean,'RF2 failed login below threshold '||g) from generate_series(1,4) g;
select is(pg_temp.login_fail(repeat('d',64),repeat('e',64))->>'abuse','RATE_LIMITED','RF2 fifth failure imposes block');
select is(public.abuse_login_begin(repeat('d',64),repeat('e',64))->>'abuse','RATE_LIMITED','RF2 blocked even with correct credentials');
select is(public.abuse_login_begin(repeat('f',64),repeat('e',64))->>'abuse','RATE_LIMITED','RF2 rotating accounts cannot bypass IP quota');
select ok(public.abuse_login_begin(repeat('d',64),repeat('f',64)) ? 'token','MM2 sabotaging victim cannot block independent IP');
update private.abuse_sanctions set created_at=clock_timestamp()-interval '16 minutes',expires_at=clock_timestamp()-interval '1 minute' where scope='login';
update private.abuse_login_attempts set occurred_at=clock_timestamp()-interval '16 minutes' where ip_key=repeat('e',64);
select ok(public.abuse_login_begin(repeat('d',64),repeat('e',64)) ? 'token','T7 RF2 login resumes after expiry');
select * from finish();
rollback;
