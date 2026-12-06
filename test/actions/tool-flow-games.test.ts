/**
 * tool.flow_games.* action coverage.
 *
 *   1. registration: list_state and compare_batches read; start_run and
 *      record_round write without a confirmation, each with an MCP
 *      handler, none kept from visitors, and each write's description says
 *      what an open page with unsaved changes does
 *   2. the browser path: a game started open on the page, rounds of each
 *      built game recorded as the page checks them, and every refusal
 *   3. compare_batches worked out with no store
 *   4. the MCP path: the user's synced row patched through the store's own
 *      normaliser, a refusal writing nothing, and list_state's sentTo
 *      dropping a target that was deleted (in the browser and over MCP)
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const blob = vi.hoisted(() => ({ row: null as unknown, writes: [] as unknown[] }));
vi.mock("@/lib/actions/server-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/actions/server-store")>();
  return {
    ...actual,
    serverGetEntity: vi.fn(async () => null),
    serverListEntities: vi.fn(async () => []),
    serverUpsertEntity: vi.fn(async () => {}),
    serverGetUserStateBlob: vi.fn(async () => blob.row),
    serverPatchUserStateBlob: vi.fn(
      async (_u: string, _k: string, mutate: (cur: unknown) => unknown) => {
        const next = mutate(blob.row);
        if (next === null) return { written: false, reason: "unchanged" };
        blob.row = next;
        blob.writes.push(next);
        return { written: true, payload: next };
      }
    ),
  };
});

import * as serverStore from "@/lib/actions/server-store";
import { registry } from "@/lib/actions/registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { RetroBoard } from "@/lib/stores/workspace-types";
import { buildExample } from "@/app/(tools)/flow-games/example";
import { EXAMPLE_RUN, FINISHED_RUN, NOT_BUILT, NO_RUN, RUNS_FULL } from "@/lib/flow-games/model";
import {
  FLOW_GAMES_INITIAL,
  FLOW_GAMES_STORE_KEY,
  normalizeFlowGamesState,
  type FlowGameRun,
  type FlowGamesState,
} from "@/lib/flow-games/state";
import { flowGamesState, hydrateFlowGames, useFlowGames } from "@/lib/flow-games/store";
import { WA_ID } from "@/lib/working-agreement/model";

import "@/lib/actions/tools/flow-games";

const ctx = () => ({
  userId: "test-user",
  source: "agent" as const,
  squadProfileIds: [] as string[],
});
const run = async <T>(id: string, params: Record<string, unknown> = {}) =>
  (await registry.get(id)!.handler(params, ctx())) as T;
const runMcp = async <T>(id: string, params: Record<string, unknown> = {}) =>
  (await registry.get(id)!.mcpHandler!(params, ctx())) as T;

const NOW = "2026-12-01T09:00:00.000Z";
const id = (k: number) => `fg_${String(k).padStart(8, "0")}`;

const ballRun = (k: number, over: Partial<FlowGameRun> = {}): FlowGameRun =>
  ({
    id: id(k),
    game: "ball-point",
    title: `Ball ${k}`,
    players: [],
    createdAt: new Date(Date.parse(NOW) + k * 60_000).toISOString(),
    updatedAt: NOW,
    play: { rounds: [] },
    ...over,
  }) as FlowGameRun;
const seed = (state: Partial<FlowGamesState>) =>
  useFlowGames.setState({ ...FLOW_GAMES_INITIAL, ...state } as FlowGamesState);

type Started = { started: true; id: string; path: string } | { started: false; reason: string };
type Recorded = { recorded: true; round: number } | { recorded: false; reason: string };

beforeEach(async () => {
  blob.row = null;
  blob.writes = [];
  await hydrateFlowGames();
  useFlowGames.setState({ ...FLOW_GAMES_INITIAL });
  useWorkspaceStore.setState({ retroBoards: [], workingAgreements: [] });
  vi.mocked(serverStore.serverGetEntity).mockReset().mockResolvedValue(null);
  vi.mocked(serverStore.serverListEntities).mockReset().mockResolvedValue([]);
});

describe("tool.flow_games: registration", () => {
  it("reads with list_state and compare_batches and writes with start_run and record_round", () => {
    for (const name of ["list_state", "compare_batches"]) {
      expect(registry.get(`tool.flow_games.${name}`)?.category, name).toBe("read");
    }
    for (const name of ["start_run", "record_round"]) {
      const action = registry.get(`tool.flow_games.${name}`);
      expect(action?.category, name).toBe("write");
      expect(action?.requiresConfirmation, name).toBe(false);
      expect(action?.mcpHandler, name).toBeTypeOf("function");
      expect(action?.visitor, name).not.toBe(false);
      expect(action?.description, name).toContain("a page open with a change not yet saved");
    }
  });
});

describe("tool.flow_games: in the browser", () => {
  it("starts a game open on the page, with Player seats when nobody was named", async () => {
    const r = await run<Started>("tool.flow_games.start_run", { game: "dots" });
    expect(r.started).toBe(true);
    if (!r.started) return;
    expect(r.id).toMatch(/^fg_[A-Za-z0-9_-]{8}$/);
    expect(r.path).toBe(`/flow-games?run=${r.id}`);
    const s = flowGamesState();
    expect(s.activeRunId).toBe(r.id);
    expect(s.runs[0]).toMatchObject({
      game: "dots",
      players: ["Player 1", "Player 2", "Player 3", "Player 4"],
    });
    const named = await run<Started>("tool.flow_games.start_run", {
      game: "penny",
      title: "Kick-off",
      players: ["Ana", "Ben"],
    });
    expect(named.started && flowGamesState().runs[0]).toMatchObject({
      title: "Kick-off",
      players: ["Ana", "Ben"],
    });
  });

  it("refuses a game not built yet and a 13th game", async () => {
    expect(await run<Started>("tool.flow_games.start_run", { game: "featureban" })).toEqual({
      started: false,
      reason: NOT_BUILT,
    });
    seed({ runs: Array.from({ length: 12 }, (_, k) => ballRun(k + 1)) });
    expect(await run<Started>("tool.flow_games.start_run", { game: "ball-point" })).toEqual({
      started: false,
      reason: RUNS_FULL,
    });
  });

  it("records a round of each built game, as the page checks it", async () => {
    seed({
      runs: [
        ballRun(1),
        ballRun(2, { game: "dots", play: { rounds: [] } } as Partial<FlowGameRun>),
        ballRun(3, {
          game: "penny",
          players: ["Ana", "Ben"],
          play: { coins: 20, flipSeconds: [2, 2], batches: [20, 5, 1], real: [], simulated: false },
        } as Partial<FlowGameRun>),
      ],
    });
    expect(
      await run<Recorded>("tool.flow_games.record_round", {
        runId: id(1),
        estimate: 20,
        actual: 14,
      })
    ).toEqual({ recorded: true, round: 1 });
    expect(
      await run<Recorded>("tool.flow_games.record_round", {
        runId: id(2),
        rule: "pull",
        wip: 2,
        done: 7,
        inProgress: 3,
        rejected: 0,
        note: "Smooth",
      })
    ).toEqual({ recorded: true, round: 1 });
    expect(
      await run<Recorded>("tool.flow_games.record_round", {
        runId: id(3),
        batch: 1,
        firstOutSeconds: 9,
        allDoneSeconds: 41,
      })
    ).toEqual({ recorded: true, round: 3 });
    const runs = flowGamesState().runs;
    const dots = runs.find((r) => r.id === id(2))!;
    expect(dots.game === "dots" && dots.play.rounds[0]).toEqual({
      n: 1,
      rule: "pull",
      wip: 2,
      minutes: 3,
      done: 7,
      inProgress: 3,
      rejected: 0,
      note: "Smooth",
    });
  });

  it("refuses an unknown, example or finished game, the wrong numbers and a full game", async () => {
    seed({
      runs: [
        ballRun(1, { finishedAt: NOW }),
        ballRun(2, { game: "dots", play: { rounds: [] } } as Partial<FlowGameRun>),
        ballRun(3, {
          play: { rounds: Array.from({ length: 10 }, (_, i) => ({ n: i + 1, actual: 3 })) },
        } as Partial<FlowGameRun>),
        ...buildExample(new Date(NOW)),
      ],
    });
    const rec = (p: Record<string, unknown>) => run<Recorded>("tool.flow_games.record_round", p);
    expect(await rec({ runId: "fg_nothere", actual: 3 })).toEqual({
      recorded: false,
      reason: NO_RUN,
    });
    expect(await rec({ runId: "example-fg-ball", actual: 3 })).toEqual({
      recorded: false,
      reason: EXAMPLE_RUN,
    });
    expect(await rec({ runId: id(1), actual: 3 })).toEqual({
      recorded: false,
      reason: FINISHED_RUN,
    });
    expect(await rec({ runId: id(2), actual: 3 })).toMatchObject({
      recorded: false,
      reason: expect.stringMatching(/^That game is a Dot game/),
    });
    expect(await rec({ runId: id(2), rule: "single" })).toMatchObject({
      recorded: false,
      reason: expect.stringMatching(/Count the notes done/),
    });
    expect(await rec({ runId: id(3), actual: 3 })).toEqual({
      recorded: false,
      reason:
        "This game has its 10 rounds. Finish it to debrief, then Play again to play once more.",
    });
    expect(await rec({ runId: id(3) })).toMatchObject({ recorded: false });
  });

  it("lists every game with its rounds, takeaway and debrief", async () => {
    seed({ runs: buildExample(new Date(NOW)), activeRunId: "example-fg-ball" });
    const out = await run<{
      activeRunId: string;
      ownGames: number;
      runs: {
        id: string;
        example: boolean;
        gameName: string;
        takeaway: string | null;
        roundCount: number;
      }[];
    }>("tool.flow_games.list_state");
    expect(out.activeRunId).toBe("example-fg-ball");
    expect(out.ownGames).toBe(0);
    expect(out.runs.map((r) => [r.id, r.example, r.gameName, r.roundCount])).toEqual([
      ["example-fg-penny", true, "Penny game", 2],
      ["example-fg-ball", true, "Ball pass", 5],
    ]);
    expect(out.runs[1].takeaway).toMatch(/^The best round was round 5/);
  });
});

describe("tool.flow_games.compare_batches", () => {
  it("works the penny game out for any line of stations", async () => {
    const out = await run<{
      computed: true;
      batches: { batch: number; firstOutSeconds: number; allDoneSeconds: number }[];
      takeaway: string;
    }>("tool.flow_games.compare_batches", { stations: 4, coins: 20, batches: [1, 20, 5] });
    expect(out.batches.map((b) => [b.batch, b.firstOutSeconds, b.allDoneSeconds])).toEqual([
      [20, 160, 160],
      [5, 40, 70],
      [1, 8, 46],
    ]);
    expect(out.takeaway).toMatch(
      /^With batches of 1 the first coins reached the customer after 8 s/
    );
    const slow = await runMcp<{ batches: { allDoneSeconds: number }[] }>(
      "tool.flow_games.compare_batches",
      { stations: 4, coins: 20, batches: [1], flipSeconds: [2, 2, 4, 2] }
    );
    expect(slow.batches[0].allDoneSeconds).toBe(86);
    expect(
      await run("tool.flow_games.compare_batches", {
        stations: 4,
        coins: 20,
        batches: [1],
        flipSeconds: [2, 2],
      })
    ).toMatchObject({ computed: false });
    expect(
      await run("tool.flow_games.compare_batches", { stations: 2, coins: 10, batches: [20] })
    ).toMatchObject({ computed: false, reason: "A batch can't hold more than the 10 coins." });
  });
});

describe("tool.flow_games: over MCP", () => {
  it("patches the synced row through the store's normaliser, and writes nothing on a refusal", async () => {
    const r = await runMcp<Started>("tool.flow_games.start_run", {
      game: "ball-point",
      title: "Remote",
    });
    expect(r.started).toBe(true);
    if (!r.started) return;
    expect(blob.writes).toHaveLength(1);
    expect(blob.row).toEqual(normalizeFlowGamesState(blob.row));
    expect(Object.keys(blob.row as object).sort()).toEqual(["activeRunId", "runs"]);
    expect(
      await runMcp<Recorded>("tool.flow_games.record_round", {
        runId: r.id,
        estimate: 10,
        actual: 8,
      })
    ).toEqual({ recorded: true, round: 1 });
    expect(blob.writes).toHaveLength(2);
    expect(
      await runMcp<Recorded>("tool.flow_games.record_round", { runId: "fg_nothere", actual: 8 })
    ).toEqual({ recorded: false, reason: NO_RUN });
    expect(blob.writes).toHaveLength(2);
    expect(vi.mocked(serverStore.serverPatchUserStateBlob).mock.calls[0][1]).toBe(
      FLOW_GAMES_STORE_KEY
    );
    // The browser's store is untouched by an MCP write.
    expect(flowGamesState().runs).toEqual([]);
  });

  const withSent = (): FlowGamesState => ({
    runs: [
      ballRun(1, {
        play: { rounds: [{ n: 1, actual: 4 }] },
        debrief: [
          {
            id: "fd_00000001",
            text: "What will we try?",
            sentTo: [
              { route: "retro-action", targetId: "card_live", at: NOW },
              { route: "agreement-rule", targetId: "rule_gone", at: NOW },
            ],
          },
          {
            id: "fd_00000002",
            text: "Where do we wait?",
            sentTo: [{ route: "agreement-rule", targetId: "rule_live", at: NOW }],
          },
        ],
      } as Partial<FlowGameRun>),
    ],
    activeRunId: null,
  });
  type Listed = { runs: { debrief: { id: string; sentTo: string[] }[] }[] };

  it("lists only the sends whose target is still there, over MCP", async () => {
    blob.row = withSent();
    vi.mocked(serverStore.serverListEntities).mockResolvedValue([
      { id: "retro:current", cards: [{ id: "card_live" }] },
    ] as never);
    vi.mocked(serverStore.serverGetEntity).mockResolvedValue({
      id: WA_ID,
      rules: [{ id: "rule_live", text: "Rule", category: "other", agreedBy: [], consent: [] }],
    } as never);
    const out = await runMcp<Listed>("tool.flow_games.list_state");
    expect(out.runs[0].debrief).toEqual([
      { id: "fd_00000001", text: "What will we try?", sentTo: ["retro-action"] },
      { id: "fd_00000002", text: "Where do we wait?", sentTo: ["agreement-rule"] },
    ]);
  });

  it("lists only the sends whose target is still there, in the browser", async () => {
    seed(withSent());
    useWorkspaceStore.setState({
      retroBoards: [{ id: "retro:current", cards: [] } as unknown as RetroBoard],
      workingAgreements: [
        {
          id: WA_ID,
          rules: [{ id: "rule_live", text: "Rule", category: "other", agreedBy: [], consent: [] }],
        } as never,
      ],
    });
    const out = await run<Listed>("tool.flow_games.list_state");
    expect(out.runs[0].debrief.map((l) => l.sentTo)).toEqual([[], ["agreement-rule"]]);
  });
});
