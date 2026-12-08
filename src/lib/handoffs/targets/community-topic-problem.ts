/**
 * The community-topic route's whole check, with no store: which community a
 * send goes to, and why it can't go (lib/handoffs/targets/community-topic
 * re-exports all of it and adds the browser's store).
 *
 * Communities are chosen, matched and found as the kit reads them
 * (lib/community/read), so a row the kit doesn't show is never counted or
 * sent to, and example rows never are. Then the kit's one topic rule
 * (lib/community/topics): a topic the community already has (case and
 * spacing don't count) isn't sent again, a full topic list takes no more, and
 * neither does a community whose one row can't hold another topic
 * (ENTITY_ROW_MAX_BYTES, as the CRUD's fitsRow).
 *
 * Pure, and it reaches no store: Amr's verbs run it over the server's rows,
 * and Training Planner's next step over the workspace it is given, so each
 * refuses what the route would.
 */

import {
  TOOL_TEXT_MAX,
  type CommunityTopic,
  type PracticeCommunity,
} from "@/lib/stores/workspace-types";
import { readCommunities, realCommunities } from "@/lib/community/read";
import { storedTopicTitle, topicRefusal, type TopicRefusal } from "@/lib/community/topics";
import { cutText } from "@/lib/utils/cut-text";
import type { HandoffSource } from "../types";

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

/** The route's sentence for each refusal of the kit's topic rule. */
const REFUSAL_TEXT: Record<TopicRefusal, string> = {
  full: COMMUNITY_TOPIC_FULL,
  duplicate: COMMUNITY_TOPIC_THERE,
  too_big: COMMUNITY_TOPIC_TOO_BIG,
};

/** A stand-in id as long as the one a send mints (crypto.randomUUID), so the probe measures true. */
const PROBE_ID = "00000000-0000-4000-8000-000000000000";

/** A community as the kit reads it, beside its row as stored. */
export interface HeldCommunity {
  /** The row as stored: a write keeps every field and entry it doesn't change. */
  row: PracticeCommunity;
  /** The row as lib/community/read reads it: what is chosen, matched and found. */
  read: PracticeCommunity;
}

/**
 * The communities the kit shows among `rows`, in order: read through
 * `readCommunities` (a row with no id or no name is dropped) and
 * `realCommunities` (never an example row).
 */
export function heldCommunities(rows: readonly unknown[]): HeldCommunity[] {
  const held: HeldCommunity[] = [];
  for (const row of rows) {
    const [read] = realCommunities(readCommunities([row]));
    if (read) held.push({ row: row as PracticeCommunity, read });
  }
  return held;
}

/** The community a send goes to: the one it names, or the only one there is; else why not. */
export function communityFor(
  src: HandoffSource,
  all: readonly HeldCommunity[]
): HeldCommunity | string {
  if (all.length === 0) return COMMUNITY_TOPIC_NO_COMMUNITY;
  if (src.community !== undefined) {
    return all.find((c) => c.read.id === src.community) ?? COMMUNITY_TOPIC_GONE;
  }
  return all.length === 1 ? all[0] : COMMUNITY_TOPIC_PICK;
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
    title: storedTopicTitle(src.title),
    ...(detail ? { detail } : {}),
    ...(proposedBy ? { proposedBy } : {}),
    votes: 0,
    status: "open",
    createdAt: now,
    sourceRef: src.sourceRef,
  };
}

/**
 * Why `src` can't go to a community among `rows` (this browser's store, or
 * the user's rows on the server), or null: the route's whole check, so Amr's
 * verbs refuse what the route would. The community is chosen through
 * `readCommunities` and `realCommunities`; then the kit's topic rule
 * (lib/community/topics): the stored list's cap, the cut title's key and the
 * row's size.
 */
export function communityTopicProblemIn(
  rows: readonly unknown[],
  src: HandoffSource,
  now: string = new Date().toISOString()
): string | null {
  const community = communityFor(src, heldCommunities(rows));
  if (typeof community === "string") return community;
  // The whole community is one synced row: a send it can't hold makes nothing.
  const probe = buildCommunityTopic(src, PROBE_ID, now);
  const refused = topicRefusal(community.row, community.read, probe, now);
  return refused ? REFUSAL_TEXT[refused] : null;
}
