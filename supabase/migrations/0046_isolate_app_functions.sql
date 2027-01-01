-- After 0045. Keep the API signatures while running each privileged
-- operation as a narrowly scoped, non-login role that is subject to RLS.
-- No browser or server API role receives membership in these roles.
set local lock_timeout = '3s';

do $roles$
declare
  r text;
begin
  foreach r in array array['agile_link_reader','agile_meter_writer','agile_kudos_writer'] loop
    if not exists (select from pg_roles where rolname = r) then
      execute format('create role %I nologin noinherit', r);
    elsif not exists (
      select from pg_roles x
       where x.rolname = r and not (x.rolsuper or x.rolcanlogin or x.rolbypassrls
         or x.rolcreaterole or x.rolcreatedb or x.rolreplication or x.rolinherit)
         and not exists (
           select from pg_auth_members m
            where m.member = x.oid or
              (m.roleid = x.oid and m.member <> 'postgres'::regrole)
         )
         and exists (
           select from pg_proc where pronamespace = 'agile_private'::regnamespace
             and proowner = x.oid
         )
    ) then
      raise exception 'Unexpected existing database role %', r;
    end if;
    execute format('grant %I to postgres with inherit true, set true',r);
  end loop;
end;
$roles$;

-- CREATE is needed only for the ownership changes within this transaction.
grant usage, create on schema agile_private
  to agile_link_reader, agile_meter_writer, agile_kudos_writer;
grant usage on schema public
  to agile_link_reader, agile_meter_writer, agile_kudos_writer;

-- SQL-standard bodies bind the references when the DDL is parsed. No
-- grant on the platform's auth schema or API usage of agile_private is
-- needed. The id always comes from the request's existing auth context.
create or replace function agile_private.caller_id()
returns uuid language sql stable security invoker set search_path = ''
return auth.uid();
revoke all on function agile_private.caller_id() from public, anon, authenticated, service_role;
grant execute on function agile_private.caller_id() to agile_meter_writer, agile_kudos_writer;

-- The link reader cannot write or read the issuer's identity.
grant select (token, board_id, role, expires_at, created_at, revoked_at)
  on public.share_tokens to agile_link_reader;
drop policy if exists agile_active_links on public.share_tokens;
create policy agile_active_links on public.share_tokens for select to agile_link_reader
  using (revoked_at is null and expires_at > now());

-- Keep per-account metering separate from both anonymous usage and the
-- browser roles. Counters cannot be deleted or reassigned by the writer.
grant select (user_id, created_at, id, model), insert (user_id, tokens_used, model),
  update (tokens_used, model) on public.chat_usage to agile_meter_writer;
grant select (user_id, created_at, id), insert (user_id, task, model),
  update (tokens_in, tokens_out) on public.tool_ai_usage to agile_meter_writer;
drop policy if exists agile_chat_meter on public.chat_usage;
create policy agile_chat_meter on public.chat_usage to agile_meter_writer
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists agile_tool_meter on public.tool_ai_usage;
create policy agile_tool_meter on public.tool_ai_usage to agile_meter_writer
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- A reaction is the only field this role can change.
grant select (id, owner_id, reactions), update (reactions) on public.kudos to agile_kudos_writer;
drop policy if exists agile_reaction_read on public.kudos;
create policy agile_reaction_read on public.kudos for select to agile_kudos_writer
  using (owner_id = (select auth.uid()));
drop policy if exists agile_reaction_write on public.kudos;
create policy agile_reaction_write on public.kudos for update to agile_kudos_writer
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

-- A visitor with the exact unexpired share link may read its description.
-- Anonymous callers still have no direct table or schema access.
create or replace function agile_private.lookup_share_token(p_token text)
returns table (token text, board_id text, role text, expires_at timestamptz,
               created_at timestamptz, revoked_at timestamptz)
language sql stable strict security definer set search_path = ''
as $$
  select t.token, t.board_id, t.role, t.expires_at, t.created_at, t.revoked_at
    from public.share_tokens t
   where char_length(p_token) between 8 and 100 and t.token = p_token
     and t.revoked_at is null and t.expires_at > now();
$$;

-- Keep the windows, quotas and response keys of migrations 0020 and 0021.
-- A preview never reserves a turn. Reservations serialize for one owner.
create or replace function agile_private.chat_budget(reserve_turn boolean)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := agile_private.caller_id();
  daily int;
  weekly int;
  monthly int;
  allowed boolean;
