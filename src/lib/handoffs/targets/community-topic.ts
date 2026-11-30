/**
 * Hand-off target: a topic on a community of practice's backlog (the
 * Community of Practice Kit).
 *
 * A send appends an open topic with no votes to the community the source
 * names (`HandoffSource.community`), or to the only one there is, keeping
 * where it came from (`sourceRef`: a training plan's open question), and
 * stamps the community's `updatedAt`. Communities and their topics are
 * chosen, matched and found as the kit reads them (lib/community/read), so a
 * row the kit doesn't show is never counted or sent to, and example rows
 * never are; a write keeps the stored row's other fields and entries as they
 * are. A topic the community already has (case and spacing don't count)
 * isn't sent again, a full topic list takes no more, and neither does a
 * community whose one row can't hold another topic (ENTITY_ROW_MAX_BYTES,
 * as the CRUD's fitsRow). It is done once the
 * community marks the topic done. The Community of Practice Kit's chain
 * refines this file after the base, keeping its exports.
 */

import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  ENTITY_ROW_MAX_BYTES,
  TOOL_LIST_MAX,
  TOOL_TEXT_MAX,
  type CommunityTopic,
  type PracticeCommunity,
} from "@/lib/stores/workspace-types";
import { findTopic, readCommunities, realCommunities } from "@/lib/community/read";
import { cutText } from "@/lib/utils/cut-text";
import { jsonBytes } from "@/lib/utils/json-bytes";
import type { HandoffRoute, HandoffSource } from "../types";

/** Why a send can't go: there is no community yet. */
export const COMMUNITY_TOPIC_NO_COMMUNITY =
  "Start a community in the Community of Practice Kit first.";
/** Why a send can't go: the community it names was removed. */
export const COMMUNITY_TOPIC_GONE = "That community isn't there any more. Pick another.";
/** Why a send can't go: there are several communities and it names none. */
export const COMMUNITY_TOPIC_PICK = "Pick which community this is for.";
/** Why a send can't go: the community's topic list is at its cap. */
export const COMMUNITY_TOPIC_FULL = "That community's topic list is full.";
/** Why a send can't go: the community already has this topic. */
export const COMMUNITY_TOPIC_THERE = "That community already has this topic.";
/** Why a send can't go: the community's one row can't hold another topic (ENTITY_ROW_MAX_BYTES). */
export const COMMUNITY_TOPIC_TOO_BIG =
  "That community is too big to save another topic. Shorten or remove some of its lines.";

/** Where "Open" goes for a topic: the Community of Practice Kit, with that topic open. */
export function communityTopicHref(id: string): string {
  return `/community-of-practice?topic=${encodeURIComponent(id)}`;
}

/** A topic's title as a key: case and spacing don't count (lib/sectioned's lineKey, copied). */
const topicKey = (text: string) => text.replace(/\s+/g, " ").trim().toLowerCase();

/**
 * The title a send stores: spacing collapsed, cut to the topic's cap without
 * splitting a character (cutText). The duplicate check keys this cut title,
 * as stored, so a long question sent twice is still caught.
 */
const topicTitle = (title: string) =>
  cutText(title.replace(/\s+/g, " ").trim(), TOOL_TEXT_MAX.short).trimEnd();

/** A stored community's topic list as it is (a write keeps every entry it doesn't change). */
const storedTopics = (c: PracticeCommunity): CommunityTopic[] =>
  Array.isArray(c.topics) ? c.topics : [];

/** What a send writes: the stored row with `topic` appended and `updatedAt` stamped. */
const withTopic = (
  row: PracticeCommunity,
  topic: CommunityTopic,
  now: string
): PracticeCommunity => ({ ...row, topics: [...storedTopics(row), topic], updatedAt: now });

/** A stand-in id as long as the one a send mints (crypto.randomUUID), so the probe measures true. */
const PROBE_ID = "00000000-0000-4000-8000-000000000000";

/** A community as the kit reads it, beside its row as stored. */
interface Held {
  /** The row as stored: a write keeps every field and entry it doesn't change. */
  row: PracticeCommunity;
  /** The row as lib/community/read reads it: what is chosen, matched and found. */
  read: PracticeCommunity;
}

