-- 0043_comic_editions.sql
--
-- Room for the new weekly editions (AAW-001 to AAW-1600 and beyond). Edition n
-- is episode 26 + n, so numbers now run past 999.
--
-- 1. Every episode range check goes from 999 to 99999, matching MAX_EP in
--    src/lib/comics/entry.ts: comic_stories (1..), comic_entry_counts and
--    comic_visit_counts (0.., where 0 is the plain address), comic_story_taps
--    and comic_story_stats (27.., weekly stories only). The checks were made
--    inline in 0029, 0034, 0035 and 0036, so Postgres named them itself. Each
--    single-column check on ep is dropped by what it covers, not by a guessed
--    name, then made again under a fixed name. comic_stories'
--    ep_matches_collection check covers two columns and stays as it is.
-- 2. try_action ("Try this week") may be up to 400 characters, not 160: the
--    new field notes end with longer lines.
-- 3. A new column, cover_path: a 768 x 403 WebP cut from the same crop as the
--    share image, for cards, the home banner and the intros. It names a file
--    in the comic-panels bucket, like share_path.
-- 4. comic_reorder_queue as in 0038, plus cover_path, so a reorder moves the
--    cover with its story (test/comics/portal.test.tsx checks this).
--
-- Idempotent: checks are dropped and made again, `add column if not exists`,
-- and `create or replace`.

-- ══════════════════════════════════════════════════════════════════════
-- 1. Episode ranges
-- ══════════════════════════════════════════════════════════════════════
do $$
declare
  t record;
  c record;
begin
  for t in
    select *
      from (values
        ('comic_stories',      1),
        ('comic_entry_counts', 0),
        ('comic_visit_counts', 0),
        ('comic_story_taps',   27),
        ('comic_story_stats',  27)
      ) as v (tbl, low)
  loop
    for c in
      select con.conname
        from pg_constraint as con
        join pg_attribute as att
          on att.attrelid = con.conrelid
         and att.attname = 'ep'
       where con.conrelid = format('public.%I', t.tbl)::regclass
         and con.contype = 'c'
         and con.conkey = array[att.attnum]
    loop
      execute format('alter table public.%I drop constraint %I', t.tbl, c.conname);
    end loop;

    execute format(
      'alter table public.%I add constraint %I check (ep between %s and 99999)',
      t.tbl, t.tbl || '_ep_check', t.low
    );
  end loop;
end;
$$;

-- ══════════════════════════════════════════════════════════════════════
-- 2. A longer "Try this week"
-- ══════════════════════════════════════════════════════════════════════
alter table public.comic_stories
  drop constraint if exists comic_stories_try_action_check;
alter table public.comic_stories
  add constraint comic_stories_try_action_check check (
    try_action is null or char_length(try_action) between 1 and 400
  );

-- ══════════════════════════════════════════════════════════════════════
-- 3. The cover
-- ══════════════════════════════════════════════════════════════════════
alter table public.comic_stories
  add column if not exists cover_path text;

alter table public.comic_stories
  drop constraint if exists comic_stories_cover_path_check;
alter table public.comic_stories
  add constraint comic_stories_cover_path_check check (
    cover_path is null
    or cover_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|jpg)$'
  );

comment on column public.comic_stories.cover_path is
  'A 768 x 403 WebP in the comic-panels bucket, cut from the share crop. Null: use panel 1.';

-- ══════════════════════════════════════════════════════════════════════
-- 4. A reorder moves the cover too
-- ══════════════════════════════════════════════════════════════════════
create or replace function public.comic_reorder_queue(
  p_slots   int[],
  p_stories int[]
) returns void
language plpgsql
set search_path = ''
as $$
declare
  n        int := coalesce(cardinality(p_slots), 0);
  queued   int;
  snapshot public.comic_stories[];
  taps     public.comic_story_taps[];
  stats    public.comic_story_stats[];
begin
  if n < 2 or n <> coalesce(cardinality(p_stories), 0) then
    raise exception 'comic_reorder_queue: slots and stories must be two lists of the same length';
  end if;
  if (select count(distinct s) from unnest(p_slots) as s) <> n
     or (select array_agg(s order by s) from unnest(p_slots) as s)
        is distinct from (select array_agg(s order by s) from unnest(p_stories) as s) then
    raise exception 'comic_reorder_queue: stories must be a reordering of the same numbers';
  end if;

  with locked as (
    select ep
      from public.comic_stories
     where ep = any (p_slots)
       and collection = 'weekly'
       and (release_at is null or release_at > now())
       and first_released_at is null
       for update
  )
  select count(*) into queued from locked;
  if queued <> n then
    raise exception 'comic_reorder_queue: every number must be a weekly story that has never been out';
  end if;

  select array_agg(s) into snapshot
    from public.comic_stories as s
   where s.ep = any (p_slots);

  -- Cleared first: source_id is unique, and a swap would collide row by row.
  update public.comic_stories set source_id = null where ep = any (p_slots);

  -- Every column but the number, its collection, book page, dates and created_at.
  update public.comic_stories as t
     set source_id       = s.source_id,
         title           = s.title,
         lesson          = s.lesson,
         squad_question  = s.squad_question,
         cast_names      = s.cast_names,
         themes          = s.themes,
         panels          = s.panels,
         share_path      = s.share_path,
         cover_path      = s.cover_path,
         quiz            = s.quiz,
         try_tool        = s.try_tool,
         guess           = s.guess,
         try_action      = s.try_action,
         extras_draft    = s.extras_draft,
         print_shortlist = s.print_shortlist,
         updated_at      = now()
    from unnest(p_slots, p_stories) as m (slot, story)
    join unnest(snapshot) as s on s.ep = m.story
   where t.ep = m.slot;

  -- Taken and removed in one statement, so a tap landing in between isn't lost.
  with gone as (
    delete from public.comic_story_taps as x
     where x.ep = any (p_slots)
    returning x
  )
  select array_agg(gone.x) into taps from gone;

  insert into public.comic_story_taps as t (ep, kind, choice, count)
  select m.slot, x.kind, x.choice, x.count
    from unnest(p_slots, p_stories) as m (slot, story)
    join unnest(taps) as x on x.ep = m.story
  on conflict (ep, kind, choice)
  do update set count = t.count + excluded.count;

  with gone as (
    delete from public.comic_story_stats as x
     where x.ep = any (p_slots)
    returning x
  )
  select array_agg(gone.x) into stats from gone;

  insert into public.comic_story_stats as t (ep, week, metric, bucket, count)
  select m.slot, x.week, x.metric, x.bucket, x.count
    from unnest(p_slots, p_stories) as m (slot, story)
    join unnest(stats) as x on x.ep = m.story
  on conflict (ep, week, metric, bucket)
  do update set count = t.count + excluded.count;
end;
$$;

-- `from public` alone isn't enough: Supabase grants EXECUTE explicitly to anon
-- and authenticated (see 0025). Service role only.
revoke all on function public.comic_reorder_queue(int[], int[])
  from public, anon, authenticated;
grant execute on function public.comic_reorder_queue(int[], int[]) to service_role;
