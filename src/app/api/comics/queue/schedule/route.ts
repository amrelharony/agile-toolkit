/**
 * POST /api/comics/queue/schedule: { items: [{ ep, releaseAt }], allowUnreviewed? },
 * the dates the portal previewed. All or nothing up front: every story must be a
 * weekly one that has never been out and is fit to publish before any date is
 * written. Panels still marked for review also stop it, unless the owner has said
 * yes to that with `allowUnreviewed: true`. A weekly story that already has
 * exactly the date asked for counts as saved, checked and written no further:
 * a save whose answer was lost may still have been writing when the portal
 * read the list back, so sending a date again must never refuse the rest.
 *
 * Answers { stories }, every story as the list's summaries.
 *
 * Errors: 400 invalid_items, 409 not_in_queue | incomplete_story | needs_review
 * (with `ep`), 401/403 not the owner, 503 (with `saved`, how many dates were
 * written).
 */

import { MAX_SCHEDULE_ITEMS } from "@/lib/comics/queue";
import { revalidateComics } from "@/lib/comics/revalidate";
import {
  everReleased,
  parseReleaseAt,
  publishProblems,
  unreviewedPanels,
} from "@/lib/comics/story-input";
import { answer, loadStoriesByEp, loadSummaries, ownerRoute, readJson, refuse } from "../../_owner";

/** One chunk of a schedule: the portal sends a longer one in several. */
const MAX_ITEMS = MAX_SCHEDULE_ITEMS;
/** A hundred one-row writes in a row would use up a serverless function's time. */
const WRITES_AT_ONCE = 10;

export const POST = ownerRoute(async ({ req, admin }) => {
  const read = await readJson(req);
  if (read instanceof Response) return read;

  const body = read.body as { items?: unknown; allowUnreviewed?: unknown } | null;
  const raw = body?.items;
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_ITEMS) {
    return refuse(400, "invalid_items");
  }
  const items: { ep: number; releaseAt: string }[] = [];
  for (const item of raw as { ep?: unknown; releaseAt?: unknown }[]) {
    const releaseAt = parseReleaseAt(item?.releaseAt);
    if (!Number.isInteger(item?.ep) || !releaseAt) return refuse(400, "invalid_items");
    items.push({ ep: item.ep as number, releaseAt });
  }
  if (new Set(items.map((i) => i.ep)).size !== items.length) return refuse(400, "invalid_items");

  // Only the stories being dated: the rest of the list doesn't come into it.
  const stories = await loadStoriesByEp(
    admin,
    items.map((item) => item.ep)
  );
  if (!stories) return refuse(503, "service_unavailable");
  const byEp = new Map(stories.map((s) => [s.ep, s]));
  const now = Date.now();
  const alreadyIn = new Set(
    items
      .filter(({ ep, releaseAt }) => {
        const story = byEp.get(ep);
        return (
          story?.collection === "weekly" &&
          Date.parse(story.releaseAt ?? "") === Date.parse(releaseAt)
        );
      })
      .map(({ ep }) => ep)
  );
  const toWrite = items.filter(({ ep }) => !alreadyIn.has(ep));
  for (const { ep } of toWrite) {
    const story = byEp.get(ep);
    if (!story || story.collection !== "weekly" || everReleased(story, now)) {
      return refuse(409, "not_in_queue", { ep });
    }
    if (publishProblems(story).length > 0) return refuse(409, "incomplete_story", { ep });
    // A story already dated was let through when it got that date: moving it
    // keeps it in order with the rest rather than holding it to its old Sunday.
    if (body?.allowUnreviewed !== true && !story.releaseAt && unreviewedPanels(story) > 0) {
      return refuse(409, "needs_review", { ep });
    }
  }

  let saved = alreadyIn.size;
  const updatedAt = new Date().toISOString();
  for (let i = 0; i < toWrite.length; i += WRITES_AT_ONCE) {
    const results = await Promise.all(
      toWrite
        .slice(i, i + WRITES_AT_ONCE)
        .map(({ ep, releaseAt }) =>
          admin
            .from("comic_stories")
            .update({ release_at: releaseAt, updated_at: updatedAt })
            .eq("ep", ep)
        )
    );
    saved += results.filter((r) => !r.error).length;
    if (results.some((r) => r.error)) {
      revalidateComics(items.map((item) => item.ep));
      return refuse(503, "service_unavailable", { saved });
    }
  }

  revalidateComics(items.map((item) => item.ep));
  const fresh = await loadSummaries(admin);
  if (!fresh) return refuse(503, "service_unavailable", { saved });
  return answer({ stories: fresh });
});
