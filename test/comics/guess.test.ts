// @vitest-environment node
/**
 * A story's stored guess, the tap maths, and migration 0035 agreeing with
 * them. Nothing shows or writes a guess any more; the Try line's limit is pinned
 * in try-action.test.ts.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  GUESS_LIMITS,
  SHOW_SHARES_AT,
  choicesFor,
  parseTap,
  readGuess,
  shares,
  tapCounts,
} from "@/lib/comics/guess";

const G = {
  question: "What happens next?",
  options: ["She asks the team", "He decides alone", "They wait a week"],
  happened: 0,
};

describe("a guess", () => {
  it("has a question, two to four different options and the one that happened", () => {
    expect(readGuess(G)).toEqual(G);
    expect(readGuess({ ...G, note: "Asking first saved a week." })?.note).toBe(
      "Asking first saved a week."
    );
    expect(readGuess({ ...G, options: ["Only one"] })).toBeNull();
    expect(readGuess({ ...G, options: ["a", "b", "c", "d", "e"] })).toBeNull();
    expect(readGuess({ ...G, options: ["Same", "same "] })).toBeNull();
    expect(readGuess({ ...G, options: ["a", " "] })).toBeNull();
    expect(readGuess({ ...G, happened: 3 })).toBeNull();
    expect(readGuess({ ...G, happened: 1.5 })).toBeNull();
    expect(readGuess({ ...G, question: "" })).toBeNull();
    expect(readGuess({ ...G, question: "x".repeat(GUESS_LIMITS.question + 1) })).toBeNull();
    expect(readGuess({ ...G, note: "x".repeat(GUESS_LIMITS.note + 1) })).toBeNull();
    expect(readGuess([G])).toBeNull();
    expect(readGuess("guess")).toBeNull();
  });

  it("drops an empty note rather than storing it", () => {
    expect(readGuess({ ...G, note: "" })).toEqual(G);
    expect(readGuess({ ...G, note: null })).toEqual(G);
  });
});

describe("taps", () => {
  it("takes a weekly story's number, a kind and a choice", () => {
    expect(parseTap({ ep: 30, kind: "guess", choice: 2 })).toEqual({
      ep: 30,
      kind: "guess",
      choice: 2,
    });
    expect(parseTap({ ep: 26, kind: "guess", choice: 0 })).toBeNull();
    expect(parseTap({ ep: 30, kind: "vote", choice: 0 })).toBeNull();
    expect(parseTap({ ep: 30, kind: "seen", choice: 4 })).toBeNull();
    expect(parseTap({ ep: "30", kind: "seen", choice: 0 })).toBeNull();
    expect(parseTap(null)).toBeNull();
  });

  it("knows how many choices each kind has", () => {
    expect(choicesFor("seen", null)).toBe(2);
    expect(choicesFor("guess", G)).toBe(3);
    expect(choicesFor("guess", null)).toBe(0);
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

  it("holds the guess and the line to the same limits as the code", () => {
    expect(sql).toContain(
      `jsonb_array_length(guess -> 'options') between ${GUESS_LIMITS.minOptions} and ${GUESS_LIMITS.maxOptions}`
    );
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
