/**
 * The Community of Practice Kit's model: the names each kind, status, role,
 * topic state and session format shows under, the sessions' reader, and the
 * changes the page and Amr's verbs make to a community (start one, add a
 * member or a topic, set votes, log a session and mark its topics done, take
 * a session away and reopen them).
 *
 * Communities are read through lib/community/read (frozen); sessions through
 * `readSessions` here. A reader repairs shape only: a topic whose session was
 * removed keeps its `doneIn` and reads as "Done (session removed)", and a
 * session whose community is gone stays as it is.
 *
 * Pure and server-safe: no store, no React, no zod.
 */

import { nanoid } from "nanoid";
import {
  COMMUNITY_BRIEF_MAX,
  COMMUNITY_KINDS,
  COMMUNITY_SESSION_FORMATS,
  ENTITY_ROW_MAX_BYTES,
  HANDOFF_ROUTE_IDS,
  TOOL_LIST_MAX,
  TOOL_TEXT_MAX,
  type CommunityCadence,
  type CommunityKind,
  type CommunityMember,
  type CommunityMemberRole,
  type CommunitySession,
  type CommunitySessionFormat,
  type CommunityStatus,
  type CommunityTopic,
  type CommunityTopicStatus,
  type HandoffLink,
  type HandoffRouteId,
  type PracticeCommunity,
} from "@/lib/stores/workspace-types";
import { cutText } from "@/lib/utils/cut-text";
import { isExampleId } from "@/lib/utils/example-id";
import { jsonBytes } from "@/lib/utils/json-bytes";
import { newTopic, topicRefusal, appendTopic, type TopicInput, type TopicRefusal } from "./topics";

/* ── Names ───────────────────────────────────────────────────────── */

export const KIND_LABELS: Readonly<Record<CommunityKind, string>> = {
  community: "Community",
  guild: "Guild",
  chapter: "Chapter",
};

export const STATUS_LABELS: Readonly<Record<CommunityStatus, string>> = {
  forming: "Getting started",
  active: "Active",
  resting: "Resting",
};

export const ROLE_LABELS: Readonly<Record<CommunityMemberRole, string>> = {
  core: "Core",
  regular: "Regular",
  "drop-in": "Drops in",
};

export const TOPIC_STATUS_LABELS: Readonly<Record<CommunityTopicStatus, string>> = {
  open: "Open",
  done: "Done",
  dropped: "Dropped",
};

export const FORMAT_LABELS: Readonly<Record<CommunitySessionFormat, string>> = {
  talk: "Talk and questions",
  "lean-coffee": "Lean Coffee",
  demo: "Show and tell",
  workshop: "Hands-on workshop",
  reading: "Read and discuss",
  clinic: "Problem clinic",
  "open-space": "Open space",
  other: "Something else",
};

/** Formats another tool runs well: the page links there when that tool exists. */
export const FORMAT_LINKS: Partial<
  Record<CommunitySessionFormat, { toolId: string; text: string }>
> = {
  "lean-coffee": { toolId: "retro", text: "Run it in Retro with the Lean Coffee format" },
  workshop: { toolId: "liberating-structures", text: "Pick a structure for it" },
  "open-space": { toolId: "open-space", text: "Run it in Open Space" },
};

export const CADENCE_LABELS: Readonly<Record<CommunityCadence, string>> = {
  weekly: "every week",
  fortnightly: "every two weeks",
  monthly: "every month",
  quarterly: "every three months",
};

/* ── Ids and sizes ───────────────────────────────────────────────── */

export const newCommunityId = () => `cop_${nanoid(8)}`;
export const newSessionId = () => `cops_${nanoid(8)}`;
/** A topic's, member's, takeaway's or pulse's id inside a row. */
export const newPartId = () => nanoid(8);

/** The sentence a write too big for one synced row gets (the CRUD's fitsRow). */
export const COMMUNITY_TOO_BIG =
  "This community is too big to save. Shorten or remove some lines. Nothing was saved.";

/** Whether a community still fits one synced row. */
export const fitsRow = (row: unknown): boolean => jsonBytes(row) <= ENTITY_ROW_MAX_BYTES;

/** One line, trimmed: line breaks and runs of spaces become one space. */
export const oneLine = (text: string): string => text.replace(/\s+/g, " ").trim();

/** A name's key: case and spacing don't count. */
export const nameKey = (name: string): string => oneLine(name).toLowerCase();

