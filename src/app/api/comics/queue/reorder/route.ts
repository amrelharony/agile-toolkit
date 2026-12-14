/**
 * POST /api/comics/queue/reorder: { order: [ep, ep, ...] }, a new order for the
 * unreleased weekly stories it names, up to MAX_QUEUE_STORIES. The numbers are
 * the slots: each keeps its date and takes the next story in the order, so the
 * portal's arrows send just the pair they swap, [later, earlier]. A story that
 * has ever been out can't be one of them.
 *
 * The swap itself is one transaction in comic_reorder_queue (migration 0038),
 * which repeats the released check under a row lock and moves the whole story:
 * all its content, and its guess and "Seen this at work?" taps.
 *
 * Answers { stories }, every story as the list's summaries.
 *
 * Errors: 400 invalid_order, 409 not_in_queue | incomplete_story | needs_review
 * (with `ep`), 401/403 not the owner, 503.
 */

import { MAX_QUEUE_STORIES, checkReorder } from "@/lib/comics/queue";
import { revalidateComics } from "@/lib/comics/revalidate";
import { answer, loadStoriesByEp, loadSummaries, ownerRoute, readJson, refuse } from "../../_owner";

/** The numbers worth reading for: checkReorder refuses anything else as it is. */
function namedEps(order: unknown): number[] {
  if (!Array.isArray(order) || order.length > MAX_QUEUE_STORIES) return [];
  return order.every((ep) => Number.isInteger(ep)) ? (order as number[]) : [];
}

export const POST = ownerRoute(async ({ req, admin }) => {
  const read = await readJson(req);
  if (read instanceof Response) return read;

  const order = (read.body as { order?: unknown } | null)?.order;
  // Only the stories it names: a swap of two needn't read the whole list.
  const stories = await loadStoriesByEp(admin, namedEps(order));
  if (!stories) return refuse(503, "service_unavailable");

  const check = checkReorder(stories, order, Date.now());
  if (!check.ok) {
    const status = check.error === "invalid_order" ? 400 : 409;
    return refuse(status, check.error, check.ep === undefined ? undefined : { ep: check.ep });
  }

  const { error } = await admin.rpc("comic_reorder_queue", {
    p_slots: check.slots,
    p_stories: check.order,
  });
  if (error) return refuse(503, "service_unavailable");

  revalidateComics(check.slots);
  const fresh = await loadSummaries(admin);
  if (!fresh) return refuse(503, "service_unavailable");
  return answer({ stories: fresh });
});
