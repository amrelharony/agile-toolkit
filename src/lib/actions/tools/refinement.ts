/**
 * Refinement — tool-local actions (the tools plan's phase 3, P3.10 B2:
 * refinement with several teams).
 *
 * Category: Ceremonies
 *
 * Agent surface: tool.refinement.*
 * Backing CRUD : workspace.multi_team_refinement.* (create, list, update,
 *                delete): a session where several teams refine one backlog,
 *                kind MULTI_TEAM_REFINEMENT_KIND, "mtref_…" ids. At most one
 *                is open. The stories are workspace.story.*; their
 *                Definition of Ready checks stay on the page.
 *
 *   1. list_sessions  — the open session per team (its stories, how many
 *                       are ready and unsized), the stories that need more
 *                       than one team, those with no likely team, the
 *                       questions and what was sent to the Dependency Map;
 *                       then the earlier sessions.
 *   2. start_session  — open a session for two to eight teams.
 *   3. set_story_team — a story's likely team, the others it also needs and
 *                       a question for one of them.
 *   4. end_session    — close the open session.
 *
 * Every read goes through readMultiTeamRefinements, as the page's does:
 * picks for a story that is gone are dropped, and only the newest open
 * session counts as open. A story's dependency counts as sent only while
 * its node is still on the Dependency Map (one deleted there can be sent
 * again); the send itself stays on the page. Example stories live in the
 * page's own store, never in the workspace, so a verb never sees one.
 * Nothing here reaches other people: every verb is the visitor's own data.
 */

import { z } from "zod";
import { registry } from "../registry";
import { detailLine, quotedWords, shownList, type DetailField } from "../confirm-words";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { serverGetEntity, serverListEntities, serverUpsertEntity } from "../server-store";
import {
  MULTI_TEAM_REFINEMENT_KIND,
  MULTI_TEAM_REFINEMENT_MAX as MAX,
  type MultiTeamPick,
  type MultiTeamRefinement,
  type Story,
} from "@/lib/stores/workspace-types";
import {
  closedSessions,
  dependencyNodeIds,
  endedSession,
  liveDependencyLinks,
  multiTeamSummary,
  newMultiTeamSession,
  newMultiTeamSessionId,
  openSession,
  pickFor,
  readMultiTeamRefinements,
  sessionFits,
  staleOpenSessions,
  startProblem,
  withPick,
  type PickRefusal,
} from "@/lib/refinement/multi-team";
import { isRefinementCandidate } from "@/lib/refinement/story-state";
import { isExampleId } from "@/lib/utils/example-id";
import { todayLocalISO } from "@/lib/utils/formatters";

const ws = () => useWorkspaceStore.getState();
const nowIso = () => new Date().toISOString();

const KIND_STORY = "workspace:story";
const KIND_DEPMAP = "workspace:dependencyMap";
// MUST match DEPENDENCY_MAP_ID in lib/handoffs/targets/dependency.ts.
const DM_ID = "dependency-map:current";

/** Where the verbs read and write: the browser's store, or the user's rows on the server. */
interface Store {
  sessions: () => Promise<unknown[]>;
  put: (s: MultiTeamRefinement) => Promise<void>;
  stories: () => Promise<unknown[]>;
  /** The Dependency Map's graph, where a sent story's node lives. */
  dependencyMap: () => Promise<unknown>;
}

const browserStore: Store = {
  sessions: async () => ws().multiTeamRefinements ?? [],
  put: async (s) => ws().upsertMultiTeamRefinement(s),
  stories: async () => ws().stories ?? [],
  dependencyMap: async () => (ws().dependencyMaps ?? []).find((d) => d.id === DM_ID) ?? null,
};

const serverStore = (userId: string): Store => ({
  sessions: () => serverListEntities<MultiTeamRefinement>(userId, MULTI_TEAM_REFINEMENT_KIND),
  put: async (s) => {
    await serverUpsertEntity<MultiTeamRefinement>(userId, MULTI_TEAM_REFINEMENT_KIND, s);
  },
  stories: () => serverListEntities<Story>(userId, KIND_STORY),
  dependencyMap: () => serverGetEntity(userId, KIND_DEPMAP, DM_ID),
});

const isStory = (r: unknown): r is Story =>
  typeof r === "object" &&
  r !== null &&
  typeof (r as { id?: unknown }).id === "string" &&
  typeof (r as { title?: unknown }).title === "string";

/** The workspace's stories (example rows left out), and the sessions read against them (and as stored). */
async function load(store: Store) {
  const stories = (await store.stories()).filter(isStory).filter((s) => !isExampleId(s.id));
  const raw = await store.sessions();
  const sessions = readMultiTeamRefinements(
    raw,
    stories.map((s) => s.id)
  );
  return { stories, sessions, raw };
}

// ──────── tool.refinement.list_sessions ────────

