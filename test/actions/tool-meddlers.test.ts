/**
 * tool.meddlers.* action coverage.
 *
 *   1. registration: list_state reads; the rest write, each with an MCP
 *      handler, none kept from visitors
 *   2. list_state: every game with its people's labels, structures, the
 *      compare, the gaps and whether its plan is still there; examples
 *      marked and not counted
 *   3. start_game from typed labels, the roster by name or role, or
 *      placeholders
 *   4. add_structure and set_placements by label, with the ambiguous-label
 *      refusal and its candidates; add_challenge typed or drawn; rate;
 *      choose; remove_game; examples refused
 *   5. the MCP path reads and writes the user's rows
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/actions/server-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/actions/server-store")>();
  return {
    ...actual,
    serverGetEntity: vi.fn(async () => null),
    serverListEntities: vi.fn(async () => []),
    serverUpsertEntity: vi.fn(async () => {}),
    serverDeleteEntity: vi.fn(async () => {}),
  };
});

import * as serverStore from "@/lib/actions/server-store";
import { registry } from "@/lib/actions/registry";
import { CHALLENGE_DECK } from "@/lib/meddlers/deck";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { MEDDLERS_GAME_KIND, type MeddlersGame } from "@/lib/stores/workspace-types";
import { exampleId } from "@/lib/utils/example-id";

import "@/lib/actions/tools/meddlers";

const ctx = () => ({
  userId: "test-user",
  source: "agent" as const,
  squadProfileIds: [] as string[],
});
const ws = () => useWorkspaceStore.getState();
const run = async <T>(id: string, params: Record<string, unknown> = {}) =>
  (await registry.get(id)!.handler(params, ctx())) as T;
const runMcp = async <T>(id: string, params: Record<string, unknown> = {}) =>
  (await registry.get(id)!.mcpHandler!(params, ctx())) as T;

const AT = "2026-11-20T09:00:00.000Z";
const game = (over: Partial<MeddlersGame> = {}): MeddlersGame => ({
  id: "meddlers_1",
  title: "Next year's teams",
  peopleFrom: "roles",
  people: [
    { id: "person-1", label: "Developer 1" },
    { id: "person-2", label: "Developer 2" },
    { id: "person-3", label: "Tester" },
  ],
  structures: [
    {
      id: "structure-1",
      name: "Today",
      today: true,
      teams: [{ id: "team-1", name: "Payments", people: ["person-1", "person-2", "person-3"] }],
    },
  ],
  challenges: [{ id: "challenge-1", text: "A key person leaves." }],
  ratings: [],
  createdAt: AT,
  updatedAt: AT,
  ...over,
});
const stored = (id = "meddlers_1") => (ws().meddlersGames ?? []).find((g) => g.id === id);

beforeEach(() => {
  useWorkspaceStore.setState({ meddlersGames: [], teamMembers: [], reteamings: [] });
  vi.mocked(serverStore.serverGetEntity).mockReset().mockResolvedValue(null);
  vi.mocked(serverStore.serverListEntities).mockReset().mockResolvedValue([]);
  vi.mocked(serverStore.serverUpsertEntity)
    .mockReset()
    .mockResolvedValue(undefined as never);
  vi.mocked(serverStore.serverDeleteEntity)
    .mockReset()
    .mockResolvedValue(undefined as never);
});

describe("tool.meddlers: registration", () => {
  it("reads with list_state and writes with the rest, each over MCP too, none kept from visitors", () => {
    expect(registry.get("tool.meddlers.list_state")?.category).toBe("read");
    for (const name of [
      "start_game",
      "add_structure",
      "set_placements",
      "add_challenge",
      "rate",
      "choose",
      "remove_game",
    ]) {
      const action = registry.get(`tool.meddlers.${name}`);
      expect(action?.category, name).toBe("write");
      expect(action?.mcpHandler, name).toBeTypeOf("function");
      expect(action?.visitor, name).toBeUndefined();
    }
  });
});

describe("tool.meddlers.list_state", () => {
  it("lists each game with labels, structures, the compare and whether it's planned", async () => {
    useWorkspaceStore.setState({
      meddlersGames: [
        game({
          chosenId: "structure-1",
          reteamingId: "reteam_1",
          ratings: [
            { structureId: "structure-1", challengeId: "challenge-1", score: 3, source: "typed" },
          ],
        }),
        game({ id: exampleId("g"), updatedAt: "2026-11-01T00:00:00Z" }),
      ],
    });
    const out = await run<{
      total: number;
      games: {
        id: string;
        example: boolean;
        people: string[];
        structures: { teams: { people: string[] }[]; unplaced: string[] }[];
        compare: { mean: number | null }[];
        planned: boolean;
      }[];
    }>("tool.meddlers.list_state");
    expect(out.total).toBe(1);
    expect(out.games.map((g) => [g.id, g.example])).toEqual([
      ["meddlers_1", false],
      [exampleId("g"), true],
    ]);
    expect(out.games[0].people).toEqual(["Developer 1", "Developer 2", "Tester"]);
    expect(out.games[0].structures[0].teams[0].people).toEqual([
      "Developer 1",
      "Developer 2",
      "Tester",
    ]);
    expect(out.games[0].compare[0].mean).toBe(3);
    // The plan is gone (no reteaming with its id).
    expect(out.games[0].planned).toBe(false);
  });
});

describe("tool.meddlers.start_game", () => {
  it("starts from typed labels, the roster by role, or placeholders, and refuses no people", async () => {
    useWorkspaceStore.setState({
      teamMembers: [
        { id: "m1", name: "Ana", role: "Developer" },
        { id: "m2", name: "Sam", role: "Developer" },
        { id: exampleId("m3"), name: "Ex", role: "Tester" },
      ],
    });
    const typed = await run<{ created: boolean; gameId: string; people: string[] }>(
      "tool.meddlers.start_game",
      { title: "G", people: ["Ana", "ana"] }
    );
    expect(typed.people).toEqual(["Ana", "ana 2"]);
    const roles = await run<{ people: string[] }>("tool.meddlers.start_game", {
      title: "G",
      fromRoster: "roles",
    });
    expect(roles.people).toEqual(["Developer 1", "Developer 2"]);
    const placeholders = await run<{ people: string[] }>("tool.meddlers.start_game", {
      title: "G",
      placeholders: 2,
    });
    expect(placeholders.people).toEqual(["Person 1", "Person 2"]);
    expect(await run("tool.meddlers.start_game", { title: "G" })).toEqual({
      created: false,
      reason: "no_people",
    });
    expect(stored(typed.gameId)).toMatchObject({ peopleFrom: "typed", structures: [] });
  });
});

describe("tool.meddlers structures and placements", () => {
  it("adds a structure with its teams by label, and names an ambiguous label's candidates", async () => {
    useWorkspaceStore.setState({ meddlersGames: [game()] });
    expect(
      await run("tool.meddlers.add_structure", {
        gameId: "meddlers_1",
        name: "Split",
        teams: [{ name: "A", people: ["Developer"] }],
      })
    ).toEqual({
      added: false,
      reason: "ambiguous_label",
      label: "Developer",
      candidates: ["Developer 1", "Developer 2"],
    });
    expect(
      await run("tool.meddlers.add_structure", {
        gameId: "meddlers_1",
        name: "Split",
        today: true,
        teams: [],
      })
    ).toEqual({ added: false, reason: "today_taken" });
    // Each team once in a structure, ignoring case, as the page's add and rename check.
    expect(
      await run("tool.meddlers.add_structure", {
        gameId: "meddlers_1",
        name: "Split",
        teams: [{ name: "Payins" }, { name: "payins" }],
      })
    ).toEqual({
      added: false,
      reason: "invalid",
      problem: "payins is already a team in Split.",
    });
    expect(stored()!.structures).toHaveLength(1);
    const out = await run("tool.meddlers.add_structure", {
      gameId: "meddlers_1",
      name: "Split",
      teams: [
        { name: "Payins", type: "stream-aligned", people: ["developer 1", "Tester"] },
        { name: "Payouts", people: [] },
      ],
    });
    expect(out).toEqual({ added: true, structureId: "structure-2", unplaced: ["Developer 2"] });
    expect(stored()!.structures[1].teams.map((t) => [t.name, t.type, t.people])).toEqual([
      ["Payins", "stream-aligned", ["person-1", "person-3"]],
      ["Payouts", undefined, []],
    ]);
  });

  it("moves people between a structure's teams by label and team name", async () => {
    useWorkspaceStore.setState({ meddlersGames: [game()] });
    expect(
      await run("tool.meddlers.set_placements", {
        gameId: "meddlers_1",
        structureId: "structure-1",
        placements: [{ label: "Tester", team: null }],
      })
    ).toEqual({ set: true, unplaced: ["Tester"] });
    expect(
      await run("tool.meddlers.set_placements", {
        gameId: "meddlers_1",
        structureId: "structure-1",
        placements: [{ label: "Tester", team: "Nowhere" }],
      })
    ).toEqual({ set: false, reason: "unknown_team", team: "Nowhere" });
    expect(
      await run("tool.meddlers.set_placements", {
        gameId: "meddlers_1",
        structureId: "structure-9",
        placements: [{ label: "Tester", team: null }],
      })
    ).toEqual({ set: false, reason: "unknown_structure" });
  });
});

describe("tool.meddlers challenges, ratings and the choice", () => {
  it("adds a typed or drawn challenge, never one already there", async () => {
    useWorkspaceStore.setState({ meddlersGames: [game()] });
    expect(
      await run("tool.meddlers.add_challenge", {
        gameId: "meddlers_1",
        text: "a key person LEAVES.",
      })
    ).toEqual({ added: false, reason: "already_there" });
    const drawn = await run<{ added: boolean; challenge: { id: string; text: string } }>(
      "tool.meddlers.add_challenge",
      { gameId: "meddlers_1" }
    );
    expect(drawn.added).toBe(true);
    expect(CHALLENGE_DECK.map((c) => c.text)).toContain(drawn.challenge.text);
    expect(stored()!.challenges[1].deckId).toMatch(/^deck-/);
  });

  it("rates, chooses, and refuses unknown structures, challenges and examples", async () => {
    useWorkspaceStore.setState({ meddlersGames: [game(), game({ id: exampleId("g") })] });
    expect(
      await run("tool.meddlers.rate", {
        gameId: "meddlers_1",
        structureId: "structure-1",
        challengeId: "challenge-1",
        score: 4,
      })
    ).toEqual({ set: true });
    expect(stored()!.ratings).toEqual([
      { structureId: "structure-1", challengeId: "challenge-1", score: 4, source: "typed" },
    ]);
    expect(
      await run("tool.meddlers.rate", {
        gameId: "meddlers_1",
        structureId: "structure-1",
        challengeId: "challenge-9",
        score: 4,
      })
    ).toEqual({ set: false, reason: "unknown_challenge" });
    expect(
      await run("tool.meddlers.choose", { gameId: "meddlers_1", structureId: "structure-1" })
    ).toEqual({ chosen: true });
    expect(stored()!.chosenId).toBe("structure-1");
    expect(
      await run("tool.meddlers.choose", { gameId: exampleId("g"), structureId: "structure-1" })
    ).toEqual({ chosen: false, reason: "example" });
    expect(await run("tool.meddlers.remove_game", { gameId: "meddlers_1" })).toEqual({
      removed: true,
    });
    expect(await run("tool.meddlers.remove_game", { gameId: "meddlers_1" })).toEqual({
      removed: false,
      reason: "not_found",
    });
  });

  it("lets go of the plan made from the old choice when another structure is chosen", async () => {
    const two = game().structures.concat({ id: "structure-2", name: "Split", teams: [] });
    useWorkspaceStore.setState({
      meddlersGames: [game({ structures: two, chosenId: "structure-1", reteamingId: "reteam_1" })],
    });
    expect(
      await run("tool.meddlers.choose", { gameId: "meddlers_1", structureId: "structure-1" })
    ).toEqual({ chosen: true });
    expect(stored()!.reteamingId).toBe("reteam_1");
    expect(
      await run("tool.meddlers.choose", { gameId: "meddlers_1", structureId: "structure-2" })
    ).toEqual({ chosen: true });
    expect(stored()).toMatchObject({ chosenId: "structure-2" });
    expect(stored()!.reteamingId).toBeUndefined();
  });
});

describe("tool.meddlers over MCP", () => {
  it("reads the user's rows and writes them back", async () => {
    vi.mocked(serverStore.serverListEntities).mockImplementation(async (_user, kind) =>
      kind === MEDDLERS_GAME_KIND ? [game()] : []
    );
    vi.mocked(serverStore.serverGetEntity).mockImplementation(async (_user, kind, id) =>
      kind === MEDDLERS_GAME_KIND && id === "meddlers_1" ? game() : null
    );
    expect((await runMcp<{ total: number }>("tool.meddlers.list_state")).total).toBe(1);
    expect(
      await runMcp("tool.meddlers.choose", { gameId: "meddlers_1", structureId: "structure-1" })
    ).toEqual({ chosen: true });
    const [user, kind, row] = vi.mocked(serverStore.serverUpsertEntity).mock.calls[0];
    expect([user, kind, (row as MeddlersGame).chosenId]).toEqual([
      "test-user",
      MEDDLERS_GAME_KIND,
      "structure-1",
    ]);
    expect(ws().meddlersGames).toEqual([]);
  });
});
