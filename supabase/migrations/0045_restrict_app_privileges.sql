-- Apply as postgres, after 0044, in a transaction. No application rows are changed.
-- These grants describe what a browser needs in addition to passing RLS.
-- Keep the platform schemas, subscriptions and existing service DML intact.
set local lock_timeout = '3s';

-- Supabase grants to individual API roles as well as the pseudo-role PUBLIC.
-- A schema-only revoke cannot cancel the built-in global function default.
alter default privileges for role postgres in schema public
  revoke all on tables from public, anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  revoke all on sequences from public, anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  revoke all on functions from public, anon, authenticated, service_role;
alter default privileges for role postgres revoke execute on functions from public;

-- Keep app-only helpers out of the API schemas. Neither the API roles nor
-- PUBLIC should be able to create objects or resolve helper names here.
create schema if not exists agile_private authorization postgres;
revoke all on schema agile_private from public, anon, authenticated, service_role;
revoke create on schema public from public, anon, authenticated, service_role;

-- Protect future app tables created from migrations, the SQL editor and
-- CREATE TABLE AS. The command runs with the table creator's privileges.
-- Ignore extensions, temporary objects and all platform-owned schemas.
create or replace function agile_private.enable_table_rls()
returns event_trigger language plpgsql security invoker set search_path = ''
as $function$
declare
  target record;
begin
  for target in
    select distinct n.nspname, c.relname
      from pg_event_trigger_ddl_commands() d
      join pg_catalog.pg_class c on d.classid = 'pg_catalog.pg_class'::regclass
                                and d.objid = c.oid
      join pg_catalog.pg_namespace n on n.oid = c.relnamespace
     where not d.in_extension and not c.relrowsecurity
       and n.nspname = 'public' and c.relkind in ('r','p')
  loop
    execute format('alter table %I.%I enable row level security',
                   target.nspname, target.relname);
  end loop;
end;
$function$;
revoke execute on function agile_private.enable_table_rls() from public, anon, authenticated, service_role;
do $install$
begin
  if not exists (select from pg_event_trigger where evtname = 'agile_enable_table_rls') then
    create event trigger agile_enable_table_rls on ddl_command_end
      when tag in ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      execute function agile_private.enable_table_rls();
  elsif not exists (
    select from pg_event_trigger where evtname = 'agile_enable_table_rls'
      and evtfoid = 'agile_private.enable_table_rls()'::regprocedure and evtenabled in ('O','A')
  ) then
    raise exception 'Unexpected existing RLS event trigger';
  end if;
end;
$install$;

-- Restrict administrative commands independently of row rules. Keep the
-- authenticated DML allowed below and deny access to backend-only tables.
do $tables$
declare
  item text;
begin
  foreach item in array array[
    'access_tokens','agent_conversations','agent_messages','chat_usage',
    'comic_entry_counts','comic_guestbook','comic_licence_requests','comic_stories',
    'comic_story_stats','comic_story_taps','comic_visit_counts','history_events',
    'kudos','mcp_call_log','profiles','room_state','rooms','session_invites',
    'share_tokens','squad_profiles','squads','tool_ai_usage','user_entities',
    'user_state','visitor_ai_config','visitor_ai_daily','visitor_ai_hourly','visitor_ai_usage'
  ] loop
    if not (select relrowsecurity from pg_class where oid = format('public.%I',item)::regclass) then
      execute format('alter table public.%I enable row level security',item);
    end if;
    execute format('revoke all on public.%I from public, anon, authenticated', item);
    execute format('revoke truncate, references, trigger on public.%I from service_role',item);
    if current_setting('server_version_num')::int >= 170000 then
      execute format('revoke maintain on public.%I from service_role',item);
    end if;
  end loop;
end;
$tables$;
revoke all on sequence public.mcp_call_log_id_seq from public, anon, authenticated;
revoke update on sequence public.mcp_call_log_id_seq from service_role;

grant select, insert, update, delete on
  public.rooms, public.room_state, public.agent_conversations,
  public.user_state, public.user_entities to authenticated;
