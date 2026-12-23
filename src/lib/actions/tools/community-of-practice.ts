/**
 * Community of Practice Kit — tool-local actions.
 *
 * Category: Portfolio & Scaling (tools plan, phase 3)
 *
 * Agent surface: tool.community_of_practice.*
 * Backing CRUD : workspace.practice_community.* (one row per community,
 *                "cop_…", kind COMMUNITY_KIND) and
 *                workspace.community_session.* (one row per session,
 *                "cops_…", kind COMMUNITY_SESSION_KIND). A CRUD delete of a
 *                session leaves the topics it covered done; the page's own
 *                delete reopens them.
 *
 *   1. list_state  — every community with its charter and what's still
 *                    open in it, coordinators, members, rhythm and next
 *                    meeting days, topics (where each came from, the
 *                    training plan made from it, the session it was done
 *                    in), the 12 newest sessions with their takeaways, the
 *                    last pulse's means and How it's going.
 *   2. add_topic   — a topic on a community's backlog, by the kit's one
 *                    topic rule (lib/community/topics: the stored list's
 *                    cap, the cut title's key, the row's size), as the
 *                    page's form and the community-topic route apply it.
 *   3. set_votes   — topics' vote counts, refused when the row would no
 *                    longer fit ENTITY_ROW_MAX_BYTES (fitsRow).
 *   4. log_session — a session that met, marking the open topics it covered
 *                    done in it, as the page's log does.
 *   5. add_member  — a member, with their team and role.
 *
 * Communities are read through lib/community/read, sessions through
 * lib/community/model, plans through lib/training/read, as the page reads
 * them. Example communities are listed and marked, left out of the total,
 * and never changed ("example"). Pulse counts come from the room or the
 * page's count entry only, never from here, and sending takeaways on stays
 * on the page: a takeaway's sentTo lists only the routes whose target is
 * still there. Nothing here reaches other people: every verb is the
 * visitor's own data.
 */

import { z } from "zod";
import { registry } from "../registry";
import {
  countWords,
  dateWords,
  detailLine,
  quotedList,
  quotedWords,
  shownList,
  type DetailField,
} from "../confirm-words";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { serverGetEntity, serverListEntities, serverUpsertEntity } from "../server-store";
import {
  COMMUNITY_KIND,
  COMMUNITY_MEMBER_ROLES,
  COMMUNITY_SESSION_FORMATS,
  COMMUNITY_SESSION_KIND,
  TOOL_LIST_MAX,
  TOOL_TEXT_MAX,
  TRAINING_PLAN_KIND,
  type CommunitySession,
  type HandoffRouteId,
  type PracticeCommunity,
} from "@/lib/stores/workspace-types";
import { CHARTER_FORMAT, charterOf, charterGapLines } from "@/lib/community/charter";
import { nextSessionDays } from "@/lib/community/cadence";
import { communityHealth } from "@/lib/community/health";
import {
  FORMAT_LABELS,
  buildSession,
  fitsRow,
  newPartId,
  newSessionId,
  readSessions,
  sessionsOf,
  topicState,
  validateSession,
  withMember,
  withSessionLogged,
  withVotes,
} from "@/lib/community/model";
import { orderedPulses, pulseLines } from "@/lib/community/pulse";
import { readCommunities } from "@/lib/community/read";
import { appendTopic, newTopic, topicRefusal } from "@/lib/community/topics";
import { sourceLabel } from "@/lib/handoffs/sources";
import { plansFromTopic, readTrainingPlans, realPlans } from "@/lib/training/read";
import { WA_ID, WA_KIND, normalizeAgreement } from "@/lib/working-agreement/model";
import { isExampleId } from "@/lib/utils/example-id";

const ws = () => useWorkspaceStore.getState();
const nowIso = () => new Date().toISOString();
const KIND_DECISION = "workspace:decision";
const KIND_IMPEDIMENT = "workspace:impediment";

/** Today where the server or browser runs, "YYYY-MM-DD". */
function localToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** The latest day it is anywhere (UTC+14): a session may be logged on it, whatever the caller's zone. */
const latestDay = () => new Date(Date.now() + 14 * 3_600_000).toISOString().slice(0, 10);

