// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ client: null as unknown }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/squads/server", () => ({ getSquadAdminClient: () => h.client }));

import {
  getReleasedStory,
  getStoryExtras,
  listReleasedEps,
  listReleasedWeekly,
  listStudyCards,
} from "@/lib/comics/store";
import { NO_EXTRAS } from "@/lib/comics/extras";

type Row = Record<string, unknown>;

const PANEL = {
  pathFull: "s/1-1536.webp",
  pathSmall: "s/1-768.webp",
  width: 1536,
  height: 1024,
  alt: "Two colleagues at a whiteboard.",
  dialogue: [{ speaker: "Amr", line: "Which one first?" }],
  signs: ["Priority one"],
};

const row = (ep: number, collection: string, release_at: string | null): Row => ({
  ep,
  collection,
  title: `Story ${ep}`,
  lesson: `Lesson ${ep}`,
  squad_question: `Question ${ep}`,
  cast_names: ["Amr"],
  themes: ["T01"],
  panels: [PANEL, { ...PANEL, pathSmall: "s/2-768.webp", pathFull: "s/2-1536.webp" }],
  share_path: null,
  book_page: collection === "book" ? 9 : null,
  release_at,
  updated_at: "2026-10-01T00:00:00.000Z",
});

const PAST = "2026-10-01T07:00:00.000Z";
const OLDER = "2026-09-01T07:00:00.000Z";
const FUTURE = "2999-01-01T07:00:00.000Z";

// The quiz an older portal saved stays in its column, and the reads leave it there.
const QUIZ = [{ question: "What comes first?", options: ["Everything", "One job"], answer: 1 }];
const EXTRAS = { quiz: QUIZ, try_tool: "retro-actions" };

// 28 before 27 on purpose: a read that forgets to order by ep returns them backwards.
const ROWS = [
  row(1, "book", PAST),
  row(2, "book", null),
  { ...row(28, "weekly", PAST), ...EXTRAS },
  row(27, "weekly", OLDER),
  { ...row(29, "weekly", FUTURE), ...EXTRAS },
  { ...row(30, "weekly", null), ...EXTRAS },
];

/**
 * Just enough PostgREST to run the store's queries over rows, so these tests
 * check which rows come back rather than which methods were called.
 */
function fakeClient(
  rows: Row[],
  signals: AbortSignal[] = [],
  ranges: [number, number][] = [],
  selects: string[] = []
) {
  return {
    from: () => {
      let result = [...rows];
      let select = "";
      let single = false;
      const orders: [string, number][] = [];
      const builder = {
        select(columns: string) {
          select = columns;
          selects.push(columns);
          return builder;
        },
        eq(column: string, value: unknown) {
          result = result.filter((r) => r[column] === value);
          return builder;
        },
        lte(column: string, value: string) {
          result = result.filter((r) => r[column] !== null && String(r[column]) <= value);
          return builder;
        },
        // Each order breaks the ties of the ones before it, as in SQL.
        order(column: string, opts: { ascending: boolean }) {
          orders.push([column, opts.ascending ? 1 : -1]);
          result = [...result].sort((a, b) => {
            for (const [key, dir] of orders) {
              const [x, y] = [a[key], b[key]];
              const diff =
                typeof x === "number" && typeof y === "number"
                  ? x - y
                  : String(x).localeCompare(String(y));
              if (diff) return diff * dir;
            }
            return 0;
          });
          return builder;
        },
        limit(n: number) {
          result = result.slice(0, n);
          return builder;
        },
        // PostgREST's own cap too: never more than 1000 rows in one answer.
        range(from: number, to: number) {
          ranges.push([from, to]);
          result = result.slice(from, Math.min(to + 1, from + 1000));
          return builder;
        },
        abortSignal(signal: AbortSignal) {
          signals.push(signal);
          return builder;
        },
        returns: () => builder,
        maybeSingle() {
          single = true;
          return builder;
        },
        then(resolve: (value: unknown) => void) {
          const shaped = result.map((r) =>
            select.includes("cover:panels->0")
              ? { ...r, panels: undefined, cover: (r.panels as unknown[])[0] }
              : r
          );
          resolve({ data: single ? (shaped[0] ?? null) : shaped, error: null });
        },
      };
      return builder;
    },
  };
}

