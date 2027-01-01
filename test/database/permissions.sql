-- Integration checks on a fresh, disposable Supabase Postgres after 0046.
-- Run with psql -X -U postgres -v ON_ERROR_STOP=1 -f test/database/permissions.sql.
-- All fixtures and DDL stay in one transaction and are rolled back.
begin;
set local plpgsql.check_asserts = on;
set local lock_timeout = '2s';
set local statement_timeout = '15s';

do $audit$
declare
  target record;
  client text;
begin
  assert not exists (select from public.profiles limit 1),
    'Use a new disposable Supabase database';
  assert not exists (
    select from pg_proc where pronamespace='public'::regnamespace and prosecdef
      and prorettype <> 'trigger'::regtype
  ), 'public RPCs must use caller permissions';
  assert not exists (
    select from pg_class where relnamespace = 'public'::regnamespace
      and relkind in ('r','p') and not relrowsecurity
  ), 'public table missing RLS';
  foreach client in array array['anon','authenticated'] loop
    assert not has_schema_privilege(client,'agile_private','usage,create');
    assert not has_schema_privilege(client,'public','create');
    assert not has_sequence_privilege(client,'public.mcp_call_log_id_seq','select,usage,update');
    assert not exists (
      select from pg_proc p where p.pronamespace = 'public'::regnamespace
        and (p.prosecdef or p.prorettype = 'trigger'::regtype)
        and has_function_privilege(client,p.oid,'execute')
    ), 'unexpected public routine privilege';
    for target in
      select oid,relname from pg_class where relnamespace = 'public'::regnamespace
        and relkind in ('r','p')
    loop
      assert not has_table_privilege(client,target.oid,'truncate,trigger,references');
      if client = 'anon' or target.relname in (
        'tool_ai_usage','chat_usage','comic_entry_counts','comic_guestbook',
        'comic_licence_requests','comic_stories','comic_story_stats','comic_story_taps',
        'comic_visit_counts','visitor_ai_config','visitor_ai_daily','visitor_ai_hourly','visitor_ai_usage'
      ) then
        assert not has_any_column_privilege(client,target.oid,'select,insert,update,references')
               and not has_table_privilege(client,target.oid,'delete'), target.relname;
      end if;
    end loop;
    for target in
      select * from pg_roles where rolname in ('agile_link_reader','agile_meter_writer','agile_kudos_writer')
    loop
      assert not (target.rolcanlogin or target.rolbypassrls or target.rolsuper
        or has_schema_privilege(target.oid,'agile_private','create')
        or pg_has_role(client,target.oid,'member'));
    end loop;
  end loop;
  assert not has_column_privilege('authenticated','public.squad_profiles','cookie_secret','select,insert,update');
  assert not has_column_privilege('authenticated','public.access_tokens','token_hash','select,update');
  assert not has_column_privilege('authenticated','public.access_tokens','salt','select,update');
  assert not has_column_privilege('authenticated','public.kudos','reactions','insert,update');
  assert not has_column_privilege('authenticated','public.profiles','email_verified','insert,update');
  assert not has_column_privilege('authenticated','public.session_invites','role','update');
end;
$audit$;

-- Cover defaults for direct DDL, migrations and new functions.
create table public.agile_rls_probe (id bigint generated always as identity);
create table public.agile_copy_probe as select 1 as id;
create table public.agile_partition_probe (id int) partition by list(id);
create table public.agile_child_probe partition of public.agile_partition_probe for values in (1);
create table agile_private.agile_unexposed_probe (id int);
create function public.agile_function_probe() returns int language sql return 1;
do $defaults$
declare
  client text;
begin
  assert (select count(*) from pg_class where relnamespace = 'public'::regnamespace
           and relname in ('agile_rls_probe','agile_copy_probe','agile_partition_probe','agile_child_probe')
           and relrowsecurity) = 4, 'table creation must enable RLS';
  assert not (select relrowsecurity from pg_class where oid = 'agile_private.agile_unexposed_probe'::regclass);
  foreach client in array array['anon','authenticated','service_role'] loop
    assert not has_table_privilege(client,'public.agile_rls_probe','select,insert,update,delete,truncate,references,trigger');
    assert not has_sequence_privilege(client,'public.agile_rls_probe_id_seq','select,usage,update');
    assert not has_function_privilege(client,'public.agile_function_probe()','execute');
  end loop;
end;
$defaults$;

insert into auth.users(id,email) values
  ('00000000-0000-4000-8000-000000000011','first@example.test'),
  ('00000000-0000-4000-8000-000000000022','second@example.test');
insert into public.squads(id,owner_id,name,code) values
  ('10000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000011','Alpha','synthetic-team-11'),
  ('10000000-0000-4000-8000-000000000022','00000000-0000-4000-8000-000000000022','Beta','synthetic-team-22');
insert into public.squad_profiles(id,squad_id,display_name,color,cookie_secret) values
  ('20000000-0000-4000-8000-000000000011','10000000-0000-4000-8000-000000000011','Rae','#abc',repeat('a',40)),
  ('20000000-0000-4000-8000-000000000022','10000000-0000-4000-8000-000000000022','Ari','#abc',repeat('b',40));