/** Where the verbs read and write: the browser's store, or the user's rows on the server. */
interface Store {
  communities: () => Promise<unknown[]>;
  sessions: () => Promise<unknown[]>;
  plans: () => Promise<unknown[]>;
  putCommunity: (c: PracticeCommunity) => Promise<void>;
  putSession: (s: CommunitySession) => Promise<void>;
  /** The ids a route's targets have now, where its hand-off route finds them. */
  targetIds: (route: HandoffRouteId) => Promise<string[]>;
}

const isRow = (r: unknown): r is { id: string } =>
  typeof r === "object" && r !== null && typeof (r as { id?: unknown }).id === "string";

/** The ids of a list's rows (a malformed row has none). */
const rowIds = (rows: unknown): string[] =>
  Array.isArray(rows) ? rows.filter(isRow).map((r) => r.id) : [];

/** The agreement's rule ids, read as its route reads them (none when there is none). */
const ruleIds = (raw: unknown): string[] =>
  raw ? normalizeAgreement(raw).rules.map((r) => r.id) : [];

export const browserCommunityStore: Store = {
  communities: async () => ws().practiceCommunities ?? [],
  sessions: async () => ws().communitySessions ?? [],
  plans: async () => ws().trainingPlans ?? [],
  putCommunity: async (c) => ws().upsertPracticeCommunity(c),
  putSession: async (s) => ws().upsertCommunitySession(s),
  targetIds: async (route) => {
    const w = ws();
    switch (route) {
      case "decision":
        return rowIds(w.decisions);
      case "agreement-rule":
        return ruleIds((w.workingAgreements ?? []).find((d) => d.id === WA_ID));
      case "impediment":
        return rowIds(w.impediments);
      default:
        return [];
    }
  },
};

export const serverCommunityStore = (userId: string): Store => ({
  communities: () => serverListEntities<PracticeCommunity>(userId, COMMUNITY_KIND),
  sessions: () => serverListEntities<CommunitySession>(userId, COMMUNITY_SESSION_KIND),
  plans: () => serverListEntities(userId, TRAINING_PLAN_KIND),
  putCommunity: async (c) => {
    await serverUpsertEntity<PracticeCommunity>(userId, COMMUNITY_KIND, c);
  },
  putSession: async (s) => {
    await serverUpsertEntity<CommunitySession>(userId, COMMUNITY_SESSION_KIND, s);
  },
  targetIds: async (route) => {
    switch (route) {
      case "decision":
        return rowIds(await serverListEntities(userId, KIND_DECISION));
      case "agreement-rule":
        return ruleIds(await serverGetEntity(userId, WA_KIND, WA_ID));
      case "impediment":
        return rowIds(await serverListEntities(userId, KIND_IMPEDIMENT));
      default:
        return [];
    }
  },
});

/** Sessions shown per community. */
const SESSIONS_LISTED = 12;

