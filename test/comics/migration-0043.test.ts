// @vitest-environment node
/**
 * Migration 0043, room for the new weekly editions: the database's episode
 * ranges, the longer "Try this week" and the cover file follow the same rules
 * as the code, so a number or a file the code takes is one the tables take.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { FIRST_WEEKLY_EP, MAX_EP, parseEp } from "@/lib/comics/entry";
import { ART_PATH } from "@/lib/comics/story-input";
import { TRY_ACTION_MAX } from "@/lib/comics/try-action";

const sql = readFileSync(
  path.join(process.cwd(), "supabase/migrations/0043_comic_editions.sql"),
  "utf8"
);
const statements = sql.replace(/--.*$/gm, "");

describe("migration 0043", () => {
  it("widens every episode check to MAX_EP, from the low end each table had", () => {
    expect(MAX_EP).toBe(99_999);
    expect(statements).toContain(`check (ep between %s and ${MAX_EP})`);
    const lows = Object.fromEntries(
      Array.from(statements.matchAll(/\('(comic_[a-z_]+)',\s*(\d+)\)/g), (m) => [
        m[1],
        Number(m[2]),
      ])
    );
    expect(lows).toEqual({
      comic_stories: 1,
      comic_entry_counts: 0,
      comic_visit_counts: 0,
      comic_story_taps: FIRST_WEEKLY_EP,
      comic_story_stats: FIRST_WEEKLY_EP,
    });
  });

  it("drops only single-column checks on ep, so ep_matches_collection stays", () => {
    expect(statements).toMatch(/con\.contype = 'c'/);
    expect(statements).toMatch(/con\.conkey = array\[att\.attnum\]/);
    expect(statements).not.toMatch(/ep_matches_collection/);
  });

  it("takes the largest number an address can carry, and nothing past it", () => {
    expect(parseEp(String(MAX_EP))).toBe(MAX_EP);
    expect(parseEp(String(MAX_EP + 1))).toBeNull();
  });

  it("lets Try this week run to 400 characters, as the code does", () => {
    expect(TRY_ACTION_MAX).toBe(400);
    expect(statements).toMatch(
      new RegExp(
        `add constraint comic_stories_try_action_check check \\(\\s*try_action is null or char_length\\(try_action\\) between 1 and ${TRY_ACTION_MAX}\\s*\\)`
      )
    );
  });

  it("adds cover_path, held to the same file names as the other art", () => {
    expect(statements).toMatch(/add column if not exists cover_path text;/);
    const pattern = /cover_path ~ '([^']+)'/.exec(statements)?.[1];
    expect(pattern).toBe(ART_PATH.source.replace("(?:", "("));
  });

  it("re-makes the reorder for the service role only, moving the cover", () => {
    expect(statements).toMatch(/cover_path\s*=\s*s\.cover_path/);
    expect(statements).toMatch(
      /revoke all on function public\.comic_reorder_queue\(int\[\], int\[\]\)\s+from public, anon, authenticated;/
    );
    expect(statements).toContain(
      "grant execute on function public.comic_reorder_queue(int[], int[]) to service_role;"
    );
  });
});
