/**
 * GET  /api/comics/stories: every story, drafts included, as the list's
 * summaries (OwnerStorySummary), lowest number first.
 * GET  /api/comics/stories?full=1&from=N&to=M: the stories numbered N to M
 * inclusive, whole (OwnerStory). The span is at most MAX_FULL_STORY_SPAN numbers.
 * POST /api/comics/stories: a new story, always a draft. Without a number it
 * takes the next weekly one.
 *
 * Errors: 400 invalid_input (with `field`) | invalid_range, 409 taken | art_missing
 * (with `paths`), 401/403 not the owner, 503.
 */

import { parseEp } from "@/lib/comics/entry";
import { revalidateComics } from "@/lib/comics/revalidate";
import {
  MAX_FULL_STORY_SPAN,
  OWNER_STORY_COLUMNS,
  collectionForEp,
  isValidStoryEp,
  nextWeeklyEp,
  parseStoryFields,
  storyFieldsToRow,
  toOwnerStory,
  type StoryRow,
} from "@/lib/comics/story-input";
import {
  answer,
  artPaths,
  loadEps,
  loadStoryRange,
  loadSummaries,
  missingArt,
  ownerRoute,
  readJson,
  refuse,
} from "../_owner";

export const dynamic = "force-dynamic";

const UNIQUE_VIOLATION = "23505";

export const GET = ownerRoute(async ({ req, admin }) => {
  const query = req.nextUrl.searchParams;
  if (query.get("full") === "1") {
    const from = parseEp(query.getAll("from"));
    const to = parseEp(query.getAll("to"));
    if (from === null || to === null || from > to || to - from >= MAX_FULL_STORY_SPAN) {
      return refuse(400, "invalid_range");
    }
    const stories = await loadStoryRange(admin, from, to);
    if (!stories) return refuse(503, "service_unavailable");
    return answer({ stories });
  }
  const stories = await loadSummaries(admin);
  if (!stories) return refuse(503, "service_unavailable");
  return answer({ stories });
});

export const POST = ownerRoute(async ({ req, admin }) => {
  const read = await readJson(req);
  if (read instanceof Response) return read;
  const parsed = parseStoryFields(read.body);
  if (!parsed.ok) return refuse(400, "invalid_input", { field: parsed.field });

  let ep = (read.body as { ep?: unknown }).ep;
  if (ep === undefined) {
    const eps = await loadEps(admin);
    if (!eps) return refuse(503, "service_unavailable");
    ep = nextWeeklyEp(eps);
  }
  if (!isValidStoryEp(ep)) return refuse(400, "invalid_input", { field: "ep" });
  const collection = collectionForEp(ep);

  const paths = artPaths({
    panels: parsed.fields.panels ?? [],
    sharePath: parsed.fields.sharePath ?? null,
    coverPath: parsed.fields.coverPath ?? null,
  });
  if (paths.length > 0) {
    const missing = await missingArt(admin, paths);
    if (!missing) return refuse(503, "service_unavailable");
    if (missing.length > 0) return refuse(409, "art_missing", { paths: missing });
  }

  const { data, error } = await admin
    .from("comic_stories")
    .insert({
      ...storyFieldsToRow(parsed.fields),
      ep,
      collection,
      // Only a book episode has a printed page to point at.
      book_page: collection === "book" ? (parsed.fields.bookPage ?? null) : null,
    })
    .select(OWNER_STORY_COLUMNS)
    .single<StoryRow>();
  if (error?.code === UNIQUE_VIOLATION) return refuse(409, "taken");
  if (error || !data) return refuse(503, "service_unavailable");

  // A new story is a draft, and no page shows a draft, so there's nothing to
  // refresh. An import makes well over a thousand of them.
  if (data.release_at) revalidateComics([ep]);
  return answer({ story: toOwnerStory(data) }, 201);
});
