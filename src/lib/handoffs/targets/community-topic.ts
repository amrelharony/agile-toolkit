/**
 * Hand-off target: a topic on a community of practice's backlog (the
 * Community of Practice Kit).
 *
 * A send appends an open topic with no votes to the community the source
 * names (`HandoffSource.community`), or to the only one there is, keeping
 * where it came from (`sourceRef`: a training plan's open question), and
 * stamps the community's `updatedAt`. Only real communities count: example
 * rows are never sent to. A topic the community already has (case and
 * spacing don't count) isn't sent again, and a full topic list takes no
 * more. It is done once the community marks the topic done. The Community of
 * Practice Kit's chain refines this file after the base, keeping its exports.
 */

import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  TOOL_LIST_MAX,
  TOOL_TEXT_MAX,
  type CommunityTopic,
  type PracticeCommunity,
} from "@/lib/stores/workspace-types";
import { cutText } from "@/lib/utils/cut-text";
import { isExampleId } from "@/lib/utils/example-id";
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

/** A stored community's topics that have an id, whatever else the row holds. */
const topicsOf = (c: PracticeCommunity): CommunityTopic[] =>
  storedTopics(c).filter((t) => t && typeof t.id === "string");

/** The real communities (never an example row), as stored. */
const communities = (): PracticeCommunity[] =>
  (useWorkspaceStore.getState().practiceCommunities ?? []).filter(
    (c) => c && typeof c.id === "string" && !isExampleId(c.id)
  );

/** The community a send goes to: the one it names, or the only one there is. */
function communityFor(
  src: HandoffSource,
  all: readonly PracticeCommunity[]
): PracticeCommunity | string {
  if (all.length === 0) return COMMUNITY_TOPIC_NO_COMMUNITY;
  if (src.community !== undefined) {
    return all.find((c) => c.id === src.community) ?? COMMUNITY_TOPIC_GONE;
  }
  return all.length === 1 ? all[0] : COMMUNITY_TOPIC_PICK;
}

/** The community holding topic `id`, and the topic. */
function find(id: string): { community: PracticeCommunity; topic: CommunityTopic } | undefined {
  for (const community of communities()) {
    const topic = topicsOf(community).find((t) => t.id === id);
    if (topic) return { community, topic };
  }
  return undefined;
}

/** Why `src` can't go to a community now, or null. */
function problem(src: HandoffSource): string | null {
  const community = communityFor(src, communities());
  if (typeof community === "string") return community;
  const topics = topicsOf(community);
  if (topics.length >= TOOL_LIST_MAX.communityTopics) return COMMUNITY_TOPIC_FULL;
  const key = topicKey(topicTitle(src.title));
  return topics.some((t) => typeof t.title === "string" && topicKey(t.title) === key)
    ? COMMUNITY_TOPIC_THERE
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
    const community = communityFor(src, communities()) as PracticeCommunity;
    const now = new Date().toISOString();
    const topic = buildCommunityTopic(src, crypto.randomUUID(), now);
    useWorkspaceStore.getState().upsertPracticeCommunity({
      ...community,
      topics: [...storedTopics(community), topic],
      updatedAt: now,
    });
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