begin
  if uid is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if reserve_turn then
    perform pg_advisory_xact_lock(hashtext(uid::text || '_agent_rate'));
  end if;
  select count(*) filter (where c.created_at > now() - interval '24 hours'),
         count(*) filter (where c.created_at > now() - interval '7 days'),
         count(*)
    into daily, weekly, monthly
    from public.chat_usage c
   where c.user_id = uid and c.created_at > now() - interval '30 days';
  allowed := daily < 200 and weekly < 1000 and monthly < 4000;
  if allowed and reserve_turn then
    insert into public.chat_usage (user_id, tokens_used, model) values (uid, 0, 'openclaw');
    daily := daily + 1;
    weekly := weekly + 1;
    monthly := monthly + 1;
  end if;
  return jsonb_build_object(
    'allowed', allowed,
    'daily_used', daily, 'daily_max', 200, 'weekly_used', weekly, 'weekly_max', 1000,
    'monthly_used', monthly, 'monthly_max', 4000);
end;
$$;

create or replace function agile_private.record_chat_usage(p_tokens integer, p_model text)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := agile_private.caller_id();
begin
  if uid is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  update public.chat_usage
     set tokens_used = greatest(0, coalesce(p_tokens, 0)), model = coalesce(left(p_model,80),model)
   where user_id = uid and id = (
     select id from public.chat_usage where user_id = uid order by created_at desc limit 1
   );
end;
$$;