async function listSessions(store: Store) {
  const { stories, sessions } = await load(store);
  const open = openSession(sessions);
  let openOut = null;
  if (open) {
    // The open session reads the stories still to refine, in stored order.
    const summary = multiTeamSummary(open, stories.filter(isRefinementCandidate));
    const nodes = dependencyNodeIds(await store.dependencyMap());
    openOut = {
      id: open.id,
      title: open.title,
      date: open.date,
      teams: open.teams,
      byTeam: summary.byTeam,
      multiTeam: summary.multiTeam,
      undecided: summary.undecided,
      questions: summary.questions.map((q) => ({
        storyId: q.storyId,
        question: q.question,
        for: q.for ?? null,
      })),
      sent: open.picks
        .filter((p) => liveDependencyLinks(p.sentTo, nodes).length > 0)
        .map((p) => p.storyId),
    };
  }
  return {
    open: openOut,
    closed: closedSessions(sessions).map((s) => ({
      id: s.id,
      title: s.title,
      date: s.date,
      teams: s.teams,
      picks: s.picks.length,
    })),
  };
}

registry.register({
  id: "tool.refinement.list_sessions",
  toolId: "tool.refinement",
  name: "list_sessions",
  category: "read",
  description:
    "Summarise refinement with several teams. Returns {open: {id, title, date, teams, byTeam: {team, storyIds, ready, unsized}[] (each team's likely stories among those still to refine, backlog or to do, and how many are ready and unsized), multiTeam (story ids that need more than one team), undecided (story ids with no likely team yet), questions: {storyId, question, for|null}[], sent (story ids whose dependency is still on the Dependency Map; one deleted there can be sent again)} | null, closed: {id, title, date, teams, picks (how many stories had a pick)}[] (the earlier sessions, the one closed last first)}. At most one session is open. Story titles and readiness are in workspace.story.list.",
  paramsSchema: z.object({}),
  handler: async () => listSessions(browserStore),
  mcpHandler: async (_params, ctx) => listSessions(serverStore(ctx.userId)),
});

// ──────── tool.refinement.start_session ────────

const StartParams = z.object({
  teams: z
    .array(z.string().trim().min(1).max(MAX.team))
    .min(1)
    .max(MAX.teams)
    .describe("The teams refining together, by name: two to eight, each once."),
  title: z
    .string()
    .trim()
    .max(MAX.title)
    .optional()
    .describe('The session\'s title. Default "Refinement <today>", e.g. "Refinement 1 Dec 2026".'),
});

async function startSession(store: Store, params: z.infer<typeof StartParams>) {
  const { sessions } = await load(store);
  const open = openSession(sessions);
  if (open) {
    return { created: false as const, reason: "session_open" as const, sessionId: open.id };
  }
  const problem = startProblem(params.teams);
  if (problem === "duplicate_team" || problem === "too_few_teams") {
    return { created: false as const, reason: problem };
  }
  const session = newMultiTeamSession({
    id: newMultiTeamSessionId(),
    teams: params.teams,
    date: todayLocalISO(),
    title: params.title,
    now: nowIso(),
  });
  await store.put(session);
  return {
    created: true as const,
    sessionId: session.id,
    title: session.title,
    teams: session.teams,
  };
}

registry.register({
  id: "tool.refinement.start_session",
  toolId: "tool.refinement",
  name: "start_session",
  category: "write",
  requiresConfirmation: false,
  description:
    "Start refinement with several teams: two to eight teams, each once (case ignored), and an optional title. Only one session is open at a time. Returns {created: true, sessionId, title, teams}, or {created: false, reason: 'session_open' (end the open one first; its sessionId is returned) | 'too_few_teams' | 'duplicate_team'}. Then give stories their teams with set_story_team.",
  paramsSchema: StartParams,
  handler: (params) => startSession(browserStore, params),
  mcpHandler: (params, ctx) => startSession(serverStore(ctx.userId), params),
});

// ──────── tool.refinement.set_story_team ────────

const SetTeamParams = z.object({
  storyId: z.string().min(1).max(64).describe("The story (workspace.story id), backlog or to do."),
  team: z
    .string()
    .trim()
    .min(1)
    .max(MAX.team)
    .nullable()
    .describe("Its likely team, one of the session's teams; null for not decided."),
  also: z
    .array(z.string().trim().min(1).max(MAX.team))
    .max(MAX.also)
    .optional()
    .describe(
      "Other teams it also needs, from the session's teams; replaces the list. Omit to keep it."
    ),
  question: z
    .string()
    .max(MAX.question)
    .optional()
    .describe('A question for another team; "" clears it. Omit to keep it.'),
  questionFor: z
    .string()
    .trim()
    .min(1)
    .max(MAX.team)
    .nullable()
    .optional()
    .describe("The team the question is for, one of the session's teams; null for none."),
});

type SetTeamInput = z.infer<typeof SetTeamParams>;

/**
 * The open session with the story's pick changed, the story, and its pick
 * after (none when it holds nothing now), or why set_story_team refuses.
 * Shared with its confirm line, so the card reads the rules the write does.
 */
