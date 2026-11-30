-- 0042_realtime_phase3_rooms.sql
--
-- Admit the tools plan's phase 3 room tools to the visitor branch of the
-- Realtime room policy: four vote tools, then three quiz tools.
--  - Team Assessments (team-assessments), Feedback Studio (feedback-studio),
--    the Management Kit (management-kit) and Team Types (team-topologies) run
--    vote rooms like Quick Vote's: private ballots encrypted to the host, of
--    which only the totals reach it (src/lib/realtime/vote-room).
--  - Know Each Other (know-each-other), Quiz (quiz) and Ice Breaker
--    (icebreaker) run quiz rooms: each person sends only an encrypted pick
--    among the host's options, the host scores them in memory, and only how
--    many got each question right, without names, can be saved
--    (src/lib/realtime/quiz-room).
-- Each room is a visitor room like every other, `visitor:<tool>:<code>`.
-- Every other phase 3 tool that runs a room borrows an admitted one (Coaching
-- Studio, Training Planner, the Community of Practice Kit, ADKAR, the Team
-- Structure Game and Liberating Structures run Quick Vote's; Open Space,
-- Liberating Structures and Buy-a-Feature the Audience Wall's; ROOM_LENDERS
-- in src/lib/realtime/visitor-rooms.ts), so none of them needs a line here.
--
-- WHY: 0041 admits only the topic shape of the tools it lists. With
-- NEXT_PUBLIC_PRIVATE_ROOMS=1 (production), a private channel for any other
-- tool is refused, so until this is pushed these seven tools' live rooms
-- can't connect (their one-screen ways still work). The regex becomes:
--
--   ^visitor:(planning-poker|retro|health-check|psych-safety|mood-tracker|kano-model|buy-a-feature|hundred-dollar-test|quick-vote|audience-wall|picker|team-mixer|card-decks|relative-sizing|team-assessments|feedback-studio|know-each-other|quiz|management-kit|icebreaker|team-topologies):[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{12}$
--
-- The tools are listed in the order of VISITOR_TOOLS
-- (src/lib/realtime/visitor-rooms.ts); the test
-- test/realtime/visitor-topic-migration.test.ts checks the newest
-- migration that defines this function agrees with it, and that each
-- migration's list is a growing prefix: new tools at the end. A new visitor
-- tool needs a new migration that re-creates this function with the tool
-- added. The number may change when the phase merges (other migrations land
-- too); the test finds the newest one by content, not by name.
--
-- WHAT DOES NOT CHANGE: everything else is 0041's function exactly (and so
-- 0039's, 0028's, 0027's and 0026's): every other branch (owner room token,
-- guest room token, the owner's own feeds), the signature, `language sql`,
-- `stable`, `set search_path = ''`, the comment and the explicit grant. The
-- 12-character code shape stays. The policies on realtime.messages already
-- call this function, so they are not touched. Public channels
-- (NEXT_PUBLIC_PRIVATE_ROOMS unset) never consult it, so applying it changes
-- nothing for them.
--
-- The regex is POSIX (`~`, case-sensitive), anchored at both ends. A null
-- topic makes it null, and the coalesce below turns that into false.
--
-- ROLLING BACK: re-run the `create or replace function` block of 0041 in
-- the SQL editor (it is idempotent); these seven tools' private channels are
-- refused again. Nothing else needs undoing.
--
-- EMERGENCY BRAKE (see RUNBOOK "Emergency brake"): to stop every visitor
-- room at once, re-create this function without the visitor line (keep
-- `set search_path = ''` and the grant), then undo it by re-running this
-- file's function block.
--
-- Idempotent: create or replace, re-grant.

create or replace function public.realtime_room_allowed(topic text)
returns boolean
language sql
stable
set search_path = ''
as $$
  -- Every branch is null-safe: no JWT, a missing claim or a null topic make
  -- that branch null or false, and the coalesce turns "unknown" into false.
  select coalesce(
    -- Visitor rooms: code-gated, joinable with the plain anon key. Only the
    -- app's own tools and 12-character codes (0027; 0028 added Kano,
    -- Buy-a-Feature and the $100 Test; 0039 the Phase 1 room tools; 0041
    -- Relative Sizing; 0042 the phase 3 vote and quiz tools).
    topic ~ '^visitor:(planning-poker|retro|health-check|psych-safety|mood-tracker|kano-model|buy-a-feature|hundred-dollar-test|quick-vote|audience-wall|picker|team-mixer|card-decks|relative-sizing|team-assessments|feedback-studio|know-each-other|quiz|management-kit|icebreaker|team-topologies):[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{12}$'

    -- Owner room token: any tool room.
    or (
      (auth.jwt() ->> 'iss') = 'agile-toolkit'
      and (auth.jwt() ->> 'room_owner') = 'true'
      and topic like 'tool:%'
    )

    -- Guest room token: exactly the topics in its `rooms` array. The CASE
    -- guarantees jsonb_array_elements_text never sees a non-array (it raises
    -- on a scalar, and AND does not promise evaluation order).
    or (
      (auth.jwt() ->> 'iss') = 'agile-toolkit'
      and case
        when jsonb_typeof(auth.jwt() -> 'rooms') = 'array' then exists (
          select 1
          from jsonb_array_elements_text(auth.jwt() -> 'rooms') as allowed(room)
          where allowed.room = topic
        )
        else false
      end
    )

    -- The signed-in owner's own feeds, on their Supabase session JWT. Compared
    -- as text (`sub`) rather than through auth.uid(), whose uuid cast would
    -- raise on a malformed subject. Room tokens are role `anon`, so they never
    -- reach these feeds.
    or (
      (auth.jwt() ->> 'role') = 'authenticated'
      and (auth.jwt() ->> 'sub') is not null
      and topic in (
        'user-sync:' || (auth.jwt() ->> 'sub'),
        'history:' || (auth.jwt() ->> 'sub'),
        'agent-conversations-live'
      )
    ),
    false
  );
$$;

comment on function public.realtime_room_allowed(text) is
  'Realtime Authorization for private channels: may the caller''s JWT use this topic? See migration 0026.';

-- Explicit, because the policies run as `anon` and `authenticated` (see the
-- 0025 note in 0026). The function reads only the caller's own JWT claims,
-- so letting anyone call it reveals nothing.
grant execute on function public.realtime_room_allowed(text) to anon, authenticated, service_role;
