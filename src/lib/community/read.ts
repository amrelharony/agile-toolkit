/**
 * Communities of practice as other code reads them: the Training Planner
 * (the community a plan is for, a topic to plan from), the next steps, the
 * community-topic route and the Community of Practice Kit itself.
 *
 * `readCommunities` drops a row with no id or no name, checks every enum
 * (an unknown kind, status or role reads as the first one), applies the caps,
 * and keeps a topic, a member or a pulse only when it reads: a pulse needs
 * exactly five whole counts from 0 to 999 for each of its questions. The
 * charter's sections are read by shape (items with an id and a text, cut to
 * COMMUNITY_ITEM_MAX); the kit reads them against its charter format.
 *
 * A contract module of the tools plan's phase 3 base: pure, server-safe,
 * no zod, and frozen. Its exports and their shapes never change.
 */

import {
  COMMUNITY_BRIEF_MAX,
  COMMUNITY_CADENCES,
  COMMUNITY_ITEM_MAX,
  COMMUNITY_KINDS,
  COMMUNITY_MEMBER_ROLES,
  COMMUNITY_PULSE_QUESTION_IDS,
  COMMUNITY_STATUSES,
  COMMUNITY_TOPIC_STATUSES,
  HANDOFF_ROUTE_IDS,
  TOOL_LIST_MAX,
  TOOL_TEXT_MAX,
  type CommunityMember,
  type CommunityPulse,
  type CommunityPulseQuestionId,
  type CommunityTopic,
  type HandoffLink,
  type HandoffRef,
  type HandoffRouteId,
  type PracticeCommunity,
  type SectionItem,
} from "@/lib/stores/workspace-types";
import { cutText } from "@/lib/utils/cut-text";
import { isExampleId } from "@/lib/utils/example-id";

type Row = Record<string, unknown>;

const isRow = (v: unknown): v is Row => typeof v === "object" && v !== null && !Array.isArray(v);

const oneOf = <T extends string>(list: readonly T[], v: unknown): v is T =>
  typeof v === "string" && (list as readonly string[]).includes(v);

/** A string cut to `max`, or undefined when it isn't a non-empty one. */
const text = (v: unknown, max: number): string | undefined =>
  typeof v === "string" && v !== "" ? cutText(v, max) : undefined;

const isId = (v: unknown): v is string => typeof v === "string" && v !== "" && v.length <= 64;