async function listState(store: Store) {
  const communities = readCommunities(await store.communities());
  const sessions = readSessions(await store.sessions());
  const plans = realPlans(readTrainingPlans(await store.plans()));
  const today = localToday();
  // Which takeaways still reach their target: each route's targets read once.
  const routes = new Set<HandoffRouteId>();
  for (const s of sessions)
    for (const t of s.takeaways ?? []) for (const l of t.sentTo ?? []) routes.add(l.route);
  const live = new Map(
    await Promise.all(
      Array.from(routes, async (r) => [r, new Set(await store.targetIds(r))] as const)
    )
  );
  const sessionIds = new Set(sessions.map((s) => s.id));
  return {
    total: communities.filter((c) => !isExampleId(c.id)).length,
    communities: communities.map((c) => {
      const own = sessionsOf(sessions, c.id);
      const sections = charterOf(c);
      const [pulse] = orderedPulses(c);
      return {
        id: c.id,
        example: isExampleId(c.id),
        name: c.name,
        kind: c.kind,
        status: c.status,
        brief: c.brief ?? null,
        charter: {
          sections: CHARTER_FORMAT.sections.map((def) => ({
            id: def.id,
            label: def.label,
            items: (sections[def.id] ?? []).map((i) => ({ id: i.id, text: i.text })),
          })),
          gaps: charterGapLines(sections),
        },
        coordinators: c.coordinators ?? [],
        members: (c.members ?? []).map((m) => ({
          name: m.name,
          team: m.team ?? null,
          role: m.role,
        })),
        cadence: c.cadence ?? null,
        nextSessions: nextSessionDays(c.cadence, today, 3),
        topics: (c.topics ?? []).map((t) => {
          const state = topicState(t, sessionIds);
          return {
            id: t.id,
            title: t.title,
            detail: t.detail ?? null,
            proposedBy: t.proposedBy ?? null,
            votes: t.votes,
            status: t.status,
            from: sourceLabel(t.sourceRef),
            plannedIn: plansFromTopic(plans, t.id)[0]?.title ?? null,
            doneIn: t.doneIn ?? null,
            sessionRemoved: state === "done-removed",
          };
        }),
        sessions: own.slice(0, SESSIONS_LISTED).map((s) => ({
          id: s.id,
          date: s.date,
          title: s.title,
          format: s.format,
          topics: s.topicIds ?? [],
          attendees: s.attendees ?? null,
          takeaways: (s.takeaways ?? []).map((t) => ({
            id: t.id,
            text: t.text,
            sentTo: (t.sentTo ?? [])
              .filter((l) => live.get(l.route)?.has(l.targetId))
              .map((l) => l.route),
          })),
        })),
        pulse: pulse
          ? {
              at: pulse.at,
              responses: pulse.responses,
              questions: pulseLines(pulse).map((q) => ({ id: q.id, text: q.text, mean: q.mean })),
            }
          : null,
        health: communityHealth(c, own, today),
        updatedAt: c.updatedAt,
      };
    }),
  };
}

/** The community to write, as stored and as read, or why not. */
async function writable(
  store: Store,
  id: string
): Promise<
  { stored: PracticeCommunity; community: PracticeCommunity } | { reason: "not_found" | "example" }
> {
  const stored = (await store.communities()).find((r) => isRow(r) && r.id === id);
  const [community] = readCommunities(stored ? [stored] : []);
  if (!community) return { reason: "not_found" };
  if (isExampleId(community.id)) return { reason: "example" };
  return { stored: stored as PracticeCommunity, community };
}

const CommunityIdParam = z.string().min(1).max(64).describe("The community's id (see list_state).");

// ──────── tool.community_of_practice.list_state ────────
registry.register({
  id: "tool.community_of_practice.list_state",
  toolId: "tool.community_of_practice",
  name: "list_state",
  category: "read",
  description:
    "Summarise the communities of practice, guilds and chapters. Returns {total (leaves examples out), communities:{id, example (true for one from Load example), name, kind ('community'|'guild'|'chapter'), status ('forming'|'active'|'resting'), brief|null, charter:{sections:{id, label, items:{id, text}[]}[], gaps (what's still open, as sentences)}, coordinators, members:{name, team|null, role ('core'|'regular'|'drop-in')}[], cadence:{every, from, time?, minutes?}|null, nextSessions (the next 3 meeting days), topics:{id, title, detail|null, proposedBy|null, votes, status ('open'|'done'|'dropped'), from|null (where it was sent from), plannedIn|null (the training plan made from it), doneIn|null (the session it was done in), sessionRemoved (done in a session since removed)}[], sessions:{id, date, title, format, topics (topic ids), attendees|null, takeaways:{id, text, sentTo (the routes it was sent on whose target is still there)}[]}[] (the 12 newest), pulse:{at, responses, questions:{id, text, mean|null (held back under 3 answers)}[]}|null (the last one), health (How it's going, as sentences), updatedAt}[]}. Edit a community or a session with workspace.practice_community.* and workspace.community_session.*.",
  paramsSchema: z.object({}),
  handler: async () => listState(browserCommunityStore),
  mcpHandler: async (_params, ctx) => listState(serverCommunityStore(ctx.userId)),
});