insert into public.share_tokens(token,board_id,role,created_by,created_at,expires_at)
  values ('expired-link','test-board','viewer','00000000-0000-4000-8000-000000000011',
          now()-interval '2 hours',now()-interval '1 hour');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000011","role":"authenticated"}';
do $owner$
declare
  my_id uuid := auth.uid();
  a_profile uuid := '20000000-0000-4000-8000-000000000011';
  b_profile uuid := '20000000-0000-4000-8000-000000000022';
  my_squad uuid := '10000000-0000-4000-8000-000000000011';
  item_id uuid;
  reply jsonb;
begin
  assert (select count(*) from public.profiles) = 1;
  update public.profiles set display_name='Test', scrum_role='developer' where id=my_id;
  assert found;
  assert (select count(id) from public.squad_profiles) = 1;
  insert into public.user_state(user_id,store_key,payload,client_id)
    values (my_id,'release:plan','{}','test');
  insert into public.user_entities(user_id,kind,entity_id,payload,client_id)
    values (my_id,'workspace:sprints','one','{}','test');
  insert into public.user_entities(user_id,kind,entity_id,payload,client_id)
    values (my_id,'workspace:sprints','one','{"saved":true}','test')
    on conflict (user_id,kind,entity_id) do update set payload=excluded.payload;
  assert (select payload->>'saved' from public.user_entities where entity_id='one') = 'true';
  insert into public.agent_conversations(user_id,title) values (my_id,'Draft') returning id into item_id;
  insert into public.agent_messages(conversation_id,role,content) values (item_id,'user','[]');
  insert into public.rooms(id,owner_id,tool_id) values ('room-test',my_id,'retro');
  insert into public.room_state(room_id,tool_id) values ('room-test','retro');
  insert into public.history_events(user_id,tool_id,action,squad_profile_id,
                                    client_id,client_event_id,tool_run_id,occurred_at)
    values (my_id,'retro','save',a_profile,'test','one','first',now());
  insert into public.session_invites(owner_id,squad_id,tool_id,entity_id,role,profile_id)
    values (my_id,my_squad,'retro','one','editor',a_profile) returning id into item_id;
  update public.session_invites set revoked_at=now() where id=item_id;
  assert found;
  update public.session_invites set revoked_at=null where id=item_id;
  assert not found;
  begin
    insert into public.session_invites(owner_id,squad_id,tool_id,entity_id,role,profile_id)
      values (my_id,my_squad,'retro','two','viewer',b_profile);
    raise exception 'Expected invitation profile scope enforcement';
  exception when insufficient_privilege then null;
  end;
  insert into public.share_tokens(token,board_id,role,expires_at,created_by)
    values ('active-link','test-board','viewer',now()+interval '1 hour',my_id),
           ('retired-link','test-board','editor',now()+interval '1 hour',my_id);
  update public.share_tokens set revoked_at=now() where token='retired-link';
  assert found;
  update public.share_tokens set revoked_at=null where token='retired-link';
  assert not found;
  assert (select count(*) from public.lookup_share_token('active-link'))=1;

  insert into public.access_tokens(user_id,name,token_hash,salt,prefix,expires_at,squad_profile_ids,access_level)
    values (my_id,'Test',repeat('x',48),repeat('s',32),'mock-one',now()+interval '90 days',array[a_profile],'read')
    returning id into item_id;
  update public.access_tokens set revoked_at=now() where id=item_id and user_id=my_id;
  assert found;
  update public.access_tokens set revoked_at=null where id=item_id;
  assert not found;
  begin
    insert into public.access_tokens(user_id,name,token_hash,salt,prefix,expires_at,squad_profile_ids)
      values (my_id,'Test',repeat('y',48),repeat('k',32),'mock-two',now()+interval '90 days',array[b_profile]);
    raise exception 'Expected token scope enforcement';
  exception when insufficient_privilege then null;
  end;

  insert into public.kudos(id,owner_id,to_profile_id,theme,to_name,from_name,message,sent_at)
    values ('card-one',my_id,a_profile,'{}','Rae','Test','Thank you',now());
  perform public.kudos_add_reaction('card-one','star',my_id);
  perform public.kudos_add_reaction('card-one','star',my_id);
  insert into public.kudos(id,owner_id,to_profile_id,theme,to_name,from_name,message,sent_at)
    values ('card-one',my_id,a_profile,'{}','Rae','Test','Thanks again',now())
    on conflict (id) do update set owner_id=excluded.owner_id,message=excluded.message;
  assert (select jsonb_array_length(reactions) from public.kudos where id='card-one')=1;
  begin
    update public.kudos set to_profile_id=b_profile where id='card-one';
    raise exception 'Expected card recipient scope enforcement';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.kudos_add_reaction('card-one','star',a_profile);
    raise exception 'Expected reaction identity enforcement';
  exception when invalid_parameter_value then null;
  end;
  assert (public.peek_chat_usage()->>'daily_used')::int=0;
  assert (public.check_chat_rate_limit()->>'daily_used')::int=1;
  perform public.record_chat_usage(14);
  assert (public.peek_chat_usage()->>'daily_used')::int=1;
  reply := public.check_tool_ai_rate_limit('test','test');
  assert (reply->>'daily')::int=1 and (reply->>'allowed')::boolean;
  perform public.record_tool_ai_tokens((reply->>'id')::uuid,2,3);
  assert public.realtime_room_allowed('user-sync:' || my_id::text);
  assert not public.realtime_room_allowed('user-sync:00000000-0000-4000-8000-000000000022');
