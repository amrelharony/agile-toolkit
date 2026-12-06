/**
 * tool.icebreaker.* coverage (the tools plan's phase 3, P3.9).
 *
 *   1. registration — two reads, one write, all open to a visitor's Amr; no
 *      room or link verb.
 *   2. list_state — favourites, the newest uses (example ones left out), the
 *      pair lists in counts, the team's lists and the escape results.
 *   3. suggest — what fits, favourites first, recent ones hidden when the
 *      page hides them, links that open a setup only.
 *   4. add_lines — into the tool store, skipping repeats, with the honest
 *      refusals; the same planner over MCP on the synced copy.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const blobs = vi.hoisted(() => new Map<string, unknown>());
const entities = vi.hoisted(() => ({ rows: [] as unknown[] }));
const patch = vi.hoisted(() => ({ tooLarge: false }));
vi.mock("@/lib/actions/server-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/actions/server-store")>();
  return {
    ...actual,
    serverGetUserStateBlob: vi.fn(async (_u: string, key: string) => blobs.get(key) ?? null),
    serverListEntities: vi.fn(async () => entities.rows),
    serverPatchUserStateBlob: vi.fn(
      async (_u: string, key: string, mutate: (current: unknown | null) => object | null) => {
        if (!actual.SERVER_WRITABLE_BLOB_KEYS.includes(key))
          throw new Error(`not writable: ${key}`);
        const next = mutate(blobs.get(key) ?? null);
        if (next === null) return { written: false, reason: "unchanged" };
        if (patch.tooLarge) return { written: false, reason: "too_large" };
        blobs.set(key, next);
        return { written: true, payload: next };
      }
    ),
  };
});

import { registry } from "@/lib/actions/registry";
import "@/lib/actions/tools/icebreaker";
import { useIcebreakerSettings } from "@/lib/icebreaker/settings-store";
import { readIcebreakerGames, useIcebreakerGames } from "@/lib/icebreaker/games-store";
import { GAMES_INITIAL, ICEBREAKER_GAMES_STORE_KEY, LIST_FULL } from "@/lib/icebreaker/games-state";
import { ratherItem } from "@/lib/icebreaker/rounds";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { QuizBank } from "@/lib/stores/workspace-types";

const ctx = { userId: "u", source: "agent" as const, squadProfileIds: [] as string[] };
const run = <T>(path: "handler" | "mcpHandler", verb: string, params: object = {}) => {
  const action = registry.get(`tool.icebreaker.${verb}`)!;
  return action[path]!(action.paramsSchema.parse(params), ctx) as Promise<T>;
};
const call = <T>(verb: string, params: object = {}) => run<T>("handler", verb, params);
const callMcp = <T>(verb: string, params: object = {}) => run<T>("mcpHandler", verb, params);

const DAY = 24 * 60 * 60 * 1000;
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();
const BANK: QuizBank = {
  id: "quiz_ours",
  toolId: "icebreaker",
  title: "Our pairs",
  questions: [
    ratherItem("tea", "coffee", { id: "qq_1" }),
    ratherItem("cats", "dogs", { id: "qq_2", checked: false }),
  ],
  createdAt: "2026-11-01T10:00:00.000Z",
  updatedAt: "2026-11-01T10:00:00.000Z",
};
const QUIZ_BANK: QuizBank = { ...BANK, id: "quiz_other", toolId: "quiz", title: "Scrum" };

beforeEach(() => {
  blobs.clear();
  entities.rows = [];
  patch.tooLarge = false;
  localStorage.clear();
  useIcebreakerSettings.setState({ favorites: [], used: [], hideRecent: false });
  useIcebreakerGames.setState({ ...GAMES_INITIAL });
  useWorkspaceStore.setState({ quizBanks: [] });
});

describe("registration", () => {
  it("has two reads and one write, every one open to a visitor", () => {
    const verbs = registry
      .list()
      .filter((a) => a.toolId === "tool.icebreaker")
      .map((a) => [a.name, a.category, a.visitor ?? true]);
    expect(verbs.sort()).toEqual([
      ["add_lines", "write", true],
      ["list_state", "read", true],
      ["suggest", "read", true],
    ]);
    const add = registry.get("tool.icebreaker.add_lines")!;
    expect(add.description).toContain("an open /icebreaker page picks it up, unless that tab");
    expect(add.description).toContain("workspace.quiz_bank");
    expect(add.mcpHandler).toBeDefined();
  });
});

describe("list_state", () => {
  it("names favourites and the newest uses, leaving the example's out", async () => {
    useIcebreakerSettings.setState({
      favorites: ["q-1", "gone"],
      used: [
        { id: "u1", icebreakerId: "q-2", usedAt: ago(1), minutes: 5 },
        { id: "example-u2", icebreakerId: "q-5", usedAt: ago(2), minutes: 10 },
      ],
      hideRecent: true,
    });
    const s = await call<{
      favourites: unknown[];
      recentUses: { name: string }[];
      hideRecent: boolean;
    }>("list_state");
    expect(s.favourites).toEqual([{ id: "q-1", name: "Two Truths and a Lie" }]);
    expect(s.recentUses.map((u) => u.name)).toEqual(["Desert Island Pick"]);
    expect(s.hideRecent).toBe(true);
  });

  it("counts the pair lists (this tool's only) and lists the team's other lists", async () => {
    useWorkspaceStore.setState({ quizBanks: [BANK, QUIZ_BANK] });
    useIcebreakerGames.setState({
      ...GAMES_INITIAL,
      lineups: [{ id: "lu_1", a: "Tea", b: "Coffee" }],
      statements: Array.from({ length: 7 }, (_, i) => ({ id: `st_${i}`, text: `Line ${i}.` })),
    });
    const s = await call<{
      pairLists: unknown[];
      lineups: { count: number; first: string[] };
      statements: { count: number; first: string[] };
    }>("list_state");
    expect(s.pairLists).toEqual([{ id: "quiz_ours", title: "Our pairs", pairs: 2, unchecked: 1 }]);
    expect(s.lineups).toEqual({ count: 1, first: ["Tea / Coffee"] });
    expect(s.statements.count).toBe(7);
    expect(s.statements.first).toHaveLength(5);
  });

  it("reads the synced copies over MCP", async () => {
    blobs.set("agile-toolkit:icebreaker", { favorites: ["q-5"], used: [], hideRecent: false });
    blobs.set(ICEBREAKER_GAMES_STORE_KEY, {
      drawWords: [{ id: "dw_1", text: "Cloud" }],
      escapeResults: [
        {
          id: "er_1",
          chainId: "stuck-release",
          mode: "one-screen",
          players: 4,
          seconds: 700,
          hints: 2,
          right: [1, 1, 0, 1],
          answered: [1, 1, 1, 1],
          at: "2026-11-20T10:00:00.000Z",
        },
      ],
    });
    entities.rows = [BANK, QUIZ_BANK, { junk: true }];
    const s = await callMcp<{
      favourites: { id: string }[];
      pairLists: unknown[];
      drawWords: { count: number };
      escapeResults: { locksOpened: number; day: string }[];
    }>("list_state");
    expect(s.favourites.map((f) => f.id)).toEqual(["q-5"]);
    expect(s.pairLists).toHaveLength(1);
    expect(s.drawWords.count).toBe(1);
    expect(s.escapeResults).toEqual([
      expect.objectContaining({ locksOpened: 3, players: 4, day: "2026-11-20" }),
    ]);
  });
});

describe("suggest", () => {
  type Out = {
    activities: { id: string; game?: string; path: string; favourite: boolean }[];
    matching: number;
    hiddenRecent: number;
  };

  it("names up to five that fit, favourites first, with links that open a setup", async () => {
    useIcebreakerSettings.setState({ favorites: ["q-5"], used: [], hideRecent: false });
    const s = await call<Out>("suggest", { people: 6, maxMinutes: 10, category: "question" });
    expect(s.activities.length).toBeLessThanOrEqual(5);
    expect(s.activities[0]).toMatchObject({
      id: "q-5",
      favourite: true,
      game: "rather",
      path: "/icebreaker?play=rather",
    });
    const plain = s.activities.find((a) => !a.game)!;
    expect(plain.path).toBe(`/icebreaker?activity=${plain.id}`);
  });

  it("keeps to the playable ones when asked, and hides the recent ones as the page does", async () => {
    useIcebreakerSettings.setState({
      favorites: [],
      used: [{ id: "u1", icebreakerId: "q-1", usedAt: ago(1), minutes: 10 }],
      hideRecent: true,
    });
    const s = await call<Out>("suggest", { playableOnly: true });
    // All six play here; Two Truths was used yesterday and the page hides it.
    expect(s.activities.map((a) => a.id)).toEqual(["q-5", "q-11", "g-3", "g-11", "ag-6"]);
    expect(s.activities.map((a) => a.game)).toEqual([
      "rather",
      "spectrum",
      "draw",
      "escape",
      "bingo",
    ]);
    expect(s.hiddenRecent).toBe(1);
  });
});

describe("add_lines", () => {
  it("adds line-ups to the tool store, reporting what it skipped", async () => {
    useIcebreakerGames.setState({
      ...GAMES_INITIAL,
      lineups: [{ id: "lu_1", a: "Tea", b: "Coffee" }],
    });
    const out = await call("add_lines", {
      list: "lineup",
      lines: [
        { a: "Cats", b: "Dogs" },
        { a: "coffee", b: "TEA" },
      ],
    });
    expect(out).toEqual({
      added: 1,
      skipped: [{ line: "coffee / TEA", why: "already in the list" }],
      list: "lineup",
    });
    expect(readIcebreakerGames().lineups.map((x) => x.a)).toEqual(["Tea", "Cats"]);
  });

  it("refuses honestly and writes nothing", async () => {
    expect(
      await call("add_lines", { list: "bingo", lines: ["a", "b"], listName: "Sprint" })
    ).toEqual({ added: false, reason: "A bingo list needs at least 9 words. Nothing was added." });
    useIcebreakerGames.setState({
      ...GAMES_INITIAL,
      statements: Array.from({ length: 40 }, (_, i) => ({ id: `st_${i}`, text: `S${i}.` })),
    });
    expect(await call("add_lines", { list: "statement", lines: ["New one."] })).toEqual({
      added: false,
      reason: LIST_FULL,
    });
  });

  it("starts a bingo list with nine words and names it", async () => {
    const out = await call("add_lines", {
      list: "bingo",
      lines: "abcdefghi".split(""),
      listName: "Sprint words",
    });
    expect(out).toMatchObject({ added: 9, list: "bingo", bingoList: "Sprint words" });
  });

  it("writes the synced copy over MCP with the same planner, and says when it's too big", async () => {
    blobs.set(ICEBREAKER_GAMES_STORE_KEY, { drawWords: [{ id: "dw_1", text: "Cloud" }] });
    const out = await callMcp("add_lines", { list: "draw", lines: ["cloud", "Kite"] });
    expect(out).toMatchObject({ added: 1, list: "draw" });
    const saved = blobs.get(ICEBREAKER_GAMES_STORE_KEY) as { drawWords: { text: string }[] };
    expect(saved.drawWords.map((w) => w.text)).toEqual(["Cloud", "Kite"]);
    // The whole store, with every key.
    expect(Object.keys(saved).sort()).toEqual(Object.keys(GAMES_INITIAL).sort());

    expect(await callMcp("add_lines", { list: "draw", lines: ["kite"] })).toMatchObject({
      added: false,
    });
    patch.tooLarge = true;
    expect(await callMcp("add_lines", { list: "draw", lines: ["Sun"] })).toEqual({
      added: false,
      reason:
        "The saved game lists are too big to change from here. Remove some lines on /icebreaker, then ask again.",
    });
  });
});