-- The existing tool limits and transaction lock from migration 0040.
create or replace function agile_private.check_tool_ai_rate_limit(
  p_task  text,
  p_model text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id     uuid    := agile_private.caller_id();
  v_daily       integer;
  v_weekly      integer;
  v_monthly     integer;
  v_daily_max   integer := 300;
  v_weekly_max  integer := 1500;
  v_monthly_max integer := 5000;
  v_allowed     boolean := true;
  v_id          uuid    := null;
  v_now         timestamptz := now();
  v_task        text    := left(coalesce(nullif(btrim(p_task), ''), 'unknown'), 80);
  v_model       text    := left(coalesce(nullif(btrim(p_model), ''), 'unknown'), 80);
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  perform pg_advisory_xact_lock(hashtext(v_user_id::text || '_tool_ai_rate'));
  select count(*) into v_daily
    from public.tool_ai_usage
   where user_id = v_user_id
     and created_at > v_now - interval '24 hours';
  select count(*) into v_weekly
    from public.tool_ai_usage
   where user_id = v_user_id
     and created_at > v_now - interval '7 days';
  select count(*) into v_monthly
    from public.tool_ai_usage
   where user_id = v_user_id
     and created_at > v_now - interval '30 days';
  if v_daily >= v_daily_max or v_weekly >= v_weekly_max or v_monthly >= v_monthly_max then
    v_allowed := false;
  end if;
  if v_allowed then
    insert into public.tool_ai_usage (user_id, task, model)
    values (v_user_id, v_task, v_model)
    returning id into v_id;
    v_daily   := v_daily + 1;
    v_weekly  := v_weekly + 1;
    v_monthly := v_monthly + 1;
  end if;
  return jsonb_build_object(
    'allowed',     v_allowed,
    'daily',       v_daily,
    'daily_max',   v_daily_max,
    'weekly',      v_weekly,
    'weekly_max',  v_weekly_max,
    'monthly',     v_monthly,
    'monthly_max', v_monthly_max,
    'id',          v_id
  );
end;
$$;

create or replace function agile_private.record_tool_ai_tokens(
  p_id         uuid,
  p_tokens_in  integer,
  p_tokens_out integer
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := agile_private.caller_id();
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  update public.tool_ai_usage
     set tokens_in  = greatest(0, coalesce(p_tokens_in, 0)),
         tokens_out = greatest(0, coalesce(p_tokens_out, 0))
   where id = p_id
     and user_id = v_user_id;
end;
$$;

create or replace function agile_private.kudos_add_reaction(
  p_kudos_id text, p_emoji text, p_by_profile_id uuid
)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := agile_private.caller_id();
  existing_reactions jsonb;
begin
  if uid is null or uid is distinct from p_by_profile_id then
    raise exception 'kudos.missing_profile' using errcode = 'invalid_parameter_value';
  end if;
  if p_emoji is null or char_length(btrim(p_emoji)) not between 1 and 32 then
    raise exception 'kudos.invalid_emoji' using errcode = 'invalid_parameter_value';
  end if;
  select reactions into existing_reactions from public.kudos
   where id = p_kudos_id and owner_id = uid for update;
  if not found then
    raise exception 'kudos.not_found' using errcode = 'no_data_found';
  end if;
  -- A retry is successful even at the reaction cap.
  if exists (select from jsonb_array_elements(existing_reactions) e
              where e->>'emoji' = p_emoji and e->>'byProfileId' = uid::text) then
    return;
  end if;
  if jsonb_array_length(existing_reactions) >= 24 then
    raise exception 'kudos.reactions_full' using errcode = 'check_violation';
  end if;
  update public.kudos
     set reactions = existing_reactions || jsonb_build_object(
       'emoji', p_emoji, 'byProfileId', uid::text,
       'at', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
   where id = p_kudos_id and owner_id = uid;
end;
$$;

alter function agile_private.lookup_share_token(text) owner to agile_link_reader;
alter function agile_private.chat_budget(boolean) owner to agile_meter_writer;
alter function agile_private.record_chat_usage(integer,text) owner to agile_meter_writer;
alter function agile_private.check_tool_ai_rate_limit(text,text) owner to agile_meter_writer;
alter function agile_private.record_tool_ai_tokens(uuid,integer,integer) owner to agile_meter_writer;
alter function agile_private.kudos_add_reaction(text,text,uuid) owner to agile_kudos_writer;
revoke create on schema agile_private from agile_link_reader, agile_meter_writer, agile_kudos_writer;

-- Keep the names and parameter names used by PostgREST and older clients.
-- These invoker entry points use early-bound references so that no API
-- role can resolve names in the helper schema.
do $install_lookup$
begin
  execute $statement$
create or replace function public.lookup_share_token(p_token text)
returns table (token text, board_id text, role text, expires_at timestamptz,
               created_at timestamptz, revoked_at timestamptz)
language sql stable security invoker set search_path = ''
begin atomic
  select * from agile_private.lookup_share_token(p_token);
end
  $statement$;
end;
$install_lookup$;

create or replace function public.check_chat_rate_limit()
returns jsonb language sql security invoker set search_path = ''
return agile_private.chat_budget(true);

create or replace function public.peek_chat_usage()
returns jsonb language sql security invoker set search_path = ''
return agile_private.chat_budget(false);

create or replace function public.record_chat_usage(p_tokens integer, p_model text default 'openclaw')
returns void language sql security invoker set search_path = ''
return agile_private.record_chat_usage(p_tokens,p_model);

create or replace function public.check_tool_ai_rate_limit(p_task text, p_model text)
returns jsonb language sql security invoker set search_path = ''
return agile_private.check_tool_ai_rate_limit(p_task,p_model);

create or replace function public.record_tool_ai_tokens(p_id uuid, p_tokens_in integer, p_tokens_out integer)
returns void language sql security invoker set search_path = ''
return agile_private.record_tool_ai_tokens(p_id,p_tokens_in,p_tokens_out);

create or replace function public.kudos_add_reaction(
  p_kudos_id text, p_emoji text, p_by_profile_id uuid
)
returns void language sql security invoker set search_path = ''
return agile_private.kudos_add_reaction(p_kudos_id,p_emoji,p_by_profile_id);

revoke execute on function
  public.lookup_share_token(text), agile_private.lookup_share_token(text),
  public.check_chat_rate_limit(), public.peek_chat_usage(), agile_private.chat_budget(boolean),
  public.record_chat_usage(integer,text), agile_private.record_chat_usage(integer,text),
  public.check_tool_ai_rate_limit(text,text), agile_private.check_tool_ai_rate_limit(text,text),
  public.record_tool_ai_tokens(uuid,integer,integer), agile_private.record_tool_ai_tokens(uuid,integer,integer),
  public.kudos_add_reaction(text,text,uuid), agile_private.kudos_add_reaction(text,text,uuid)
  from public, anon, authenticated, service_role;

grant execute on function public.lookup_share_token(text), agile_private.lookup_share_token(text)
  to anon, authenticated;
grant execute on function
  public.check_chat_rate_limit(), public.peek_chat_usage(), agile_private.chat_budget(boolean),
  public.record_chat_usage(integer,text), agile_private.record_chat_usage(integer,text),
  public.check_tool_ai_rate_limit(text,text), agile_private.check_tool_ai_rate_limit(text,text),
  public.record_tool_ai_tokens(uuid,integer,integer), agile_private.record_tool_ai_tokens(uuid,integer,integer),
  public.kudos_add_reaction(text,text,uuid), agile_private.kudos_add_reaction(text,text,uuid)
  to authenticated;

notify pgrst, 'reload schema';