const AddTopicParams = z.object({
  communityId: CommunityIdParam,
  title: z.string().trim().min(1).max(TOOL_TEXT_MAX.short).describe("The topic, as a short title."),
  detail: z
    .string()
    .trim()
    .max(TOOL_TEXT_MAX.capture)
    .optional()
    .describe("What it's about, in a sentence or two."),
  proposedBy: z.string().trim().max(TOOL_TEXT_MAX.short).optional().describe("Who brought it."),
});

async function addTopic(store: Store, params: z.infer<typeof AddTopicParams>) {
  const found = await writable(store, params.communityId);
  if (!("community" in found)) return { added: false as const, reason: found.reason };
  const now = nowIso();
  const topic = newTopic(
    { title: params.title, detail: params.detail, proposedBy: params.proposedBy },
    newPartId(),
    now
  );
  const refused = topicRefusal(found.stored, found.community, topic, now);
  if (refused) {
    const reason = refused === "too_big" ? "too_large" : refused;
    return { added: false as const, reason };
  }
  await store.putCommunity(appendTopic(found.stored, topic, now));
  return { added: true as const, topicId: topic.id };
}

// ──────── tool.community_of_practice.add_topic ────────
registry.register({
  id: "tool.community_of_practice.add_topic",
  toolId: "tool.community_of_practice",
  name: "add_topic",
  category: "write",
  requiresConfirmation: false,
  description: `Add a topic to a community's backlog, open with no votes. A title the community already has (case and spacing ignored) isn't added again; the list holds ${TOOL_LIST_MAX.communityTopics} topics. Returns {added: true, topicId}, or {added: false, reason: 'not_found' | 'example' (example communities aren't changed) | 'full' | 'duplicate' | 'too_large' (the community is too big to save another topic)}.`,
  paramsSchema: AddTopicParams,
  handler: (params) => addTopic(browserCommunityStore, params),
  mcpHandler: (params, ctx) => addTopic(serverCommunityStore(ctx.userId), params),
});

const SetVotesParams = z.object({
  communityId: CommunityIdParam,
  votes: z
    .array(
      z.object({
        topicId: z.string().min(1).max(64).describe("The topic's id (see list_state)."),
        votes: z.number().int().min(0).max(999),
      })
    )
    .min(1)
    .max(TOOL_LIST_MAX.communityTopics),
});

type SetVotesInput = z.infer<typeof SetVotesParams>;

/**
 * The community with set_votes' counts, as it was and after, and how many
 * changed, or why not. Shared with its confirm line, so the card reads the
 * rules the write does.
 */
function planVotes(
  found: Awaited<ReturnType<typeof writable>>,
  votes: SetVotesInput["votes"]
):
  | { before: PracticeCommunity; community: PracticeCommunity; updated: number }
  | { reason: "not_found" | "example" | "unknown_topic" | "too_large" } {
  if (!("community" in found)) return { reason: found.reason };
  const result = withVotes(found.community, votes, nowIso());
  if ("unknown" in result) return { reason: "unknown_topic" };
  // A count with more digits grows the row: it must still fit one synced row.
  if (result.updated > 0 && !fitsRow(result.community)) return { reason: "too_large" };
  return { before: found.community, community: result.community, updated: result.updated };
}

async function setVotes(store: Store, params: SetVotesInput) {
  const plan = planVotes(await writable(store, params.communityId), params.votes);
  if ("reason" in plan) return { set: false as const, reason: plan.reason };
  if (plan.updated > 0) await store.putCommunity(plan.community);
  return { set: true as const, updated: plan.updated };
}

/**
 * set_votes' confirm card line: the community by its name, then the first
 * topics voted on, each by its title with the count it gets ("“Trunk-based
 * development” (5 votes)"), never a topic's id. It reads set_votes' own
 * plan; null, for the arguments read one by one, when set_votes would
 * refuse.
 */
