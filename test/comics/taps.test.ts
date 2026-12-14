// @vitest-environment node
/**
 * The "Seen this at work?" tap maths, and migration 0035 agreeing with them.
 * The guess is retired: its kind is refused, though 0035's check still allows
 * it. The Try line's limit is pinned in try-action.test.ts.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { SEEN_OPTIONS, SHOW_SHARES_AT, parseTap, shares, tapCounts } from "@/lib/comics/taps";

describe("taps", () => {
  it("takes a weekly story's number, the kind seen and one of its two choices", () => {
    expect(SEEN_OPTIONS).toHaveLength(2);
    expect(parseTap({ ep: 30, kind: "seen", choice: 1 })).toEqual({
      ep: 30,
      kind: "seen",
      choice: 1,
    });
    expect(parseTap({ ep: 30, kind: "seen", choice: 0 })).toEqual({
      ep: 30,
      kind: "seen",
      choice: 0,
    });
    expect(parseTap({ ep: 26, kind: "seen", choice: 0 })).toBeNull();
    expect(parseTap({ ep: 30, kind: "vote", choice: 0 })).toBeNull();
    expect(parseTap({ ep: 30, kind: "seen", choice: 2 })).toBeNull();
    expect(parseTap({ ep: 30, kind: "seen", choice: -1 })).toBeNull();
    expect(parseTap({ ep: 30, kind: "seen", choice: 0.5 })).toBeNull();
    expect(parseTap({ ep: "30", kind: "seen", choice: 0 })).toBeNull();
    expect(parseTap(null)).toBeNull();
  });

  it("refuses the retired guess, whatever its choice", () => {
    expect(parseTap({ ep: 30, kind: "guess", choice: 0 })).toBeNull();
    expect(parseTap({ ep: 30, kind: "guess", choice: 2 })).toBeNull();
  });

  it("turns rows into one count per choice, ignoring strays", () => {
    expect(
      tapCounts(
        [
          { choice: 2, count: "5" },
          { choice: 0, count: 3 },
          { choice: 7, count: 9 },
        ],
        3
      )
    ).toEqual([3, 0, 5]);
  });

  it("shows whole shares that add up to 100, and none under the threshold", () => {
    expect(shares([1, 1, 1])).toBeNull();
    expect(shares([SHOW_SHARES_AT - 1, 0])).toBeNull();
    expect(shares([7, 7, 7])).toEqual([34, 33, 33]);
    expect(shares([20, 0])).toEqual([100, 0]);
    const s = shares([13, 29, 58])!;
    expect(s.reduce((a, b) => a + b, 0)).toBe(100);
  });
});

describe("migration 0035", () => {
  const sql = readFileSync(
    path.join(process.cwd(), "supabase/migrations/0035_comic_guess_taps.sql"),
    "utf8"
  );

  it("holds the guess and the line to its own limits", () => {
    // The guess column stays, unread: 0035's check on it is pinned as written.
    expect(sql).toContain("jsonb_array_length(guess -> 'options') between 2 and 4");
    // 0035's own limit. 0043 raised it, to TRY_ACTION_MAX (test/comics/migration-0043.test.ts).
    expect(sql).toContain("char_length(try_action) between 1 and 160");
  });

  it("counts only weekly stories, two kinds, four choices at most", () => {
    expect(sql).toMatch(/ep\s+int\s+not null check \(ep between 27 and 999\)/);
    expect(sql).toContain("check (kind in ('guess', 'seen'))");
    expect(sql).toContain("check (choice between 0 and 3)");
    const statements = sql.replace(/--.*$/gm, "");
    expect(statements).not.toMatch(/\b(ip|user_agent|cookie|referr?er|timestamptz)\b/i);
  });

  it("is closed to the public API, with the counter for the service role only", () => {
    expect(sql).toContain("alter table public.comic_story_taps enable row level security;");
    expect(sql).toContain("revoke all on table public.comic_story_taps from anon, authenticated;");
    expect(sql).not.toMatch(/create\s+policy/i);
    expect(sql).toMatch(
      /revoke all on function public\.comic_story_tap\(int, text, smallint\)\s+from public, anon, authenticated;/
    );
    expect(sql).toContain(
      "grant execute on function public.comic_story_tap(int, text, smallint) to service_role;"
    );
    expect(sql).toContain("set search_path = ''");
  });

  it("is safe to run twice", () => {
    expect(sql).toContain("add column if not exists guess jsonb");
    expect(sql).toContain("add column if not exists try_action text");
    expect(sql).toContain("add column if not exists extras_draft jsonb");
    expect(sql).toContain("create table if not exists public.comic_story_taps");
    expect(sql).toContain("create or replace function public.comic_story_tap");
  });
});