/** Whatever the query, supabase-js answers with { error } and doesn't throw. */
function failingClient() {
  const answer = { data: null, error: { message: "connection refused" } };
  const builder: Record<string, unknown> = {};
  for (const method of [
    "select",
    "eq",
    "lte",
    "order",
    "limit",
    "range",
    "abortSignal",
    "returns",
  ]) {
    builder[method] = () => builder;
  }
  builder.maybeSingle = () => Promise.resolve(answer);
  builder.then = (resolve: (value: unknown) => void) => resolve(answer);
  return { from: () => builder };
}

beforeEach(() => {
  h.client = fakeClient(ROWS);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("public reads", () => {
  it("returns a released story", async () => {
    const story = await getReleasedStory(28);
    expect(story).toMatchObject({
      ep: 28,
      collection: "weekly",
      title: "Story 28",
      squadQuestion: "Question 28",
      castNames: ["Amr"],
    });
    expect(story?.panels[0]).toMatchObject({
      pathSmall: "s/1-768.webp",
      dialogue: [{ speaker: "Amr", line: "Which one first?" }],
      signs: ["Priority one"],
    });
  });

  it.each([
    ["a scheduled story", 29],
    ["a weekly draft", 30],
    ["a book draft", 2],
    ["an unknown number", 99],
  ])("hides %s", async (_label, ep) => {
    expect(await getReleasedStory(ep)).toBeNull();
  });

  it("lists only released weekly stories, newest first", async () => {
    const list = await listReleasedWeekly();
    expect(list.map((s) => s.ep)).toEqual([28, 27]);
  });

  it("never lists a book episode", async () => {
    expect((await listReleasedWeekly()).some((s) => s.ep === 1)).toBe(false);
  });

  it("gives a gallery card one small image and no way to the full panels", async () => {
    const [card] = await listReleasedWeekly();
    expect(card.cover).toEqual({ pathSmall: "s/1-768.webp", width: 1536, height: 1024 });
    expect(JSON.stringify(card)).not.toContain("1536.webp");
    expect(JSON.stringify(card)).not.toContain("Which one first?");
  });

  it("gives a card the story's cover when it has one, at the one size every cover is", async () => {
    const coverPath = "0b9f6c1e-3a4d-4c2b-9e8f-1a2b3c4d5e6f.webp";
    h.client = fakeClient([
      { ...row(28, "weekly", PAST), cover_path: coverPath },
      { ...row(27, "weekly", OLDER), cover_path: null },
    ]);
    const [withCover, without] = await listReleasedWeekly();
    expect(withCover.cover).toEqual({ pathSmall: coverPath, width: 768, height: 403 });
    // No cover yet (a story made in the portal, or one from before 0043): its first panel.
    expect(without.cover).toEqual({ pathSmall: "s/1-768.webp", width: 1536, height: 1024 });
  });

  it("falls back to the first panel for an empty or malformed cover path", async () => {
    h.client = fakeClient([
      { ...row(28, "weekly", PAST), cover_path: "" },
      { ...row(27, "weekly", OLDER), cover_path: 42 },
    ]);
    for (const card of await listReleasedWeekly()) {
      expect(card.cover?.pathSmall, String(card.ep)).toBe("s/1-768.webp");
    }
  });

  it("reads the cover only for cards, so a story page never needs migration 0043", async () => {
    const selects: string[] = [];
    h.client = fakeClient(ROWS, [], [], selects);
    await getReleasedStory(28);
    await listReleasedWeekly();
    const [story, summary] = selects;
    expect(story).not.toContain("cover_path");
    expect(story).toContain("try_action");
    expect(story).toContain("source_id");
    expect(summary).toContain("cover_path");
    expect(summary).toContain("source_id");
  });

  it("gives a story and its card the id it was imported under, and the story its Try line", async () => {
    h.client = fakeClient([
      { ...row(28, "weekly", PAST), source_id: "AAW-002", try_action: "  Ask one person first. " },
      { ...row(27, "weekly", OLDER), source_id: null, try_action: null },
    ]);
    expect(await getReleasedStory(28)).toMatchObject({
      sourceId: "AAW-002",
      tryAction: "Ask one person first.",
    });
    expect(await getReleasedStory(27)).toMatchObject({ sourceId: null, tryAction: null });
    expect((await listReleasedWeekly()).map((s) => s.sourceId)).toEqual(["AAW-002", null]);
  });

  it("reads a story with neither column as having none", async () => {
    const story = await getReleasedStory(28);
    expect(story?.sourceId).toBeNull();
    expect(story?.tryAction).toBeNull();
  });

  it("keeps a Try line of 400 characters and drops a longer one rather than cut it", async () => {
    h.client = fakeClient([
      { ...row(28, "weekly", PAST), try_action: "x".repeat(400) },
      { ...row(27, "weekly", OLDER), try_action: "x".repeat(401) },
    ]);
    expect((await getReleasedStory(28))?.tryAction).toHaveLength(400);
    expect((await getReleasedStory(27))?.tryAction).toBeNull();
  });

  it("honours a limit", async () => {
    expect((await listReleasedWeekly(1)).map((s) => s.ep)).toEqual([28]);
  });

  it("lists released numbers by collection", async () => {
    expect(await listReleasedEps("weekly")).toEqual([27, 28]);
    expect(await listReleasedEps("book")).toEqual([1]);
  });

  it("drops a panel missing its art", async () => {
    h.client = fakeClient([
      { ...row(28, "weekly", PAST), panels: [PANEL, { alt: "No art" }, null, "junk"] },
    ]);
    expect((await getReleasedStory(28))?.panels).toHaveLength(1);
  });

  it("makes flashcards of released weekly stories only, oldest first, each with its cover", async () => {
    const cover = { pathSmall: "s/1-768.webp", width: 1536, height: 1024 };
    const card = (ep: number) => ({
      ep,
      title: `Story ${ep}`,
      lesson: `Lesson ${ep}`,
      question: `Question ${ep}`,
      tryAction: null,
      cover,
    });
    expect(await listStudyCards()).toEqual([card(27), card(28)]);
  });

  it("makes a flashcard without a cover for a story whose first panel has no art", async () => {
    h.client = fakeClient([{ ...row(27, "weekly", PAST), panels: [{ alt: "No art" }] }]);
    expect(await listStudyCards()).toEqual([
      {
        ep: 27,
        title: "Story 27",
        lesson: "Lesson 27",
        question: "Question 27",
        tryAction: null,
        cover: null,
      },
    ]);
  });

  it("gives a weekly edition's flashcard its Try line, and none past the limit", async () => {
    const selects: string[] = [];
    h.client = fakeClient(
      [
        { ...row(27, "weekly", PAST), squad_question: "", try_action: "Name one owner." },
        { ...row(28, "weekly", PAST), squad_question: "", try_action: "x".repeat(401) },
      ],
      [],
      [],
      selects
    );
    const cards = await listStudyCards();
    expect(cards.map((c) => [c.question, c.tryAction])).toEqual([
      ["", "Name one owner."],
      ["", null],
    ]);
    expect(selects[0].split(",")).toContain("try_action");
  });

  it("gives a released story its own tool, and never the quiz stored beside it", async () => {
    const selects: string[] = [];
    h.client = fakeClient(ROWS, [], [], selects);
    expect(await getStoryExtras(28)).toEqual({ tryTool: "retro-actions" });
    expect(selects).toEqual(["try_tool"]);
  });

  it.each([
    ["a scheduled story's", 29],
    ["a draft's", 30],
  ])("keeps %s tool to itself", async (_label, ep) => {
    expect(await getStoryExtras(ep)).toEqual(NO_EXTRAS);
  });

  describe("past PostgREST's 1000 rows", () => {
    // 1626 released weekly stories, listed out of order: only the read's own order lines pages up.
    const MANY = Array.from({ length: 1626 }, (_, i) => {
      const ep = 1652 - i;
      const day = String(1 + (ep % 28)).padStart(2, "0");
      return row(ep, "weekly", `2026-${ep % 2 ? "09" : "10"}-${day}T07:00:00.000Z`);
    });
    const all = Array.from({ length: 1626 }, (_, i) => i + 27);

    it("lists every released number, a page at a time", async () => {
      const ranges: [number, number][] = [];
      h.client = fakeClient(MANY, [], ranges);
      expect(await listReleasedEps("weekly")).toEqual(all);
      expect(ranges).toEqual([
        [0, 999],
        [1000, 1999],
      ]);
    });

    it("makes a flashcard of every story and lists every one in the gallery", async () => {
      h.client = fakeClient(MANY);
      expect((await listStudyCards()).map((c) => c.ep)).toEqual(all);
      const gallery = await listReleasedWeekly();
      expect(gallery).toHaveLength(1626);
      expect(new Set(gallery.map((s) => s.ep)).size).toBe(1626);
    });

    it("reads a short list in one go, with no pages", async () => {
      const ranges: [number, number][] = [];
      h.client = fakeClient(MANY, [], ranges);
      expect(await listReleasedWeekly(52)).toHaveLength(52);
      expect(ranges).toEqual([]);
    });
  });

  it("puts a deadline on every read", async () => {
    const signals: AbortSignal[] = [];
    h.client = fakeClient(ROWS, signals);
    await getReleasedStory(28);
    await listReleasedWeekly();
    await listReleasedEps("weekly");
    await listStudyCards();
    await getStoryExtras(28);
    expect(signals).toHaveLength(5);
    for (const signal of signals) expect(signal).toBeInstanceOf(AbortSignal);
  });
});

describe("when Supabase fails at runtime", () => {
  beforeEach(() => {
    h.client = failingClient();
  });

  it("throws rather than rendering empty, so the last good page stays up", async () => {
    await expect(getReleasedStory(28)).rejects.toThrow("connection refused");
    await expect(listReleasedWeekly()).rejects.toThrow("connection refused");
    await expect(listReleasedEps("weekly")).rejects.toThrow("connection refused");
    await expect(listStudyCards()).rejects.toThrow("connection refused");
  });

  it("reads a story's extras as none instead: the story read beside it keeps the last copy", async () => {
    expect(await getStoryExtras(28)).toEqual(NO_EXTRAS);
  });

  it("throws when the service role client is missing too", async () => {
    h.client = null;
    await expect(listReleasedWeekly()).rejects.toThrow("not configured");
  });

  it("throws when the request itself throws", async () => {
    h.client = {
      from: () => {
        throw new TypeError("fetch failed");
      },
    };
    await expect(listReleasedWeekly()).rejects.toThrow("fetch failed");
  });
});

describe("during the production build", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PHASE", "phase-production-build");
  });

  it("returns empty on an error, so a placeholder Supabase can't fail CI", async () => {
    h.client = failingClient();
    expect(await getReleasedStory(28)).toBeNull();
    expect(await listReleasedWeekly()).toEqual([]);
    expect(await listReleasedEps("weekly")).toEqual([]);
    expect(await listStudyCards()).toEqual([]);
  });

  it("returns empty with no client at all", async () => {
    h.client = null;
    expect(await listReleasedWeekly()).toEqual([]);
  });

  it("still reads real rows when Supabase answers", async () => {
    expect((await listReleasedWeekly()).map((s) => s.ep)).toEqual([28, 27]);
  });
});