async function setVotesDetail(params: SetVotesInput): Promise<string | null> {
  const plan = planVotes(await writable(browserCommunityStore, params.communityId), params.votes);
  if ("reason" in plan) return null;
  const topics = new Map((plan.community.topics ?? []).map((t) => [t.id, t]));
  const ids = Array.from(new Set(params.votes.map((v) => v.topicId)));
  const lines = ids.flatMap((id) => {
    const t = topics.get(id);
    return t ? [`${quotedWords(t.title)} (${countWords(t.votes, "vote")})`] : [];
  });
  return detailLine([
    ["Community", quotedWords(plan.before.name)],
    ["Votes", shownList(lines)],
  ]);
}

// ──────── tool.community_of_practice.set_votes ────────
registry.register({
  id: "tool.community_of_practice.set_votes",
  toolId: "tool.community_of_practice",
  name: "set_votes",
  category: "write",
  requiresConfirmation: false,
  confirmDetail: setVotesDetail,
  description:
    "Set topics' vote counts in a community (0–999 each), as counted in the room or a poll. Returns {set: true, updated (how many changed)}, or {set: false, reason: 'not_found' | 'example' | 'unknown_topic' | 'too_large' (the community is too big to save these counts); nothing is changed then}.",
  paramsSchema: SetVotesParams,
  handler: (params) => setVotes(browserCommunityStore, params),
  mcpHandler: (params, ctx) => setVotes(serverCommunityStore(ctx.userId), params),
});

const LogSessionParams = z.object({
  communityId: CommunityIdParam,
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .describe("The day it met, YYYY-MM-DD: today or before."),
  title: z.string().trim().min(1).max(TOOL_TEXT_MAX.short),
  format: z
    .enum(COMMUNITY_SESSION_FORMATS)
    .describe(
      "'talk', 'lean-coffee', 'demo' (show and tell), 'workshop', 'reading', 'clinic' (problem clinic), 'open-space' or 'other'."
    ),
  topicIds: z
    .array(z.string().min(1).max(64))
    .max(TOOL_LIST_MAX.communitySessionTopics)
    .optional()
    .describe("The community's topics it covered: open ones are marked done in it."),
  host: z.string().trim().max(TOOL_TEXT_MAX.short).optional(),
  attendees: z.number().int().min(0).max(999).optional().describe("How many came."),
  notes: z.string().trim().max(TOOL_TEXT_MAX.text).optional(),
});

type LogSessionInput = z.infer<typeof LogSessionParams>;

/**
 * The session log_session saves, the community with its covered topics
 * marked done (and how many), or why not. Shared with its confirm line, so
 * the card reads the rules the write does.
 */
function planSession(
  found: Awaited<ReturnType<typeof writable>>,
  params: LogSessionInput
):
  | {
      before: PracticeCommunity;
      session: ReturnType<typeof buildSession>;
      community: PracticeCommunity;
      done: number;
    }
  | { reason: "not_found" | "example" | "unknown_topic" | "future" | "invalid" | "too_large" } {
  if (!("community" in found)) return { reason: found.reason };
  const c = found.community;
  const known = new Set((c.topics ?? []).map((t) => t.id));
  if ((params.topicIds ?? []).some((id) => !known.has(id))) return { reason: "unknown_topic" };
  // The page's rule: a session is logged once it has met.
  if (params.date > latestDay()) return { reason: "future" };
  const checked = validateSession(
    {
      date: params.date,
      title: params.title,
      format: params.format,
      host: params.host ?? "",
      topicIds: params.topicIds ?? [],
      attendees: params.attendees === undefined ? "" : String(params.attendees),
      notes: params.notes ?? "",
      takeaways: [],
    },
    latestDay()
  );
  if (!checked.ok) return { reason: "invalid" };
  const now = nowIso();
  const session = buildSession(checked.values, c.id, newSessionId(), now);
  const { community, done } = withSessionLogged(c, session, now);
  if (done > 0 && !fitsRow(community)) return { reason: "too_large" };
  return { before: c, session, community, done };
}

async function logSession(store: Store, params: LogSessionInput) {
  const plan = planSession(await writable(store, params.communityId), params);
  if ("reason" in plan) return { logged: false as const, reason: plan.reason };
  const { session, community, done } = plan;
  await store.putSession(session);
  if (done > 0) await store.putCommunity(community);
  return { logged: true as const, sessionId: session.id, topicsDone: done };
}