/**
 * The communities the kit shows, in order: read through `readCommunities`
 * (a row with no id or no name is dropped) and `realCommunities` (never an
 * example row).
 */
function communities(): Held[] {
  const held: Held[] = [];
  for (const row of useWorkspaceStore.getState().practiceCommunities ?? []) {
    const [read] = realCommunities(readCommunities([row]));
    if (read) held.push({ row, read });
  }
  return held;
}

/** The community a send goes to: the one it names, or the only one there is. */
function communityFor(src: HandoffSource, all: readonly Held[]): Held | string {
  if (all.length === 0) return COMMUNITY_TOPIC_NO_COMMUNITY;
  if (src.community !== undefined) {
    return all.find((c) => c.read.id === src.community) ?? COMMUNITY_TOPIC_GONE;
  }
  return all.length === 1 ? all[0] : COMMUNITY_TOPIC_PICK;
}

/** The stored community holding topic `id`, and the topic as the kit reads it. */
function find(id: string): { community: PracticeCommunity; topic: CommunityTopic } | undefined {
  const all = communities();
  const found = findTopic(
    all.map((c) => c.read),
    id
  );
  const held = found && all.find((c) => c.read === found.community);
  return found && held ? { community: held.row, topic: found.topic } : undefined;
}

/** Why `src` can't go to a community now, or null. */
function problem(src: HandoffSource): string | null {
  const community = communityFor(src, communities());
  if (typeof community === "string") return community;
  // The send appends to the stored list, which the community's CRUD caps.
  if (storedTopics(community.row).length >= TOOL_LIST_MAX.communityTopics) {
    return COMMUNITY_TOPIC_FULL;
  }
  const key = topicKey(topicTitle(src.title));
  if ((community.read.topics ?? []).some((t) => topicKey(t.title) === key)) {
    return COMMUNITY_TOPIC_THERE;
  }
  // The whole community is one synced row: a send it can't hold makes nothing.
  const now = new Date().toISOString();
  const probe = buildCommunityTopic(src, PROBE_ID, now);
  return jsonBytes(withTopic(community.row, probe, now)) > ENTITY_ROW_MAX_BYTES
    ? COMMUNITY_TOPIC_TOO_BIG
    : null;
}

/** The topic a send adds: open, with no votes yet. */
export function buildCommunityTopic(
  src: HandoffSource,
  id: string = crypto.randomUUID(),
  now: string = new Date().toISOString()
): CommunityTopic {
  const detail = cutText((src.description ?? "").trim(), TOOL_TEXT_MAX.capture).trimEnd();
  const proposedBy = cutText((src.raisedBy ?? "").trim(), TOOL_TEXT_MAX.short).trimEnd();
  return {
    id,
    title: topicTitle(src.title),
    ...(detail ? { detail } : {}),
    ...(proposedBy ? { proposedBy } : {}),
    votes: 0,
    status: "open",
    createdAt: now,
    sourceRef: src.sourceRef,
  };
}

export const communityTopicRoute: HandoffRoute = {
  id: "community-topic",
  label: "Community topic",
  doneLabel: "Added to the community's topics",
  targetToolId: "community-of-practice",
  targetHref: communityTopicHref,
  problem,
  send: (src) => {
    const why = problem(src);
    if (why) throw new Error(why);
    const { row } = communityFor(src, communities()) as Held;
    const now = new Date().toISOString();
    const topic = buildCommunityTopic(src, crypto.randomUUID(), now);
    useWorkspaceStore.getState().upsertPracticeCommunity(withTopic(row, topic, now));
    return topic.id;
  },
  remove: (id) => {
    // The community as stored, less that topic: Undo leaves everything else as it was.
    const found = find(id);
    if (!found) return;
    useWorkspaceStore.getState().upsertPracticeCommunity({
      ...found.community,
      topics: storedTopics(found.community).filter((t) => t?.id !== id),
    });
  },
  exists: (id) => Boolean(find(id)),
  isDone: (id) => find(id)?.topic.status === "done",
};
