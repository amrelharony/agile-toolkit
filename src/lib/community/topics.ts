/**
 * Adding a topic to a community's backlog: the one rule the page's form,
 * Amr's `add_topic` verb (in the tab and over MCP) and the community-topic
 * hand-off route all apply, so none of them takes a topic another would
 * refuse.
 *
 * - The title is stored with its spacing collapsed, cut to the topic's cap
 *   (TOOL_TEXT_MAX.short) without splitting a character; the detail and the
 *   proposer are cut the same way.
 * - The topic list, as stored, holds TOOL_LIST_MAX.communityTopics at most.
 * - A title the community already has (case and spacing don't count, and
 *   the stored, cut title is what's compared) isn't added again.
 * - The community is one synced row: a topic it can't hold under
 *   ENTITY_ROW_MAX_BYTES (the CRUD's fitsRow) is refused before anything
 *   is made.
 *
 * Pure and server-safe: no store, no React.
 */

import {
  ENTITY_ROW_MAX_BYTES,
  TOOL_LIST_MAX,
  TOOL_TEXT_MAX,
  type CommunityTopic,
  type HandoffRef,
  type PracticeCommunity,
} from "@/lib/stores/workspace-types";
import { cutText } from "@/lib/utils/cut-text";
import { jsonBytes } from "@/lib/utils/json-bytes";

/** Why a topic can't be added: the list is full, the title is there, or the row would be too big. */
export type TopicRefusal = "full" | "duplicate" | "too_big";

/** A topic's title as a key: case and spacing don't count (lib/sectioned's lineKey, copied). */
export const topicKey = (text: string): string => text.replace(/\s+/g, " ").trim().toLowerCase();

/** The title as a topic stores it: spacing collapsed, cut to its cap, trailing space dropped. */
export const storedTopicTitle = (title: string): string =>
  cutText(title.replace(/\s+/g, " ").trim(), TOOL_TEXT_MAX.short).trimEnd();

/** What a new topic holds, before it is made. */
export interface TopicInput {
  title: string;
  detail?: string;
  proposedBy?: string;
  sourceRef?: HandoffRef;
}

/** A new open topic with no votes, its words cut to their caps. */
export function newTopic(input: TopicInput, id: string, now: string): CommunityTopic {
  const detail = cutText((input.detail ?? "").trim(), TOOL_TEXT_MAX.capture).trimEnd();
  const proposedBy = cutText((input.proposedBy ?? "").trim(), TOOL_TEXT_MAX.short).trimEnd();
  return {
    id,
    title: storedTopicTitle(input.title),
    ...(detail ? { detail } : {}),
    ...(proposedBy ? { proposedBy } : {}),
    votes: 0,
    status: "open",
    createdAt: now,
    ...(input.sourceRef ? { sourceRef: input.sourceRef } : {}),
  };
}

/** A community's topic list as stored (a write keeps every entry it doesn't change). */
export const storedTopics = (c: Pick<PracticeCommunity, "topics">): CommunityTopic[] =>
  Array.isArray(c.topics) ? c.topics : [];

/** The stored community with `topic` appended and `updatedAt` stamped. */
export function appendTopic(
  stored: PracticeCommunity,
  topic: CommunityTopic,
  now: string
): PracticeCommunity {
  return { ...stored, topics: [...storedTopics(stored), topic], updatedAt: now };
}

/**
 * Why `topic` can't join the community, or null. `stored` is the row as it
 * is kept (its list is what's capped and written), `read` the same row as
 * lib/community/read reads it (its titles are what's matched).
 */
export function topicRefusal(
  stored: PracticeCommunity,
  read: Pick<PracticeCommunity, "topics">,
  topic: CommunityTopic,
  now: string
): TopicRefusal | null {
  if (storedTopics(stored).length >= TOOL_LIST_MAX.communityTopics) return "full";
  const key = topicKey(topic.title);
  if ((read.topics ?? []).some((t) => topicKey(t.title) === key)) return "duplicate";
  return jsonBytes(appendTopic(stored, topic, now)) > ENTITY_ROW_MAX_BYTES ? "too_big" : null;
}
