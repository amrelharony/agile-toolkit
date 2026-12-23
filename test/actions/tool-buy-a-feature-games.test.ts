/**
 * tool.buy_a_feature.* — the product games' verbs.
 *
 *   1. registration: list_product_games reads; start_product_game,
 *      add_product_game_items, move_leaf and set_box write without a
 *      confirmation, each with an MCP handler, none kept from visitors;
 *      every first word reads as Amr's chat expects
 *   2. list_product_games: every game newest first, example ones marked and
 *      left out of the total, `sentTo` only for targets that still exist
 *   3. start_product_game: each kind empty, a look-back's default day and
 *      question, the page told in the browser only
 *   4. add_product_game_items: leaves, points and answers through the
 *      page's rules; every refusal named
 *   5. move_leaf and set_box, through the page's rules
 *   6. the MCP path reads and writes the user's rows
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/actions/server-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/actions/server-store")>();
  return {
    ...actual,
    serverGetEntity: vi.fn(async () => null),
    serverListEntities: vi.fn(async () => []),
    serverUpsertEntity: vi.fn(async () => {}),
  };
});

import * as serverStore from "@/lib/actions/server-store";
import { claudeNameFromId, registry } from "@/lib/actions/registry";
import { readsOnly, toolLabel } from "@/lib/agent/tool-label";
import { classifyResult } from "@/lib/agent/tool-result-text";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  BUY_A_FEATURE_ID,
  PRODUCT_GAME_KIND,
  type BuyAFeatureGame,
  type PrioritizationItem,
  type ProductGame,
} from "@/lib/stores/workspace-types";
import { dateWords } from "@/lib/actions/confirm-words";
import { HYPOTHESIS_TRACKER_ID } from "@/lib/hypotheses/model";
import { addLeaves, newProductGame, readProductGame } from "@/lib/buy-a-feature/product-games";
import { onProductGameStarted } from "@/lib/buy-a-feature/live";
import { buildProductGameExample } from "@/app/(tools)/buy-a-feature/games/example";
import { todayLocalISO } from "@/lib/utils/formatters";

import "@/lib/actions/tools/buy-a-feature";

const ctx = () => ({ userId: "u", source: "agent" as const, squadProfileIds: [] as string[] });
const ws = () => useWorkspaceStore.getState();
const run = async <T>(name: string, params: Record<string, unknown> = {}) =>
  (await registry.get(`tool.buy_a_feature.${name}`)!.handler(params, ctx())) as T;
const runMcp = async <T>(name: string, params: Record<string, unknown> = {}) =>
  (await registry.get(`tool.buy_a_feature.${name}`)!.mcpHandler!(params, ctx())) as T;

const NOW = "2026-11-20T09:00:00.000Z";
const game = (id: string) => readProductGame((ws().productGames ?? []).find((g) => g.id === id));
const put = (g: ProductGame) => ws().upsertProductGame(g);
const games = () => ws().productGames ?? [];

const NAMES = ["start_product_game", "add_product_game_items", "move_leaf", "set_box"];

beforeEach(() => {
  useWorkspaceStore.setState({
    productGames: [],
    stories: [],
    hypothesisTrackers: [],
    epicRoadmaps: [],
  });
  vi.mocked(serverStore.serverGetEntity).mockReset().mockResolvedValue(null);
  vi.mocked(serverStore.serverListEntities).mockReset().mockResolvedValue([]);
  vi.mocked(serverStore.serverUpsertEntity)
    .mockReset()
    .mockResolvedValue(undefined as never);
});

describe("registration", () => {
  it("reads with list_product_games and writes with the other four, none asking first", () => {
    const list = registry.get("tool.buy_a_feature.list_product_games");
    expect(list?.category).toBe("read");
    expect(list?.mcpHandler).toBeTypeOf("function");
    for (const name of NAMES) {
      const a = registry.get(`tool.buy_a_feature.${name}`);
      expect(a?.category, name).toBe("write");
      expect(a?.requiresConfirmation, name).toBe(false);
      expect(a?.mcpHandler, name).toBeTypeOf("function");
      // The visitor's own data: the flag keeps its default.
      expect(a?.visitor, name).toBeUndefined();
    }
  });

  it("a refusal reads as one in Amr's chat, a partial add doesn't", async () => {
    const failed = (value: unknown) =>
      classifyResult({ content: JSON.stringify(value), is_error: false });
    const refused = await run("add_product_game_items", { gameId: "nope", items: [{ text: "x" }] });
    expect(failed(refused)).toBe(failed({ added: false, reason: "x" }));
    expect(failed(refused)).not.toBe(failed({ added: 2, skipped: 0 }));
    expect(failed(await run("move_leaf", { gameId: "nope", leafId: "l", ring: "near" }))).toBe(
      failed(refused)
    );
    expect(failed(await run("set_box", { gameId: "nope", box: { team: "T", name: "" } }))).toBe(
      failed(refused)
    );
  });

  it("each verb's first word reads as Amr's chat expects (a read, or a change)", () => {
    const reads = (name: string) =>
      readsOnly(toolLabel(claudeNameFromId(`tool.buy_a_feature.${name}`)));
    expect(reads("list_product_games")).toBe(true);
    for (const name of NAMES) expect(reads(name), name).toBe(false);
  });
});

describe("list_product_games", () => {
  it("lists every game newest first, marks the example and leaves it out of the total", async () => {
    put(newProductGame("tree", { id: "pgame_old", title: "Old", now: "2026-01-01T00:00:00.000Z" }));
    put(buildProductGameExample("box", NOW));
    put({ id: "bad", kind: "speedboat" } as unknown as ProductGame);
    const out = await run<{
      total: number;
      games: { id: string; example: boolean; kindName: string; boxes: unknown[] }[];
    }>("list_product_games");
    expect(out.total).toBe(1);
    expect(out.games.map((g) => [g.id, g.example, g.kindName])).toEqual([
      ["example-pgame-box", true, "Design the box"],
      ["pgame_old", false, "Feature tree"],
    ]);
    expect(out.games[0].boxes[0]).toMatchObject({
      number: 1,
      team: "Blue table",
      name: "Tap & Go",
    });
  });

  it("names a leaf's ring and branch, and lists a send only while its target exists", async () => {
    const t = buildProductGameExample("tree", NOW);
    const live = {
      ...t,
      id: "pgame_t",
      leaves: (t.leaves ?? []).map((l) =>
        l.text === "Pay with a saved card"
          ? { ...l, sentTo: [{ route: "backlog-story" as const, targetId: "st1", at: NOW }] }
          : l.text === "Choose a delivery slot"
            ? { ...l, sentTo: [{ route: "backlog-story" as const, targetId: "gone", at: NOW }] }
            : l
      ),
    };
    put(live);
    useWorkspaceStore.setState({
      stories: [{ id: "st1", title: "x", status: "backlog" }] as never,
    });
    const out = await run<{
      games: {
        items: { text: string; ring: string | null; branch: string | null; sentTo: string[] }[];
      }[];
    }>("list_product_games");
    const items = out.games[0].items;
    expect(items.find((i) => i.text === "Pay with a saved card")).toMatchObject({
      ring: "near",
      branch: "Payments",
      sentTo: ["backlog-story"],
    });
    expect(items.find((i) => i.text === "Choose a delivery slot")?.sentTo).toEqual([]);
    expect(items.find((i) => i.text === "Live chat with a person")).toMatchObject({
      ring: null,
      branch: null,
    });
  });

  it("lists a look-back's themes with their live sends", async () => {
    const f = buildProductGameExample("future", NOW);
    put({
      ...f,
      id: "pgame_f",
      themes: (f.themes ?? []).map((t, i) =>
        i === 0 ? { ...t, sentTo: [{ route: "hypothesis" as const, targetId: "h1", at: NOW }] } : t
      ),
    } as ProductGame);
    useWorkspaceStore.setState({
      hypothesisTrackers: [{ id: HYPOTHESIS_TRACKER_ID, hypotheses: [{ id: "h1" }] }] as never,
    });
    const out = await run<{ games: { themes: { name: string; sentTo: string[] }[] }[] }>(
      "list_product_games"
    );
    expect(out.games[0].themes.map((t) => t.sentTo)).toEqual([["hypothesis"], [], []]);
  });
});

describe("start_product_game", () => {
  it("starts each kind open and empty, and tells the page in the browser", async () => {
    const heard: string[] = [];
    const stop = onProductGameStarted((id) => heard.push(id));
    const r = await run<{ started: boolean; gameId: string }>("start_product_game", {
      kind: "tree",
      title: "Checkout app",
    });
    stop();
    expect(r.started).toBe(true);
    expect(heard).toEqual([r.gameId]);
    expect(game(r.gameId)).toMatchObject({
      kind: "tree",
      title: "Checkout app",
      status: "open",
      leaves: [],
    });
  });

  it("gives a look-back a day a year on and the template's question unless told", async () => {
    const r = await run<{ gameId: string }>("start_product_game", {
      kind: "future",
      title: "Checkout app",
      date: "2099-06-01",
    });
    expect(game(r.gameId)).toMatchObject({
      date: "2099-06-01",
      question: "It's 1 June 2099. Checkout app has been out a while. What has it done for you?",
    });
    const own = await run<{ gameId: string }>("start_product_game", {
      kind: "future",
      title: "App",
      question: "What changed?",
    });
    expect(game(own.gameId)?.question).toBe("What changed?");
    expect(game(own.gameId)?.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("refuses a look-back's day that isn't on the calendar or isn't after today, starting nothing", async () => {
    const failed = (value: unknown) =>
      classifyResult({ content: JSON.stringify(value), is_error: false });
    const today = todayLocalISO();
    for (const [date, reason] of [
      ["2099-02-30", "2099-02-30 isn't a day on the calendar. Use YYYY-MM-DD."],
      ["2020-01-01", "Pick a day after today."],
      [today, "Pick a day after today."],
    ]) {
      const r = await run("start_product_game", { kind: "future", title: "App", date });
      expect(r, date).toEqual({ started: false, reason });
      expect(failed(r)).toBe(failed({ added: false, reason: "x" }));
    }
    // Over MCP too, where the day is the earliest anywhere.
    expect(
      await runMcp("start_product_game", { kind: "future", title: "App", date: "2020-01-01" })
    ).toEqual({ started: false, reason: "Pick a day after today." });
    expect(games()).toEqual([]);
    expect(serverStore.serverUpsertEntity).not.toHaveBeenCalled();
    // A tree or a box game takes no day, so none is checked.
    const tree = await run<{ started: boolean }>("start_product_game", {
      kind: "tree",
      title: "App",
      date: "2020-01-01",
    });
    expect(tree.started).toBe(true);
  });
});

describe("add_product_game_items", () => {
  const tree = () => {
    const g = newProductGame("tree", { id: "pgame_t", title: "App", now: NOW });
    put({ ...g, branches: [{ id: "br-pay", label: "Payments" }] });
  };

  it("adds leaves on a ring and branch, or to Not placed yet, without repeats", async () => {
    tree();
    const r = await run("add_product_game_items", {
      gameId: "pgame_t",
      items: [
        { text: "Saved cards", ring: "near", branch: "payments" },
        { text: "Drones" },
        { text: "saved cards" },
      ],
    });
    expect(r).toEqual({ added: 2, skipped: 1 });
    expect((game("pgame_t")?.leaves ?? []).map((l) => [l.text, l.col, l.row])).toEqual([
      ["Saved cards", "near", "br-pay"],
      ["Drones", null, null],
    ]);
  });

  it("names every refusal: not found, example, finished, wrong kind, full", async () => {
    tree();
    put(buildProductGameExample("future", NOW));
    put({
      ...newProductGame("box", { id: "pgame_done", title: "B", now: NOW }),
      status: "finished",
    });
    const items = [{ text: "x" }];
    expect(await run("add_product_game_items", { gameId: "nope", items })).toMatchObject({
      added: false,
      reason: "not_found",
    });
    expect(
      await run("add_product_game_items", { gameId: "example-pgame-future", items })
    ).toMatchObject({ reason: "example" });
    expect(await run("add_product_game_items", { gameId: "pgame_done", items })).toMatchObject({
      reason: "finished",
    });
    expect(
      await run("add_product_game_items", { gameId: "pgame_t", items: [{ text: "x", box: "b1" }] })
    ).toMatchObject({ added: false, reason: "wrong_kind" });
    expect(
      await run("add_product_game_items", {
        gameId: "pgame_t",
        items: [{ text: "x", ring: "near", branch: "Moon" }],
      })
    ).toMatchObject({ added: false, reason: "not_found" });
    // A tree with no branches doesn't drop a named one and answer success.
    put(newProductGame("tree", { id: "pgame_bare", title: "Bare", now: NOW }));
    expect(
      await run("add_product_game_items", {
        gameId: "pgame_bare",
        items: [{ text: "Saved cards", ring: "near", branch: "Payments" }],
      })
    ).toMatchObject({ added: false, reason: "not_found" });
    expect(game("pgame_bare")?.leaves).toEqual([]);
    const full = addLeaves(
      game("pgame_t") as ProductGame,
      Array.from({ length: 120 }, (_, i) => `Idea ${i}`)
    ).game;
    put(full);
    expect(await run("add_product_game_items", { gameId: "pgame_t", items })).toMatchObject({
      added: false,
      reason: "full",
    });
  });

  it("adds points to a box's front or back, within the side's room", async () => {
    put(newProductGame("box", { id: "pgame_b", title: "App", now: NOW }));
    expect(
      await run("set_box", { gameId: "pgame_b", box: { team: "Blue", name: "Tap & Go" } })
    ).toMatchObject({ set: true });
    // One box: the box may be left out.
    const r = await run("add_product_game_items", {
      gameId: "pgame_b",
      items: [{ text: "Pay in one tap" }, { text: "Receipts by email", side: "back" }],
    });
    expect(r).toEqual({ added: 2, skipped: 0 });
    const box = (game("pgame_b")?.boxes ?? [])[0];
    expect(box.sections.front.map((p) => p.text)).toEqual(["Pay in one tap"]);
    expect(box.sections.back.map((p) => p.text)).toEqual(["Receipts by email"]);
    const many = Array.from({ length: 6 }, (_, i) => ({ text: `Point ${i}`, box: box.id }));
    expect(await run("add_product_game_items", { gameId: "pgame_b", items: many })).toMatchObject({
      added: 4,
      reason: "full",
    });
  });

  it("adds a look-back's answers, text only", async () => {
    put(newProductGame("future", { id: "pgame_f", title: "App", date: "2027-01-01", now: NOW }));
    expect(
      await run("add_product_game_items", {
        gameId: "pgame_f",
        items: [{ text: "Fast" }, { text: "Fast" }],
      })
    ).toEqual({ added: 1, skipped: 1 });
    expect(
      await run("add_product_game_items", {
        gameId: "pgame_f",
        items: [{ text: "x", ring: "near" }],
      })
    ).toMatchObject({ reason: "wrong_kind" });
  });
});

describe("move_leaf and set_box", () => {
  it("moves a leaf off the tree, keeping the ring it was on", async () => {
    const g = addLeaves(
      newProductGame("tree", { id: "pgame_t", title: "App", now: NOW }),
      ["Fax"],
      {
        makeId: () => "l1",
        ring: "later",
      }
    ).game;
    put(g);
    expect(await run("move_leaf", { gameId: "pgame_t", leafId: "l1", ring: "off" })).toEqual({
      moved: true,
      from: { ring: "later", branch: null },
      to: { ring: "off", branch: null },
    });
    expect((game("pgame_t")?.leaves ?? [])[0]).toMatchObject({ col: "off", wasRing: "later" });
    expect(await run("move_leaf", { gameId: "pgame_t", leafId: "nope", ring: "near" })).toEqual({
      moved: false,
      reason: "not_found",
    });
    // No branches on this tree: a named one is refused, and the leaf stays.
    expect(
      await run("move_leaf", { gameId: "pgame_t", leafId: "l1", ring: "near", branch: "Payments" })
    ).toEqual({ moved: false, reason: "There's no branch “Payments” on this tree." });
    expect((game("pgame_t")?.leaves ?? [])[0]).toMatchObject({ col: "off" });
    put(newProductGame("box", { id: "pgame_b", title: "B", now: NOW }));
    expect(await run("move_leaf", { gameId: "pgame_b", leafId: "l1", ring: "near" })).toEqual({
      moved: false,
      reason: "wrong_kind",
    });
  });

  it("adds a team's box, changes it, and refuses a ninth or a repeated team", async () => {
    put(newProductGame("box", { id: "pgame_b", title: "App", now: NOW }));
    const first = await run<{ set: boolean; boxId: string }>("set_box", {
      gameId: "pgame_b",
      box: { team: "Blue", name: "Tap & Go", picture: "A big green button" },
    });
    expect(first.set).toBe(true);
    expect(
      await run("set_box", {
        gameId: "pgame_b",
        box: { id: first.boxId, team: "Blue", name: "Tap" },
      })
    ).toEqual({ set: true, boxId: first.boxId });
    expect((game("pgame_b")?.boxes ?? [])[0].sections).toMatchObject({
      name: [{ text: "Tap" }],
      picture: [{ text: "A big green button" }],
    });
    expect(await run("set_box", { gameId: "pgame_b", box: { team: "blue", name: "" } })).toEqual({
      set: false,
      reason: "“Blue” has a box already.",
    });
    for (let i = 0; i < 7; i++) {
      await run("set_box", { gameId: "pgame_b", box: { team: `Team ${i}`, name: "" } });
    }
    expect(await run("set_box", { gameId: "pgame_b", box: { team: "Late", name: "" } })).toEqual({
      set: false,
      reason: "full",
    });
  });
});

describe("confirm cards", () => {
  const detail = async (name: string, p: Record<string, unknown>) => {
    const action = registry.get(`tool.buy_a_feature.${name}`)!;
    return action.confirmDetail!(action.paramsSchema.parse(p) as never);
  };

  it("add_product_game_items names the game and quotes what goes in, null when it would refuse", async () => {
    const tree = newProductGame("tree", { id: "pgame_t", title: "App", now: NOW });
    put({ ...tree, branches: [{ id: "br-pay", label: "Payments" }] });
    expect(
      await detail("add_product_game_items", {
        gameId: "pgame_t",
        items: [
          { text: "Saved cards", ring: "near", branch: "payments" },
          { text: "Drones" },
          { text: "saved cards" },
        ],
      })
    ).toBe("Feature tree: “App” · Leaves: “Saved cards”, “Drones”");
    // The card reads the plan only: nothing is written.
    expect(game("pgame_t")?.leaves).toEqual([]);

    put(newProductGame("box", { id: "pgame_b", title: "Wallet", now: NOW }));
    await run("set_box", { gameId: "pgame_b", box: { team: "Blue", name: "Tap & Go" } });
    expect(
      await detail("add_product_game_items", {
        gameId: "pgame_b",
        items: [
          { text: "Pay in one tap" },
          { text: "Receipts by email", side: "back" },
          { text: "No queues" },
        ],
      })
    ).toBe("Design the box: “Wallet” · Points: “Pay in one tap”, “Receipts by email” and 1 more");

    put(
      newProductGame("future", { id: "pgame_f", title: "Next year", date: "2027-01-01", now: NOW })
    );
    await run("add_product_game_items", { gameId: "pgame_f", items: [{ text: "Fast" }] });
    expect(
      await detail("add_product_game_items", { gameId: "pgame_f", items: [{ text: "fast" }] })
    ).toBe("Future look-back: “Next year” · Nothing new to add");

    // Refusals: not found, example, finished, wrong kind, no such branch.
    put(buildProductGameExample("future", NOW));
    put({
      ...newProductGame("box", { id: "pgame_done", title: "B", now: NOW }),
      status: "finished",
    });
    const items = [{ text: "x" }];
    expect(await detail("add_product_game_items", { gameId: "nope", items })).toBeNull();
    expect(
      await detail("add_product_game_items", { gameId: "example-pgame-future", items })
    ).toBeNull();
    expect(await detail("add_product_game_items", { gameId: "pgame_done", items })).toBeNull();
    expect(
      await detail("add_product_game_items", {
        gameId: "pgame_t",
        items: [{ text: "x", box: "b1" }],
      })
    ).toBeNull();
    expect(
      await detail("add_product_game_items", {
        gameId: "pgame_t",
        items: [{ text: "x", ring: "near", branch: "Moon" }],
      })
    ).toBeNull();
  });

  it("move_leaf names the leaf, the ring as the board labels it and the branch by its label", async () => {
    const tree = newProductGame("tree", { id: "pgame_t", title: "App", now: NOW });
    const g = addLeaves(
      {
        ...tree,
        branches: [
          { id: "br-pay", label: "Payments" },
          { id: "br-ship", label: "Shipping" },
        ],
      },
      ["Fax"],
      { makeId: () => "l1", ring: "later" }
    ).game;
    put(g);
    expect(
      await detail("move_leaf", {
        gameId: "pgame_t",
        leafId: "l1",
        ring: "near",
        branch: "br-ship",
      })
    ).toBe("Leaf: “Fax” · Ring: Near · Branch: “Shipping”");
    expect(await detail("move_leaf", { gameId: "pgame_t", leafId: "l1", ring: "off" })).toBe(
      "Leaf: “Fax” · Ring: Taken off · Branch: “Payments”"
    );
    expect(await detail("move_leaf", { gameId: "pgame_t", leafId: "l1", ring: null })).toBe(
      "Leaf: “Fax” · Not placed yet"
    );
    // The card reads the plan only: the leaf stays where it was.
    expect((game("pgame_t")?.leaves ?? [])[0]).toMatchObject({ col: "later", row: "br-pay" });

    // Refusals: no such game or leaf, no such branch, not a tree.
    expect(await detail("move_leaf", { gameId: "nope", leafId: "l1", ring: "near" })).toBeNull();
    expect(
      await detail("move_leaf", { gameId: "pgame_t", leafId: "nope", ring: "near" })
    ).toBeNull();
    expect(
      await detail("move_leaf", { gameId: "pgame_t", leafId: "l1", ring: "near", branch: "Moon" })
    ).toBeNull();
    put(newProductGame("box", { id: "pgame_b", title: "B", now: NOW }));
    expect(await detail("move_leaf", { gameId: "pgame_b", leafId: "l1", ring: "near" })).toBeNull();
  });

  it("record_round names the round, the players and the features it funds, null when it would refuse", async () => {
    const feature = (id: string, title: string, price: number, raised = 0): PrioritizationItem => ({
      id,
      framework: "buy-feature",
      title,
      score: raised,
      fields: { price, raised },
      status: "open",
      updatedAt: "2026-10-01T09:00:00.000Z",
    });
    const rows = [
      feature("a", "Search", 60),
      feature("b", "Exports", 40, 10),
      feature("c", "SSO", 120),
    ];
    const buyGame: BuyAFeatureGame = {
      id: BUY_A_FEATURE_ID,
      players: 5,
      budgetPerPlayer: 30,
      updatedAt: "2026-10-01T09:00:00.000Z",
    };
    useWorkspaceStore.setState({ prioritizations: [], buyAFeatureGames: [], allocationRounds: [] });
    // No game set yet: the round can't run.
    expect(await detail("record_round", { totals: { a: 70 }, players: 5 })).toBeNull();
    useWorkspaceStore.setState({ prioritizations: rows, buyAFeatureGames: [buyGame] });
    const totals = { a: 70, b: 34, c: 28 };
    expect(await detail("record_round", { totals, players: 5 })).toBe(
      "Round 1 · Players: 5 · Funds: “Search”, “Exports”"
    );
    expect(await detail("record_round", { totals, players: 5, date: "2026-11-02" })).toBe(
      `Round 1, ${dateWords("2026-11-02")} · Players: 5 · Funds: “Search”, “Exports”`
    );
    expect(await detail("record_round", { totals: { a: 10, b: 5, c: 5 }, players: 5 })).toBe(
      "Round 1 · Players: 5 · No feature funded yet"
    );
    // The card reads the plan only: nothing is saved.
    expect(useWorkspaceStore.getState().allocationRounds).toEqual([]);
    // Refusals: an id not in the round, totals no 5 people could give, a day ahead.
    expect(await detail("record_round", { totals: { a: 70, zz: 5 }, players: 5 })).toBeNull();
    expect(await detail("record_round", { totals: { a: 141, b: 0, c: 0 }, players: 5 })).toBeNull();
    expect(await detail("record_round", { totals, players: 5, date: "2099-01-01" })).toBeNull();
  });
});

describe("over MCP", () => {
  it("reads and writes the user's rows", async () => {
    const tree = newProductGame("tree", { id: "pgame_t", title: "App", now: NOW });
    vi.mocked(serverStore.serverListEntities).mockImplementation(async (_u, kind) =>
      kind === PRODUCT_GAME_KIND ? ([tree] as never) : []
    );
    vi.mocked(serverStore.serverGetEntity).mockImplementation(async (_u, kind, id) =>
      kind === PRODUCT_GAME_KIND && id === "pgame_t" ? (tree as never) : null
    );
    const out = await runMcp<{ total: number }>("list_product_games");
    expect(out.total).toBe(1);
    const r = await runMcp("add_product_game_items", {
      gameId: "pgame_t",
      items: [{ text: "Saved cards", ring: "near" }],
    });
    expect(r).toEqual({ added: 1, skipped: 0 });
    const written = vi.mocked(serverStore.serverUpsertEntity).mock.calls.at(-1);
    expect(written?.[1]).toBe(PRODUCT_GAME_KIND);
    expect((written?.[2] as ProductGame).leaves?.[0]).toMatchObject({
      text: "Saved cards",
      col: "near",
    });
    const heard: string[] = [];
    const stop = onProductGameStarted((id) => heard.push(id));
    const started = await runMcp<{ started: boolean }>("start_product_game", {
      kind: "box",
      title: "B",
    });
    stop();
    expect(started.started).toBe(true);
    // Nothing listens over MCP: the row arrives by sync.
    expect(heard).toEqual([]);
  });
});