function planStoryTeam(
  { stories, sessions }: Pick<Awaited<ReturnType<typeof load>>, "stories" | "sessions">,
  params: SetTeamInput
):
  | { session: MultiTeamRefinement; story: Story; pick: MultiTeamPick | undefined }
  | { reason: "example" | "no_session" | "unknown_story" | PickRefusal | "too_big" } {
  if (isExampleId(params.storyId)) return { reason: "example" };
  const open = openSession(sessions);
  if (!open) return { reason: "no_session" };
  const story = stories.find((s) => s.id === params.storyId);
  if (!story || !isRefinementCandidate(story)) return { reason: "unknown_story" };
  const result = withPick(
    open,
    story.id,
    {
      team: params.team,
      ...(params.also !== undefined ? { also: params.also } : {}),
      ...(params.question !== undefined ? { question: params.question } : {}),
      ...(params.questionFor !== undefined ? { questionFor: params.questionFor } : {}),
    },
    nowIso()
  );
  if (!("session" in result)) return { reason: result.reason };
  if (!sessionFits(result.session)) return { reason: "too_big" };
  return { session: result.session, story, pick: pickFor(result.session, story.id) };
}

async function setStoryTeam(store: Store, params: SetTeamInput) {
  const plan = planStoryTeam(await load(store), params);
  if ("reason" in plan) return { set: false as const, reason: plan.reason };
  const { story, pick } = plan;
  await store.put(plan.session);
  return {
    set: true as const,
    storyId: story.id,
    team: pick?.team ?? null,
    also: pick?.also ?? [],
    question: pick?.question ?? null,
    questionFor: pick?.questionFor ?? null,
  };
}

/**
 * set_story_team's confirm card line, in the team panel's words: the story
 * by its title, its likely team as the session spells it ("Not decided"
 * for null), then what else was sent: the other teams it also needs, the
 * question for another team and who it is for ("Any team" for null). A
 * cleared list or question reads as a label alone. It reads
 * set_story_team's own plan; null, for the arguments read one by one, when
 * set_story_team would refuse.
 */
async function setStoryTeamDetail(params: SetTeamInput): Promise<string | null> {
  const plan = planStoryTeam(await load(browserStore), params);
  if ("reason" in plan) return null;
  const { story, pick } = plan;
  const fields: DetailField[] = [
    ["Story", quotedWords(story.title)],
    ["Likely team", pick?.team ?? "Not decided"],
  ];
  if (params.also !== undefined) {
    const also = pick?.also ?? [];
    fields.push(also.length > 0 ? ["Also needs", shownList(also, 3)] : ["Needs no other team", ""]);
  }
  if (params.question !== undefined) {
    const question = quotedWords(pick?.question ?? "");
    fields.push(question ? ["Question", question] : ["Clears the question", ""]);
  }
  if (params.questionFor !== undefined) {
    fields.push(["Question for", pick?.questionFor ?? "Any team"]);
  }
  return detailLine(fields);
}

registry.register({
  id: "tool.refinement.set_story_team",
  toolId: "tool.refinement",
  name: "set_story_team",
  category: "write",
  requiresConfirmation: false,
  confirmDetail: setStoryTeamDetail,
  description:
    "In the open refinement session with several teams, set a story's likely team (null: not decided), the other teams it also needs and a question for one of them. Team names are matched with case ignored; the likely team is left out of 'also'. Returns {set: true, storyId, team|null, also, question|null, questionFor|null}, or {set: false, reason: 'no_session' | 'unknown_story' (not a backlog or to-do story) | 'unknown_team' (not one of the session's teams) | 'example' (example stories aren't changed) | 'full' (100 stories have picks) | 'too_big' (the session is too big to save)}. Sending a story that needs several teams to the Dependency Map stays on the page.",
  paramsSchema: SetTeamParams,
  handler: (params) => setStoryTeam(browserStore, params),
  mcpHandler: (params, ctx) => setStoryTeam(serverStore(ctx.userId), params),
});

// ──────── tool.refinement.end_session ────────

async function endSession(store: Store) {
  const { stories, sessions, raw } = await load(store);
  const open = openSession(sessions);
  if (!open) return { ended: false as const, reason: "no_session" as const };
  const now = nowIso();
  // An older session still stored as open reads as closed: it is stored
  // closed too, as the page does, or it would read as the open one after this.
  const stale = staleOpenSessions(
    raw,
    stories.map((s) => s.id),
    now
  );
  await store.put(endedSession(open, now));
  for (const s of stale) await store.put(s);
  return { ended: true as const, sessionId: open.id };
}

/**
 * end_session's confirm card line: the open session by its title. Null,
 * for the arguments read one by one, when there is none to end.
 */
async function endSessionDetail(): Promise<string | null> {
  const open = openSession((await load(browserStore)).sessions);
  return open ? detailLine([["Session", quotedWords(open.title)]]) : null;
}

registry.register({
  id: "tool.refinement.end_session",
  toolId: "tool.refinement",
  name: "end_session",
  category: "write",
  requiresConfirmation: false,
  confirmDetail: endSessionDetail,
  description:
    "End the open refinement session with several teams: it moves to the earlier sessions, read only, with its picks kept; an older session still stored as open (it already reads as an earlier one) is stored closed with it. Returns {ended: true, sessionId}, or {ended: false, reason: 'no_session'}.",
  paramsSchema: z.object({}),
  handler: async () => endSession(browserStore),
  mcpHandler: async (_params, ctx) => endSession(serverStore(ctx.userId)),
});
