/**
 * "Ask Amr to group" on a future look-back reuses the Audience Wall's
 * `audience-wall.cluster` task as it is (its lite ref, its fallback
 * `fallbackThemes`). Its input takes posts with ids of at most 12
 * characters, so the answers go as p1…pN, and only those no theme holds
 * yet; `aiPosts` keeps the most upvoted within the task's byte budget
 * (AW_TEXT_BUDGET). The input holds the question and the answers' text,
 * never who wrote them (LOOK_BACK_AI_SENDS says so).
 */

import { aiPosts, type ClusterInput } from "@/lib/ai/tasks/audience-wall.lite";
import { clusterPostIds, unthemed } from "@/lib/buy-a-feature/product-games";
import type { ProductGame } from "@/lib/stores/workspace-types";

/** The grouping's input, the short ids back to the answers, and how many answers didn't fit. */
export function lookBackClusterInput(game: ProductGame): {
  input: ClusterInput;
  ids: Map<string, string>;
  left: number;
} {
  const free = unthemed(game);
  const ids = clusterPostIds(free);
  const posts = free.map((a, i) => ({ id: `p${i + 1}`, text: a.text, votes: a.votes ?? 0 }));
  const fit = aiPosts(posts);
  return {
    input: {
      prompt: (game.question ?? "").trim(),
      posts: fit.posts.map((p) => ({ id: p.id, text: p.text })),
    },
    ids,
    left: fit.left,
  };
}