grant select, insert, delete on public.history_events, public.agent_messages to authenticated;
grant select on public.mcp_call_log to authenticated;
alter policy mcp_call_log_select_own on public.mcp_call_log to authenticated
  using ((select auth.uid()) = user_id);

-- The sign-up trigger owns account identity. Settings edits two fields.
grant select, update (display_name, scrum_role) on public.profiles to authenticated;
drop policy if exists profiles_insert_self on public.profiles;

-- Only the server creates and maintains guest identities. A table-level
-- SELECT would override the column restriction from migration 0014.
grant select (id, squad_id, display_name, color, avatar_seed, created_at, last_seen_at, revoked_at)
  on public.squad_profiles to authenticated;
drop policy if exists squad_profiles_via_owner_insert on public.squad_profiles;
drop policy if exists squad_profiles_via_owner_update on public.squad_profiles;
drop policy if exists squad_profiles_via_owner_delete on public.squad_profiles;
grant select, delete, insert (owner_id, name, code), update (name, code, revoked_at)
  on public.squads to authenticated;

-- The listing and revoke screens need identifying metadata only. Creation
-- writes verification material once and never needs it in RETURNING.
grant select (id, user_id, name, prefix, created_at, last_used_at, expires_at,
              revoked_at, squad_profile_ids, access_level),
      insert (user_id, name, token_hash, salt, prefix, expires_at, squad_profile_ids, access_level),
      update (revoked_at), delete on public.access_tokens to authenticated;
grant select, insert (token, board_id, role, expires_at, created_by),
      update (revoked_at) on public.share_tokens to authenticated;
grant select, insert (owner_id, squad_id, tool_id, entity_id, role, profile_id, expires_at),
      update (revoked_at) on public.session_invites to authenticated;

-- The upsert updates the supplied card fields, including its conflict key.
-- Only the dedicated reaction function can modify the reactions array.
grant select, delete,
  insert (id, owner_id, squad_id, theme, to_name, to_profile_id, from_name, from_profile_id,
          team_name, episode, message, sent_at, version, sentiment,
          fairness_score_at_send, llm_dedup_group, reply_to),
  update (id, owner_id, squad_id, theme, to_name, to_profile_id, from_name, from_profile_id,
          team_name, episode, message, sent_at, version, sentiment,
          fairness_score_at_send, llm_dedup_group, reply_to)
  on public.kudos to authenticated;

-- Revoking does not authorize editing a grant or bringing it back.
alter policy issuers_revoke_own_tokens on public.share_tokens
  using ((select auth.uid()) = created_by and revoked_at is null)
  with check ((select auth.uid()) = created_by and revoked_at is not null);
alter policy access_tokens_update_own on public.access_tokens
  using ((select auth.uid()) = user_id and revoked_at is null)
  with check ((select auth.uid()) = user_id and revoked_at is not null);
alter policy access_tokens_insert_own on public.access_tokens
  with check (
    (select auth.uid()) = user_id and revoked_at is null and salt is not null
    and expires_at is not null and expires_at <= now() + interval '366 days'
    and not exists (
      select from unnest(squad_profile_ids) as profile(id)
       where not exists (
         select from public.squad_profiles sp
           join public.squads s on s.id = sp.squad_id
          where sp.id = profile.id and s.owner_id = (select auth.uid())
            and sp.revoked_at is null and s.revoked_at is null
       )
    )
  );
alter policy session_invites_owner_insert on public.session_invites
  with check (
    (select auth.uid()) = owner_id and revoked_at is null
    and exists (
      select from public.squads s
       where s.id = session_invites.squad_id and s.owner_id = (select auth.uid())
         and s.revoked_at is null
    )
    and (profile_id is null or exists (
      select from public.squad_profiles sp
       where sp.id = session_invites.profile_id and sp.squad_id = session_invites.squad_id
         and sp.revoked_at is null
    ))
  );
alter policy session_invites_owner_update on public.session_invites
  using (
    (select auth.uid()) = owner_id and revoked_at is null
    and exists (select from public.squads s
                where s.id = session_invites.squad_id and s.owner_id = (select auth.uid()))
  )
  with check (
    (select auth.uid()) = owner_id and revoked_at is not null
    and exists (select from public.squads s
                where s.id = session_invites.squad_id and s.owner_id = (select auth.uid()))
  );

