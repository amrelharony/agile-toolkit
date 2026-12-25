-- 0044_user_entities_colon_kinds.sql
--
-- Let user_entities.kind hold a colon, so the owner's workspace can sync.
--
-- WHY: 0005 allows only letters, digits, _ and - in `kind`. Every workspace
-- collection is written as `workspace:<name>`: by the browser's sync
-- (registerCollection in src/lib/stores/workspace-store.ts), by MCP
-- (src/lib/actions/server-store.ts) and by a restore of a backup
-- (src/lib/sync/restore-account.ts). Under 0005's check each of those rows is
-- refused (23514), so sprints, stories, risks and the rest stay in the one
-- browser they were made in. user_state.store_key has always allowed the
-- colon; this gives `kind` the same.
--
-- The names stay as they are in the code: a database whose check was widened
-- by hand already holds rows under them.
--
-- Checks on `kind` alone are found by what they say, not by name: one that
-- takes the app's kinds is left as it is, and only one that refuses them is
-- replaced. So this is safe to run twice, on a database that was already
-- widened, and on one with no check left. The new check takes everything the
-- old one took. The table is locked for as long as reading it once takes.
--
-- The new pattern is checked against every kind the app registers by
-- test/sync/database-contract.test.ts.
--
-- ROLLING BACK: not needed; the old code writes the same kinds.

do $$
declare
  c record;
  takes boolean;
  narrow int := 0;
begin
  for c in
    select con.conname, pg_get_expr(con.conbin, con.conrelid) as rule
      from pg_constraint as con
      join pg_attribute as att
        on att.attrelid = con.conrelid
       and att.attname = 'kind'
     where con.conrelid = 'public.user_entities'::regclass
       and con.contype = 'c'
       and con.conkey = array[att.attnum]
  loop
    execute format('select %s from (values (%L::text)) as probe (kind)', c.rule, 'workspace:a11yTracker')
      into takes;
    if takes is false then
      execute format('alter table public.user_entities drop constraint %I', c.conname);
      narrow := narrow + 1;
    end if;
  end loop;

  -- Not over a check of this name that was kept: it takes the kinds already.
  if narrow > 0 and not exists (
    select 1
      from pg_constraint
     where conrelid = 'public.user_entities'::regclass
       and conname = 'user_entities_kind_check'
  ) then
    alter table public.user_entities
      add constraint user_entities_kind_check
      check (char_length(kind) between 1 and 64 and kind ~ '^[a-zA-Z0-9:_-]+$');
  end if;
end;
$$;