/**
 * log_session's confirm card line: the community by its name, the session
 * by its title, its format as the page labels it and its day ("“Testing
 * tools” (Lean Coffee), 2 Dec 2026"), and the topics it covers by their
 * titles, never their ids; then the host and how many came. It reads
 * log_session's own plan; null, for the arguments read one by one, when
 * log_session would refuse.
 */
async function logSessionDetail(params: LogSessionInput): Promise<string | null> {
  const plan = planSession(await writable(browserCommunityStore, params.communityId), params);
  if ("reason" in plan) return null;
  const { session } = plan;
  const titles = new Map((plan.before.topics ?? []).map((t) => [t.id, t.title]));
  const covered = Array.from(new Set(params.topicIds ?? [])).map((id) => titles.get(id) ?? "");
  const day = dateWords(session.date) ?? session.date;
  const fields: DetailField[] = [
    ["Community", quotedWords(plan.before.name)],
    ["Session", `${quotedWords(session.title)} (${FORMAT_LABELS[session.format]}), ${day}`],
  ];
  if (covered.length > 0) fields.push(["Topics", quotedList(covered)]);
  if (session.host) fields.push(["Host", session.host]);
  if (session.attendees !== undefined) fields.push(["People", String(session.attendees)]);
  return detailLine(fields);
}

// ──────── tool.community_of_practice.log_session ────────
registry.register({
  id: "tool.community_of_practice.log_session",
  toolId: "tool.community_of_practice",
  name: "log_session",
  category: "write",
  requiresConfirmation: false,
  description:
    "Log a session a community held, with the topics it covered (each open one is marked done in it), the host, how many came and notes. Takeaways are added on the page. Returns {logged: true, sessionId, topicsDone}, or {logged: false, reason: 'not_found' | 'example' | 'unknown_topic' | 'future' (a session is logged once it has met) | 'invalid' (a day that doesn't exist) | 'too_large'}.",
  paramsSchema: LogSessionParams,
  confirmDetail: logSessionDetail,
  handler: (params) => logSession(browserCommunityStore, params),
  mcpHandler: (params, ctx) => logSession(serverCommunityStore(ctx.userId), params),
});

const AddMemberParams = z.object({
  communityId: CommunityIdParam,
  name: z.string().trim().min(1).max(TOOL_TEXT_MAX.short),
  team: z.string().trim().max(TOOL_TEXT_MAX.short).optional().describe("Their team."),
  role: z
    .enum(COMMUNITY_MEMBER_ROLES)
    .optional()
    .describe("'core' (keeps it going), 'regular' (the default) or 'drop-in'."),
});

async function addMember(store: Store, params: z.infer<typeof AddMemberParams>) {
  const found = await writable(store, params.communityId);
  if (!("community" in found)) return { added: false as const, reason: found.reason };
  const now = nowIso();
  const memberId = newPartId();
  const next = withMember(
    found.community,
    { name: params.name, team: params.team, role: params.role ?? "regular" },
    memberId,
    now,
    localToday()
  );
  // "blank" can't happen here (the name is trimmed and required), but reads as a bad name.
  if (typeof next === "string") {
    return { added: false as const, reason: next === "blank" ? ("invalid" as const) : next };
  }
  if (!fitsRow(next)) return { added: false as const, reason: "too_large" as const };
  await store.putCommunity(next);
  return { added: true as const, memberId };
}

// ──────── tool.community_of_practice.add_member ────────
registry.register({
  id: "tool.community_of_practice.add_member",
  toolId: "tool.community_of_practice",
  name: "add_member",
  category: "write",
  requiresConfirmation: false,
  description: `Add a member to a community, with their team and role (members come from many teams). A name it already has (case ignored) isn't added again; it holds ${TOOL_LIST_MAX.communityMembers} members. Returns {added: true, memberId}, or {added: false, reason: 'not_found' | 'example' | 'full' | 'duplicate' | 'too_large'}.`,
  paramsSchema: AddMemberParams,
  handler: (params) => addMember(browserCommunityStore, params),
  mcpHandler: (params, ctx) => addMember(serverCommunityStore(ctx.userId), params),
});