const isDay = (v: unknown): v is string => {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const t = Date.parse(`${v}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === v;
};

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

function ref(raw: unknown): HandoffRef | undefined {
  if (!isRow(raw) || typeof raw.tool !== "string" || typeof raw.id !== "string") return undefined;
  if (!raw.tool || !raw.id) return undefined;
  return {
    tool: raw.tool,
    id: raw.id,
    ...(typeof raw.doc === "string" && raw.doc ? { doc: raw.doc } : {}),
  };
}

const SECTION_KEY = /^[a-z][a-z0-9-]{0,31}$/;

/** The charter by shape: lists of items with an id and a text, cut to COMMUNITY_ITEM_MAX. */
function charter(raw: unknown): Record<string, SectionItem[]> {
  const out: Record<string, SectionItem[]> = {};
  if (!isRow(raw)) return out;
  for (const [key, value] of Object.entries(raw)) {
    if (Object.keys(out).length >= TOOL_LIST_MAX.sections) break;
    if (!SECTION_KEY.test(key) || !Array.isArray(value)) continue;
    out[key] = value
      .filter((i): i is Row => isRow(i) && isId(i.id) && typeof i.text === "string")
      .slice(0, TOOL_LIST_MAX.sectionItems)
      .map((i) => {
        const owner = text(i.owner, TOOL_TEXT_MAX.short);
        const sentTo = links(i.sentTo);
        return {
          id: i.id as string,
          text: cutText(i.text as string, COMMUNITY_ITEM_MAX),
          ...(owner ? { owner } : {}),
          ...(sentTo ? { sentTo } : {}),
        };
      });
  }
  return out;
}

function readMember(raw: unknown): CommunityMember | null {
  if (!isRow(raw) || !isId(raw.id)) return null;
  const name = text(raw.name, TOOL_TEXT_MAX.short);
  if (!name) return null;
  const team = text(raw.team, TOOL_TEXT_MAX.short);
  return {
    id: raw.id,
    name,
    ...(team ? { team } : {}),
    role: oneOf(COMMUNITY_MEMBER_ROLES, raw.role) ? raw.role : COMMUNITY_MEMBER_ROLES[0],
    ...(isDay(raw.joinedAt) ? { joinedAt: raw.joinedAt } : {}),
  };
}

function readTopic(raw: unknown): CommunityTopic | null {
  if (!isRow(raw) || !isId(raw.id)) return null;
  const title = text(raw.title, TOOL_TEXT_MAX.short);
  if (!title) return null;
  const detail = text(raw.detail, TOOL_TEXT_MAX.capture);
  const proposedBy = text(raw.proposedBy, TOOL_TEXT_MAX.short);
  const sourceRef = ref(raw.sourceRef);
  return {
    id: raw.id,
    title,
    ...(detail ? { detail } : {}),
    ...(proposedBy ? { proposedBy } : {}),
    votes: whole(raw.votes, 0, 999) ? raw.votes : 0,
    status: oneOf(COMMUNITY_TOPIC_STATUSES, raw.status) ? raw.status : COMMUNITY_TOPIC_STATUSES[0],
    createdAt: typeof raw.createdAt === "string" ? raw.createdAt : "",
    ...(isId(raw.doneIn) ? { doneIn: raw.doneIn } : {}),
    ...(sourceRef ? { sourceRef } : {}),
  };
}

function readPulse(raw: unknown): CommunityPulse | null {
  if (!isRow(raw) || !isId(raw.id) || !isDay(raw.at)) return null;
  if ((raw.source !== "room" && raw.source !== "count") || !whole(raw.responses, 0, 999)) {
    return null;
  }
  if (!isRow(raw.counts)) return null;
  const counts = {} as Record<CommunityPulseQuestionId, number[]>;
  for (const q of COMMUNITY_PULSE_QUESTION_IDS) {
    const c = raw.counts[q];
    if (!Array.isArray(c) || c.length !== 5 || !c.every((n) => whole(n, 0, 999))) return null;
    counts[q] = [...(c as number[])];
  }
  return { id: raw.id, at: raw.at, source: raw.source, responses: raw.responses, counts };
}

function readCadence(raw: unknown): PracticeCommunity["cadence"] {
  if (!isRow(raw) || !oneOf(COMMUNITY_CADENCES, raw.every) || !isDay(raw.from)) return undefined;
  return {
    every: raw.every,
    from: raw.from,
    ...(typeof raw.time === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(raw.time)
      ? { time: raw.time }
      : {}),
    ...(whole(raw.minutes, 15, 480) ? { minutes: raw.minutes } : {}),
  };
}

const list = <T>(raw: unknown, read: (row: unknown) => T | null, max: number): T[] =>
  (Array.isArray(raw) ? raw : [])
    .map(read)
    .filter((x): x is T => x !== null)
    .slice(0, max);

function readCommunity(raw: unknown): PracticeCommunity | null {
  if (!isRow(raw) || !isId(raw.id)) return null;
  const name = text(raw.name, TOOL_TEXT_MAX.short);
  if (!name) return null;
  const brief = text(raw.brief, COMMUNITY_BRIEF_MAX);
  const coordinators = Array.isArray(raw.coordinators)
    ? raw.coordinators
        .filter((c): c is string => typeof c === "string" && c.trim() !== "")
        .map((c) => cutText(c, TOOL_TEXT_MAX.short))
        .slice(0, TOOL_LIST_MAX.communityCoordinators)
    : undefined;
  const cadence = readCadence(raw.cadence);
  return {
    id: raw.id,
    name,
    kind: oneOf(COMMUNITY_KINDS, raw.kind) ? raw.kind : COMMUNITY_KINDS[0],
    status: oneOf(COMMUNITY_STATUSES, raw.status) ? raw.status : COMMUNITY_STATUSES[0],
    ...(brief ? { brief } : {}),
    sections: charter(raw.sections),
    ...(coordinators ? { coordinators } : {}),
    ...(Array.isArray(raw.members)
      ? { members: list(raw.members, readMember, TOOL_LIST_MAX.communityMembers) }
      : {}),
    ...(cadence ? { cadence } : {}),
    ...(Array.isArray(raw.topics)
      ? { topics: list(raw.topics, readTopic, TOOL_LIST_MAX.communityTopics) }
      : {}),
    ...(Array.isArray(raw.pulses)
      ? { pulses: list(raw.pulses, readPulse, TOOL_LIST_MAX.communityPulses) }
      : {}),
    createdAt: typeof raw.createdAt === "string" ? raw.createdAt : "",
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : "",
  };
}

/** The communities that read, in order: a row with no id or no name is dropped. */
export function readCommunities(raw: unknown): PracticeCommunity[] {
  return Array.isArray(raw)
    ? raw.map(readCommunity).filter((c): c is PracticeCommunity => c !== null)
    : [];
}

/** The communities that aren't example data (examples are never counted, sent or offered). */
export function realCommunities(communities: readonly PracticeCommunity[]): PracticeCommunity[] {
  return communities.filter((c) => !isExampleId(c.id));
}

/** The community that holds a topic, with the topic; null when no community has it. */
export function findTopic(
  communities: readonly PracticeCommunity[],
  topicId: string
): { community: PracticeCommunity; topic: CommunityTopic } | null {
  if (!topicId) return null;
  for (const community of communities) {
    const topic = community.topics?.find((t) => t.id === topicId);
    if (topic) return { community, topic };
  }
  return null;
}
