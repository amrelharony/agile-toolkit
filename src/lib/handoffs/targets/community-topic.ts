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
 * as the CRUD's fitsRow). It is done once the community marks the topic
 * done.
 *
 * Those last three rules are the kit's one topic rule (lib/community/topics),
 * which the kit's own form and Amr's `add_topic` verb apply too; the route's
 * whole check runs over any list of stored rows (`communityTopicProblemIn`,
 * in ./community-topic-problem with no store and re-exported here), so a verb
 * on the server's rows, and Training Planner's next step, refuse what the
 * route would.
 */

import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { CommunityTopic, PracticeCommunity } from "@/lib/stores/workspace-types";
import { findTopic } from "@/lib/community/read";
import { appendTopic, storedTopics } from "@/lib/community/topics";
import type { HandoffRoute, HandoffSource } from "../types";
import {
  buildCommunityTopic,
  communityFor,
  communityTopicProblemIn,
  heldCommunities,
  type HeldCommunity,
} from "./community-topic-problem";

export {
  COMMUNITY_TOPIC_FULL,
  COMMUNITY_TOPIC_GONE,
  COMMUNITY_TOPIC_NO_COMMUNITY,
  COMMUNITY_TOPIC_PICK,
  COMMUNITY_TOPIC_THERE,
  COMMUNITY_TOPIC_TOO_BIG,
  buildCommunityTopic,
  communityTopicProblemIn,
} from "./community-topic-problem";

/** Where "Open" goes for a topic: the Community of Practice Kit, with that topic open. */
export function communityTopicHref(id: string): string {
  return `/community-of-practice?topic=${encodeURIComponent(id)}`;
}

/** The communities the kit shows in this browser's store. */
const communities = (): HeldCommunity[] =>
  heldCommunities(useWorkspaceStore.getState().practiceCommunities ?? []);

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
const problem = (src: HandoffSource): string | null =>
  communityTopicProblemIn(useWorkspaceStore.getState().practiceCommunities ?? [], src);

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
    const { row } = communityFor(src, communities()) as HeldCommunity;
    const now = new Date().toISOString();
    const topic = buildCommunityTopic(src, crypto.randomUUID(), now);
    useWorkspaceStore.getState().upsertPracticeCommunity(appendTopic(row, topic, now));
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
  snapshot: (id) => find(id)?.topic,
  exists: (id) => Boolean(find(id)),
  isDone: (id) => find(id)?.topic.status === "done",
};