end;
$owner$;

set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000022","role":"authenticated"}';
do $other$
declare
  item text;
  seen integer;
begin
  assert (select count(*) from public.profiles)=1;
  assert (select count(id) from public.squad_profiles)=1;
  foreach item in array array['user_state','user_entities','agent_conversations','agent_messages',
      'rooms','room_state','session_invites','history_events','kudos','share_tokens','access_tokens']
  loop
    execute format('select 1 from public.%I limit 1',item);
    get diagnostics seen = row_count;
    assert seen=0, item;
  end loop;
  update public.user_entities set payload='{}' where entity_id='one';
  assert not found;
  delete from public.kudos where id='card-one';
  assert not found;
  begin
    perform public.kudos_add_reaction('card-one','star',auth.uid());
    raise exception 'Expected card ownership enforcement';
  exception when no_data_found then null;
  end;
  begin
    insert into public.kudos(id,owner_id,theme,to_name,from_name,message,sent_at,reply_to)
      values ('card-two',auth.uid(),'{}','Rae','Test','Thanks',now(),'card-one');
    raise exception 'Expected reply isolation';
  exception when foreign_key_violation then null;
  end;
  assert (public.peek_chat_usage()->>'daily_used')::int=0;
  assert (public.check_tool_ai_rate_limit('test','test')->>'daily')::int=1;
end;
$other$;

set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
do $visitor$
begin
  assert (select board_id from public.lookup_share_token('active-link'))='test-board';
  assert not exists (select from public.lookup_share_token('expired-link'));
  assert not exists (select from public.lookup_share_token('retired-link'));
  assert not exists (select from public.lookup_share_token('unknown-link'));
  assert not exists (select from public.lookup_share_token(null));
  assert public.realtime_room_allowed('visitor:retro:23456789ABCD');
  assert not public.realtime_room_allowed('user-sync:00000000-0000-4000-8000-000000000011');
end;
$visitor$;

set local role service_role;
set local request.jwt.claims = '{"role":"service_role"}';
do $backend$
begin
  assert (select count(*) from public.profiles)=2;
  assert (select count(cookie_secret) from public.squad_profiles)=2;
  assert not exists (select from public.resolve_pat(repeat('x',48),repeat('s',32)));
  assert not exists (select from public.resolve_pat('unused-fixture'));
  insert into public.access_tokens(user_id,name,token_hash,salt,prefix,expires_at,access_level)
    values ('00000000-0000-4000-8000-000000000011','Backend test',repeat('q',48),
      repeat('z',32),'mock-srv',now()+interval '10 days','read');
  assert (select access_level from public.resolve_pat(repeat('q',48),repeat('z',32)))='read';
  assert public.visitor_ai_meter('synthetic_visitor_code',true) ? 'allowed';
  perform public.purge_expired_rooms();
  perform public.purge_old_history_events();
  assert (select count(*) from public.tool_ai_usage where tokens_in=2 and tokens_out=3)=1;
  assert (select count(*) from public.chat_usage where tokens_used=14)=1;
  insert into public.mcp_call_log(user_id,action_id,duration_ms)
    values ('00000000-0000-4000-8000-000000000011','test',10);
  assert (select payload->>'saved' from public.user_entities where entity_id='one')='true';
  assert (select count(*) from public.kudos)=1;
  insert into public.kudos(id,owner_id,squad_id,from_profile_id,theme,to_name,from_name,message,sent_at)
    values ('guest-test','00000000-0000-4000-8000-000000000011',
      '10000000-0000-4000-8000-000000000011','20000000-0000-4000-8000-000000000011',
      '{}','Rae','Test','Thanks',now());
  begin
    insert into public.kudos(id,owner_id,squad_id,from_profile_id,theme,to_name,from_name,message,sent_at,reply_to)
      values ('guest-two','00000000-0000-4000-8000-000000000022',
        '10000000-0000-4000-8000-000000000022','20000000-0000-4000-8000-000000000022',
        '{}','Rae','Test','Thanks',now(),'guest-test');
    raise exception 'Expected guest reply isolation';
  exception when foreign_key_violation then null;
  end;
end;
$backend$;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000011","role":"authenticated"}';
do $cleanup$
begin
  delete from public.squads where id = '10000000-0000-4000-8000-000000000011';
  assert found;
  assert exists (select from public.kudos where id = 'guest-test'
                 and squad_id is null and from_profile_id is null);
  assert (select count(*) from public.mcp_call_log) = 1;
end;
$cleanup$;
reset role;
rollback;
