/**
 * The gate on every owner route under /api/comics. The middleware has already
 * refused non-owners (none of these is on its bypass list), and this checks
 * again with the verified session before the service-role client is touched.
 *
 * Writes must also come from this site. The cookies are SameSite=Lax, so this
 * is a second line, not the only one.
 */

import "server-only";
import type { NextRequest } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireAuthorizedUser } from "@/lib/auth/require-user";
import { allRows } from "@/lib/comics/paged";
import {
  OWNER_STORY_COLUMNS,
  isValidStoryEp,
  toOwnerStory,
  toOwnerSummary,
  type OwnerStory,
  type OwnerStorySummary,
  type StoryRow,
} from "@/lib/comics/story-input";
import { PayloadTooLargeError, readBoundedText } from "@/lib/mcp/read-bounded";
import { getSquadAdminClient } from "@/lib/squads/server";
import { isSameOrigin } from "./_guard";

/**
 * Every row of a query, a page at a time, once each (lib/comics/paged). The
 * owner routes' reads of anything that grows go through it.
 */
export { allRows };

/** Well above any story, and a long way under Vercel's limit. Images never come here. */
const MAX_BODY_BYTES = 256 * 1024;
/** Numbers in one `in` filter: they ride in the URL, which has a limit of its own. */
const EPS_PER_READ = 200;

export const BUCKET = "comic-panels";

export const refuse = (status: number, error: string, extra?: Record<string, unknown>) =>
  Response.json({ error, ...extra }, { status });

export const answer = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "cache-control": "no-store" } });

interface OwnerContext<P> {
  req: NextRequest;
  admin: SupabaseClient;
  params: P;
}

export function ownerRoute<P = Record<string, never>>(
  handler: (ctx: OwnerContext<P>) => Promise<Response>
) {
  return async (req: NextRequest, context: { params: P }): Promise<Response> => {
    try {
      await requireAuthorizedUser();
    } catch (resp) {
      if (resp instanceof Response) return resp;
      throw resp;
    }
    if (req.method !== "GET" && !isSameOrigin(req)) return refuse(403, "bad_origin");
    const admin = getSquadAdminClient();
    if (!admin) return refuse(503, "service_unavailable");
    return handler({ req, admin, params: context?.params });
  };
}

/** The parsed body, or a Response to return. */
export async function readJson(req: NextRequest): Promise<{ body: unknown } | Response> {
  try {
    return { body: JSON.parse(await readBoundedText(req, MAX_BODY_BYTES)) };
  } catch (err) {
    if (err instanceof PayloadTooLargeError) return refuse(413, "body_too_large");
    return refuse(400, "invalid_json");
  }
}

const byEp = (row: { ep: number }) => String(row.ep);

/**
 * Every story, whole, lowest number first, or null if any page failed. Paged:
 * the Unused art sweep reads this, and a list cut short at 1000 rows would make
 * live art look unused.
 */
export async function loadStories(admin: SupabaseClient): Promise<OwnerStory[] | null> {
  const rows = await allRows<StoryRow>(
    (from, to) =>
      admin
        .from("comic_stories")
        .select(OWNER_STORY_COLUMNS)
        .order("ep", { ascending: true })
        .range(from, to)
        .returns<StoryRow[]>(),
    byEp
  );
  return rows ? rows.map(toOwnerStory) : null;
}

/** Every story as the portal's list shows it, lowest number first. */
export async function loadSummaries(admin: SupabaseClient): Promise<OwnerStorySummary[] | null> {
  const stories = await loadStories(admin);
  return stories ? stories.map(toOwnerSummary) : null;
}

/** Every story number in use, lowest first. */
export async function loadEps(admin: SupabaseClient): Promise<number[] | null> {
  const rows = await allRows<{ ep: number }>(
    (from, to) =>
      admin
        .from("comic_stories")
        .select("ep")
        .order("ep", { ascending: true })
        .range(from, to)
        .returns<{ ep: number }[]>(),
    byEp
  );
  return rows ? rows.map((row) => row.ep) : null;
}

/** The stories numbered from..to, inclusive and whole, lowest first. */
export async function loadStoryRange(
  admin: SupabaseClient,
  from: number,
  to: number
): Promise<OwnerStory[] | null> {
  const rows = await allRows<StoryRow>(
    (start, end) =>
      admin
        .from("comic_stories")
        .select(OWNER_STORY_COLUMNS)
        .gte("ep", from)
        .lte("ep", to)
        .order("ep", { ascending: true })
        .range(start, end)
        .returns<StoryRow[]>(),
    byEp
  );
  return rows ? rows.map(toOwnerStory) : null;
}

/** These stories, whole: a number with no story is just missing. Null if a read failed. */
export async function loadStoriesByEp(
  admin: SupabaseClient,
  eps: readonly number[]
): Promise<OwnerStory[] | null> {
  // A number past the table's range can't be a story, and Postgres would refuse
  // the whole read over it.
  const wanted = Array.from(new Set(eps)).filter(isValidStoryEp);
  const found: OwnerStory[] = [];
  for (let i = 0; i < wanted.length; i += EPS_PER_READ) {
    const chunk = wanted.slice(i, i + EPS_PER_READ);
    const rows = await allRows<StoryRow>(
      (from, to) =>
        admin
          .from("comic_stories")
          .select(OWNER_STORY_COLUMNS)
          .in("ep", chunk)
          .order("ep", { ascending: true })
          .range(from, to)
          .returns<StoryRow[]>(),
      byEp
    );
    if (!rows) return null;
    found.push(...rows.map(toOwnerStory));
  }
  return found;
}

/** A story, null if there's no such number, or undefined if the read failed. */
export async function loadStory(
  admin: SupabaseClient,
  ep: number
): Promise<OwnerStory | null | undefined> {
  const { data, error } = await admin
    .from("comic_stories")
    .select(OWNER_STORY_COLUMNS)
    .eq("ep", ep)
    .maybeSingle<StoryRow>();
  if (error) return undefined;
  return data ? toOwnerStory(data) : null;
}

/**
 * Which of these files aren't in the bucket, or null if that can't be told. A
 * form can hold paths for days, and their files may have been cleared as unused
 * since, so a save mustn't take its paths on trust.
 */
export async function missingArt(
  admin: SupabaseClient,
  paths: readonly string[]
): Promise<string[] | null> {
  const bucket = admin.storage.from(BUCKET);
  try {
    const found = await Promise.all(
      Array.from(new Set(paths)).map(async (path) => ({
        path,
        there: (await bucket.exists(path)).data,
      }))
    );
    return found.filter((file) => !file.there).map((file) => file.path);
  } catch {
    return null;
  }
}

/**
 * Every storage file a story points at, once each: a narrow panel's two sizes
 * are one file. The Unused art sweep deletes whatever no story lists here, so a
 * file a story uses and this leaves out would be deleted from under it.
 */
export function artPaths(story: Pick<OwnerStory, "panels" | "sharePath" | "coverPath">): string[] {
  const paths = story.panels.flatMap((p) => [p.pathFull, p.pathSmall]);
  if (story.sharePath) paths.push(story.sharePath);
  if (story.coverPath) paths.push(story.coverPath);
  return Array.from(new Set(paths.filter(Boolean)));
}