/** Words for a button's name or an Undo line, cut to a phrase. */
export function shortText(text: string, max = 40): string {
  const t = oneLine(text);
  return t.length > max ? `${cutText(t, max - 1).trimEnd()}…` : t;
}

/** "3 sessions", "1 session": a count with its noun. */
export const plural = (n: number, one: string, many = `${one}s`): string =>
  `${n} ${n === 1 ? one : many}`;

/**
 * Names for repeated controls, each its own: a name more than one entry
 * shares gets its place among them, "(1 of 2)", in the order given.
 */
export function uniqueNames(names: readonly string[]): string[] {
  const total = new Map<string, number>();
  for (const n of names) total.set(n, (total.get(n) ?? 0) + 1);
  const seen = new Map<string, number>();
  return names.map((n) => {
    const of = total.get(n) ?? 1;
    if (of < 2) return n;
    const k = (seen.get(n) ?? 0) + 1;
    seen.set(n, k);
    return `${n} (${k} of ${of})`;
  });
}

/** "16 Nov 2026" for a day ("YYYY-MM-DD"); "" for anything else. */
export function dayLabel(day: string | undefined): string {
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return "";
  const d = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** Whether `v` is a real calendar day, "YYYY-MM-DD". */
export function isDay(v: unknown): v is string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const t = Date.parse(`${v}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === v;
}

/** Whole days from `from` to `to` (both days); NaN for anything else. */
export function daysBetween(from: string, to: string): number {
  if (!isDay(from) || !isDay(to)) return NaN;
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/* ── Sessions ────────────────────────────────────────────────────── */

type Row = Record<string, unknown>;
const isRow = (v: unknown): v is Row => typeof v === "object" && v !== null && !Array.isArray(v);
const isId = (v: unknown): v is string => typeof v === "string" && v !== "" && v.length <= 64;
const whole = (v: unknown, min: number, max: number): v is number =>
  Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
const ROUTES = new Set<string>(HANDOFF_ROUTE_IDS);

/** Valid hand-off links only, one per route (the last one wins); undefined when none is left. */
function links(raw: unknown): HandoffLink[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const byRoute = new Map<string, HandoffLink>();
  for (const l of raw) {
    if (!isRow(l) || typeof l.route !== "string" || !ROUTES.has(l.route)) continue;
    if (typeof l.targetId !== "string" || !l.targetId || typeof l.at !== "string" || !l.at) {
      continue;
    }
    byRoute.delete(l.route);
    byRoute.set(l.route, { route: l.route as HandoffRouteId, targetId: l.targetId, at: l.at });
  }
  return byRoute.size > 0 ? Array.from(byRoute.values()) : undefined;
}

const text = (v: unknown, max: number): string | undefined =>
  typeof v === "string" && v.trim() !== "" ? cutText(v, max) : undefined;

function readSession(raw: unknown): CommunitySession | null {
  if (!isRow(raw) || !isId(raw.id) || !isId(raw.communityId) || !isDay(raw.date)) return null;
  const title = text(raw.title, TOOL_TEXT_MAX.short);
  if (!title) return null;
  const host = text(raw.host, TOOL_TEXT_MAX.short);
  const notes = text(raw.notes, TOOL_TEXT_MAX.text);
  const topicIds = Array.isArray(raw.topicIds)
    ? Array.from(new Set(raw.topicIds.filter(isId))).slice(0, TOOL_LIST_MAX.communitySessionTopics)
    : undefined;
  const takeaways = Array.isArray(raw.takeaways)
    ? raw.takeaways
        .flatMap((t) => {
          if (!isRow(t) || !isId(t.id)) return [];
          const words = text(t.text, TOOL_TEXT_MAX.capture);
          if (!words) return [];
          const sentTo = links(t.sentTo);
          return [{ id: t.id, text: words, ...(sentTo ? { sentTo } : {}) }];
        })
        .slice(0, TOOL_LIST_MAX.communitySessionTakeaways)
    : undefined;
  const format = (COMMUNITY_SESSION_FORMATS as readonly string[]).includes(raw.format as string)
    ? (raw.format as CommunitySessionFormat)
    : "other";
  return {
    id: raw.id,
    communityId: raw.communityId,
    date: raw.date,
    title,
    format,
    ...(host ? { host } : {}),
    ...(topicIds && topicIds.length > 0 ? { topicIds } : {}),
    ...(whole(raw.attendees, 0, 999) ? { attendees: raw.attendees } : {}),
    ...(notes ? { notes } : {}),
    ...(takeaways && takeaways.length > 0 ? { takeaways } : {}),
    createdAt: typeof raw.createdAt === "string" ? raw.createdAt : "",
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : "",
  };
}

/**
 * The sessions that read, in order: a row with no id, community, day or
 * title is dropped; an unknown format reads as "other"; the lists keep
 * their caps, takeaways with words, links that are valid.
 */
export function readSessions(raw: unknown): CommunitySession[] {
  return Array.isArray(raw)
    ? raw.map(readSession).filter((s): s is CommunitySession => s !== null)
    : [];
}

/** One community's sessions, newest first (by day, then by when they were logged). */
export function sessionsOf(
  sessions: readonly CommunitySession[],
  communityId: string
): CommunitySession[] {
  return sessions
    .filter((s) => s.communityId === communityId)
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
}

/* ── Starting a community ────────────────────────────────────────── */

export interface CommunityValues {
  name: string;
  kind: CommunityKind;
  brief: string;
}

export type CommunityErrors = Partial<Record<keyof CommunityValues, string>>;

/** The start form's check: a name, a kind, a brief within its cap. */
export function validateCommunity(v: {
  name: string;
  kind: string;
  brief: string;
}): { ok: true; values: CommunityValues } | { ok: false; errors: CommunityErrors } {
  const errors: CommunityErrors = {};
  const name = oneLine(v.name);
  if (!name) errors.name = "Name the community.";
  else if (name.length > TOOL_TEXT_MAX.short) {
    errors.name = `Keep the name to ${TOOL_TEXT_MAX.short} characters.`;
  }
  if (!(COMMUNITY_KINDS as readonly string[]).includes(v.kind)) {
    errors.kind = "Pick a community, a guild or a chapter.";
  }
  const brief = v.brief.trim();
  if (brief.length > COMMUNITY_BRIEF_MAX) {
    errors.brief = `Keep the brief to ${COMMUNITY_BRIEF_MAX.toLocaleString("en-GB")} characters.`;
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, values: { name, kind: v.kind as CommunityKind, brief } };
}

/** A new community: getting started, an empty charter, no members or topics yet. */
export function blankCommunity(v: CommunityValues, id: string, now: string): PracticeCommunity {
  return {
    id,
    name: v.name,
    kind: v.kind,
    status: "forming",
    ...(v.brief ? { brief: v.brief } : {}),
    sections: {},
    createdAt: now,
    updatedAt: now,
  };
}

/* ── Members ─────────────────────────────────────────────────────── */

/** How many members each role has. */
export function roleCounts(
  c: Pick<PracticeCommunity, "members">
): Record<CommunityMemberRole, number> {
  const out: Record<CommunityMemberRole, number> = { core: 0, regular: 0, "drop-in": 0 };
  for (const m of c.members ?? []) out[m.role]++;
  return out;
}

export type MemberRefusal = "full" | "duplicate" | "blank";

/** The community with one more member, or why not: the list is full, or the name is there. */
export function withMember(
  c: PracticeCommunity,
  m: { name: string; team?: string; role: CommunityMemberRole },
  id: string,
  now: string,
  joinedAt?: string
): PracticeCommunity | MemberRefusal {
  const name = cutText(oneLine(m.name), TOOL_TEXT_MAX.short).trimEnd();
  if (!name) return "blank";
  const members = c.members ?? [];
  if (members.some((x) => nameKey(x.name) === nameKey(name))) return "duplicate";
  if (members.length >= TOOL_LIST_MAX.communityMembers) return "full";
  const team = cutText(oneLine(m.team ?? ""), TOOL_TEXT_MAX.short).trimEnd();
  const member: CommunityMember = {
    id,
    name,
    ...(team ? { team } : {}),
    role: m.role,
    ...(isDay(joinedAt) ? { joinedAt } : {}),
  };
  return { ...c, members: [...members, member], updatedAt: now };
}

/* ── Topics ──────────────────────────────────────────────────────── */

/** How a topic reads: a done topic whose session was removed says so. */
export type TopicState = CommunityTopicStatus | "done-removed";

export const TOPIC_STATE_TEXT: Readonly<Record<TopicState, string>> = {
  ...TOPIC_STATUS_LABELS,
  "done-removed": "Done (session removed)",
};

/** A topic's state, given the ids of the sessions there are. */
export function topicState(
  t: Pick<CommunityTopic, "status" | "doneIn">,
  sessionIds: ReadonlySet<string>
): TopicState {
  if (t.status === "done" && t.doneIn && !sessionIds.has(t.doneIn)) return "done-removed";
  return t.status;
}

/** The topics by votes, most first; equal votes oldest first; then as stored. */
export function orderedTopics(c: Pick<PracticeCommunity, "topics">): CommunityTopic[] {
  return (c.topics ?? [])
    .map((t, i) => ({ t, i }))
    .sort(
      (a, b) => b.t.votes - a.t.votes || a.t.createdAt.localeCompare(b.t.createdAt) || a.i - b.i
    )
    .map((x) => x.t);
}

/** The open topics, in vote order. */
export const openTopics = (c: Pick<PracticeCommunity, "topics">): CommunityTopic[] =>
  orderedTopics(c).filter((t) => t.status === "open");

/** The community with a topic added, or why not (lib/community/topics' rule). */
export function withTopic(
  c: PracticeCommunity,
  input: TopicInput,
  id: string,
  now: string
): { community: PracticeCommunity; topic: CommunityTopic } | TopicRefusal | "blank" {
  const topic = newTopic(input, id, now);
  if (!topic.title) return "blank";
  const refused = topicRefusal(c, c, topic, now);
  if (refused) return refused;
  return { community: appendTopic(c, topic, now), topic };
}

/** One topic changed (votes, status, words); the others stay as they are. */
export function withTopicPatch(
  c: PracticeCommunity,
  topicId: string,
  patch: (t: CommunityTopic) => CommunityTopic,
  now: string
): PracticeCommunity {
  let changed = false;
  const topics = (c.topics ?? []).map((t) => {
    if (t.id !== topicId) return t;
    const next = patch(t);
    if (next !== t) changed = true;
    return next;
  });
  return changed ? { ...c, topics, updatedAt: now } : c;
}

/** Votes kept to 0–999 whole numbers. */
export const clampVotes = (n: number): number =>
  Number.isFinite(n) ? Math.min(999, Math.max(0, Math.round(n))) : 0;

/** A topic's status set; a reopened topic forgets the session it was done in. */
export function withTopicStatus(
  c: PracticeCommunity,
  topicId: string,
  status: CommunityTopicStatus,
  now: string
): PracticeCommunity {
  return withTopicPatch(
    c,
    topicId,
    (t) => {
      if (t.status === status) return t;
      if (status === "done") return { ...t, status };
      const { doneIn: _was, ...rest } = t;
      void _was;
      return { ...rest, status };
    },
    now
  );
}

/** Several topics' votes set at once, or the first id the community doesn't have. */
export function withVotes(
  c: PracticeCommunity,
  votes: readonly { topicId: string; votes: number }[],
  now: string
): { community: PracticeCommunity; updated: number } | { unknown: string } {
  const ids = new Set((c.topics ?? []).map((t) => t.id));
  const missing = votes.find((v) => !ids.has(v.topicId));
  if (missing) return { unknown: missing.topicId };
  const want = new Map(votes.map((v) => [v.topicId, clampVotes(v.votes)]));
  let updated = 0;
  const topics = (c.topics ?? []).map((t) => {
    const n = want.get(t.id);
    if (n === undefined || n === t.votes) return t;
    updated++;
    return { ...t, votes: n };
  });
  return { community: updated > 0 ? { ...c, topics, updatedAt: now } : c, updated };
}

/* ── Logging a session ───────────────────────────────────────────── */

export interface SessionDraft {
  date: string;
  title: string;
  format: string;
  host: string;
  topicIds: readonly string[];
  /** As typed: "" for none. */
  attendees: string;
  notes: string;
  /** One takeaway a line, as typed. */
  takeaways: readonly string[];
}

export interface SessionValues {
  date: string;
  title: string;
  format: CommunitySessionFormat;
  host: string;
  topicIds: string[];
  attendees: number | null;
  notes: string;
  takeaways: string[];
}

export type SessionErrors = Partial<Record<keyof SessionDraft, string>>;

/** The log form's check, given today (a session is logged on its day or after). */
export function validateSession(
  d: SessionDraft,
  today: string
): { ok: true; values: SessionValues } | { ok: false; errors: SessionErrors } {
  const errors: SessionErrors = {};
  if (!isDay(d.date)) errors.date = "Pick the day it met.";
  else if (today && d.date > today) errors.date = "A session is logged once it has met.";
  const title = oneLine(d.title);
  if (!title) errors.title = "Name the session.";
  else if (title.length > TOOL_TEXT_MAX.short) {
    errors.title = `Keep the title to ${TOOL_TEXT_MAX.short} characters.`;
  }
  if (!(COMMUNITY_SESSION_FORMATS as readonly string[]).includes(d.format)) {
    errors.format = "Pick how it ran.";
  }
  const topicIds = Array.from(new Set(d.topicIds));
  if (topicIds.length > TOOL_LIST_MAX.communitySessionTopics) {
    errors.topicIds = `Pick ${TOOL_LIST_MAX.communitySessionTopics} topics at most.`;
  }
  const typed = d.attendees.trim();
  let attendees: number | null = null;
  if (typed) {
    const n = Number(typed);
    if (!Number.isInteger(n) || n < 0 || n > 999)
      errors.attendees = "Use a whole number from 0 to 999.";
    else attendees = n;
  }
  const notes = d.notes.trim();
  if (notes.length > TOOL_TEXT_MAX.text) {
    errors.notes = `Keep the notes to ${TOOL_TEXT_MAX.text.toLocaleString("en-GB")} characters.`;
  }
  const takeaways = d.takeaways.map(oneLine).filter(Boolean);
  if (takeaways.length > TOOL_LIST_MAX.communitySessionTakeaways) {
    errors.takeaways = `Keep it to ${TOOL_LIST_MAX.communitySessionTakeaways} takeaways.`;
  } else if (takeaways.some((t) => t.length > TOOL_TEXT_MAX.capture)) {
    errors.takeaways = `Keep each takeaway to ${TOOL_TEXT_MAX.capture} characters.`;
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    values: {
      date: d.date,
      title,
      format: d.format as CommunitySessionFormat,
      host: cutText(oneLine(d.host), TOOL_TEXT_MAX.short).trimEnd(),
      topicIds,
      attendees,
      notes,
      takeaways,
    },
  };
}

/** A session from checked values. */
export function buildSession(
  v: SessionValues,
  communityId: string,
  id: string,
  now: string,
  makeId: () => string = newPartId
): CommunitySession {
  return {
    id,
    communityId,
    date: v.date,
    title: v.title,
    format: v.format,
    ...(v.host ? { host: v.host } : {}),
    ...(v.topicIds.length > 0 ? { topicIds: v.topicIds } : {}),
    ...(v.attendees !== null ? { attendees: v.attendees } : {}),
    ...(v.notes ? { notes: v.notes } : {}),
    ...(v.takeaways.length > 0
      ? { takeaways: v.takeaways.map((t) => ({ id: makeId(), text: t })) }
      : {}),
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * The community once `session` is logged: each open topic it covered is done
 * in it (`doneIn`). Topics already done or dropped stay as they are.
 */
export function withSessionLogged(
  c: PracticeCommunity,
  session: Pick<CommunitySession, "id" | "topicIds">,
  now: string
): { community: PracticeCommunity; done: number } {
  const covered = new Set(session.topicIds ?? []);
  let done = 0;
  const topics = (c.topics ?? []).map((t) => {
    if (!covered.has(t.id) || t.status !== "open") return t;
    done++;
    return { ...t, status: "done" as const, doneIn: session.id };
  });
  return { community: done > 0 ? { ...c, topics, updatedAt: now } : c, done };
}

/** The community once a session is taken away: the topics done in it are open again. */
export function withSessionRemoved(
  c: PracticeCommunity,
  sessionId: string,
  now: string
): { community: PracticeCommunity; reopened: number } {
  let reopened = 0;
  const topics = (c.topics ?? []).map((t) => {
    if (t.doneIn !== sessionId) return t;
    reopened++;
    const { doneIn: _was, ...rest } = t;
    void _was;
    return { ...rest, status: "open" as const };
  });
  return { community: reopened > 0 ? { ...c, topics, updatedAt: now } : c, reopened };
}

/** Why a takeaway can't be sent anywhere, or null. */
export function takeawaySendProblem(communityId: string, sessionId: string): string | null {
  return isExampleId(communityId) || isExampleId(sessionId)
    ? "Example takeaways aren't sent anywhere."
    : null;
}