-- Validate related records for both INSERT and the UPDATE half of an
-- upsert. A trigger avoids recursion through an RLS policy on the same
-- table. Backend guest writes must respect the owner and squad as well.
create or replace function agile_private.check_kudos_links()
returns trigger language plpgsql security invoker set search_path = ''
as $function$
begin
  -- Foreign keys can clear the squad and both profiles in separate
  -- steps during team removal. Do not re-check unchanged links then.
  if tg_op = 'UPDATE' and new.owner_id = old.owner_id
     and (new.squad_id is null or new.squad_id is not distinct from old.squad_id)
     and (new.to_profile_id is null or new.to_profile_id is not distinct from old.to_profile_id)
     and (new.from_profile_id is null or new.from_profile_id is not distinct from old.from_profile_id)
     and (new.reply_to is null or new.reply_to is not distinct from old.reply_to)
     and (old.squad_id is distinct from new.squad_id or
          old.to_profile_id is distinct from new.to_profile_id or
          old.from_profile_id is distinct from new.from_profile_id or
          old.reply_to is distinct from new.reply_to) then
    return new;
  end if;
  if (new.squad_id is not null and not exists (
        select from public.squads s where s.id = new.squad_id and s.owner_id = new.owner_id
      )) or exists (
        select from unnest(array[new.to_profile_id,new.from_profile_id]) as ref(id)
         where ref.id is not null and not exists (
           select from public.squad_profiles sp join public.squads s on s.id = sp.squad_id
            where sp.id = ref.id and s.owner_id = new.owner_id
              and (new.squad_id is null or new.squad_id = sp.squad_id)
         )
      ) then
    -- Keep the established owner-side retry for a removed recipient.
    raise exception 'kudos.invalid_profile' using errcode = '42501';
  end if;
  if new.reply_to is not null and (
        new.reply_to = new.id or not exists (
          select from public.kudos parent
           where parent.id = new.reply_to and parent.owner_id = new.owner_id
             and (new.squad_id is null or parent.squad_id is null or parent.squad_id = new.squad_id)
        )
      ) then
    raise exception 'kudos.invalid_reply' using errcode = '23503';
  end if;
  return new;
end;
$function$;
revoke execute on function agile_private.check_kudos_links() from public, anon, authenticated, service_role;
create or replace trigger agile_check_kudos_links
  before insert or update of owner_id, squad_id, to_profile_id, from_profile_id, reply_to
  on public.kudos for each row execute function agile_private.check_kudos_links();

-- These functions are invoked by triggers, never by a browser RPC.
revoke execute on function public.touch_profile_updated_at(),
  public.touch_sync_updated_at(), public.kudos_fairness_window_enforce(),
  public.handle_new_user(), public.comic_stories_keep_first_release()
  from public, anon, authenticated, service_role;
alter function public.kudos_fairness_window_enforce() security invoker;
alter function public.kudos_fairness_window_enforce() set search_path = '';
alter function public.handle_new_user() set search_path = '';
alter function public.touch_profile_updated_at() set search_path = '';
alter function public.touch_sync_updated_at() set search_path = '';
alter function public.purge_old_history_events(interval) set search_path = '';
alter function public.purge_expired_rooms() set search_path = '';
alter function public.resolve_pat(text,text) set search_path = '';
alter function public.resolve_pat(text) set search_path = '';
revoke execute on function public.realtime_room_allowed(text) from public;
grant execute on function public.realtime_room_allowed(text) to anon, authenticated, service_role;

-- Service requests already have the DML grants needed for these jobs.
-- Keep the signup trigger as the only owner-privileged public function.
alter function public.purge_expired_rooms() security invoker;
alter function public.purge_old_history_events(interval) security invoker;
alter function public.resolve_pat(text) security invoker;
alter function public.resolve_pat(text,text) security invoker;
alter function public.visitor_ai_meter(text,boolean) security invoker;
