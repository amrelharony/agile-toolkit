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
 *   5. the confirm cards of start_game, add_structure, set_placements, rate,
 *      choose and remove_game name what they change, never an id, and fall back when
 *      the verb would refuse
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

describe("tool.meddlers confirm cards", () => {
  const cardOf = (name: string) => {
    const action = registry.get(`tool.meddlers.${name}`)!;
    return (p: Record<string, unknown>) =>
      action.confirmDetail!(action.paramsSchema.parse(p) as never);
  };
  const three = () =>
    game().structures.concat(
      {
        id: "structure-2",
        name: "By product",
        teams: [
          { id: "team-2", name: "Checkout", people: [] },
          { id: "team-3", name: "Payouts", people: [] },
        ],
      },
      { id: "structure-3", name: "By journey", teams: [] }
    );

  it("names start_game's people as the game will have them, the roster's choice only when no one is typed", async () => {
    const detail = cardOf("start_game");
    useWorkspaceStore.setState({
      teamMembers: [
        { id: "m1", name: "Ana", role: "Developer" },
        { id: "m2", name: "Sam", role: "Developer" },
        { id: exampleId("m3"), name: "Ex", role: "Tester" },
      ],
    });
    // Typed people win: the card doesn't say "From roster: Names" beside them.
    expect(
      await detail({ title: "Next year's teams", people: ["Ana", "ana"], fromRoster: "names" })
    ).toBe("Title: “Next year's teams” · People: “Ana”, “ana 2”");
    expect(
      await detail({ title: "Next year's teams", fromRoster: "roles", context: "We grow to 3" })
    ).toBe(
      "Title: “Next year's teams” · People: From the team, by role (2 people) · Context: “We grow to 3”"
    );
    expect(await detail({ title: "G", fromRoster: "names" })).toBe(
      "Title: “G” · People: From the team, by name (2 people)"
    );
    expect(await detail({ title: "G", placeholders: 4 })).toBe(
      "Title: “G” · People: “Person 1”, “Person 2” and 2 more"
    );
    // start_game would refuse: the card falls back to its own reading.
    expect(await detail({ title: "G" })).toBeNull();
    useWorkspaceStore.setState({ teamMembers: [] });
    expect(await detail({ title: "G", fromRoster: "roles" })).toBeNull();
  });

  it("names the game, the structure and its teams with how many go in each on add_structure's card", async () => {
    const detail = cardOf("add_structure");
    useWorkspaceStore.setState({
      meddlersGames: [game(), game({ id: "meddlers_2", title: "Other game" })],
    });
    const card = await detail({
      gameId: "meddlers_1",
      name: "Split",
      teams: [
        { name: "Payins", type: "stream-aligned", people: ["developer 1", "Tester"] },
        { name: "Payouts", people: ["Developer 2"] },
        { name: "Platform" },
      ],
    });
    expect(card).toBe(
      "Game: “Next year's teams” · Structure: “Split” · Teams: “Payins” (2 people), “Payouts” (1 person) and 1 more"
    );
    expect(card).not.toContain("person-");
    // How it is today, as the outcome list marks it; no teams yet.
    useWorkspaceStore.setState({ meddlersGames: [game({ structures: [] })] });
    expect(await detail({ gameId: "meddlers_1", name: "Now", today: true, teams: [] })).toBe(
      "Game: “Next year's teams” · Structure: “Now”, how it is today · No teams yet"
    );
    // add_structure would refuse: the card falls back to its own reading.
    useWorkspaceStore.setState({ meddlersGames: [game(), game({ id: exampleId("g") })] });
    expect(
      await detail({
        gameId: "meddlers_1",
        name: "S",
        teams: [{ name: "A", people: ["Developer"] }],
      })
    ).toBeNull();
    expect(await detail({ gameId: "meddlers_1", name: "S", today: true, teams: [] })).toBeNull();
    expect(
      await detail({ gameId: "meddlers_1", name: "S", teams: [{ name: "A" }, { name: "a" }] })
    ).toBeNull();
    expect(
      await detail({
        gameId: "meddlers_1",
        name: "S",
        teams: [
          { name: "A", people: ["Tester"] },
          { name: "B", people: ["tester"] },
        ],
      })
    ).toBeNull();
    expect(await detail({ gameId: exampleId("g"), name: "S", teams: [] })).toBeNull();
    expect(await detail({ gameId: "nope", name: "S", teams: [] })).toBeNull();
  });

  it("names the structure and who goes where on set_placements' card, never their ids", async () => {
    const detail = cardOf("set_placements");
    useWorkspaceStore.setState({
      meddlersGames: [game({ structures: three() }), game({ id: exampleId("g") })],
    });
    const card = await detail({
      gameId: "meddlers_1",
      structureId: "structure-2",
      placements: [
        { label: "developer 1", team: "checkout" },
        { label: "Tester", team: null },
        { label: "Developer 2", team: "Payouts" },
        { label: "Tester", team: "Checkout" },
      ],
    });
    expect(card).toBe(
      "Structure: “By product” · People: “Developer 1” to “Checkout”, “Developer 2” to “Payouts” and 1 more"
    );
    expect(card).not.toContain("structure-");
    expect(
      await detail({
        gameId: "meddlers_1",
        structureId: "structure-1",
        placements: [{ label: "Tester", team: null }],
      })
    ).toBe("Structure: “Today” · People: “Tester” not placed");
    // set_placements would refuse: the card falls back to its own reading.
    const place = (over: Record<string, unknown>) =>
      detail({
        gameId: "meddlers_1",
        structureId: "structure-2",
        placements: [{ label: "Tester", team: "Checkout" }],
        ...over,
      });
    expect(await place({ placements: [{ label: "Tester", team: "Nowhere" }] })).toBeNull();
    expect(await place({ placements: [{ label: "Developer", team: "Checkout" }] })).toBeNull();
    expect(await place({ placements: [{ label: "Nobody", team: "Checkout" }] })).toBeNull();
    expect(await place({ structureId: "structure-9" })).toBeNull();
    expect(await place({ gameId: exampleId("g"), structureId: "structure-1" })).toBeNull();
  });

  it("names the structure, the challenge and the score's words on rate's card", async () => {
    const detail = cardOf("rate");
    useWorkspaceStore.setState({
      meddlersGames: [game({ structures: three() }), game({ id: exampleId("g") })],
    });
    const rating = { gameId: "meddlers_1", structureId: "structure-2", challengeId: "challenge-1" };
    expect(await detail({ ...rating, score: 4 })).toBe(
      "Structure: “By product” · Challenge: “A key person leaves.” · Score: 4 (Well)"
    );
    expect(await detail({ ...rating, score: 1 })).toBe(
      "Structure: “By product” · Challenge: “A key person leaves.” · Score: 1 (Badly)"
    );
    // rate would refuse: the card falls back to its own reading.
    expect(await detail({ ...rating, challengeId: "challenge-9", score: 4 })).toBeNull();
    expect(await detail({ ...rating, structureId: "structure-9", score: 4 })).toBeNull();
    expect(
      await detail({ ...rating, gameId: exampleId("g"), structureId: "structure-1", score: 4 })
    ).toBeNull();
  });

  it("names the structure on choose's card, and says it lets go of the plan made before", async () => {
    const detail = cardOf("choose");
    const chosen = game({ structures: three(), chosenId: "structure-2", reteamingId: "reteam_1" });
    useWorkspaceStore.setState({
      meddlersGames: [chosen, game({ id: exampleId("g") })],
      reteamings: [{ id: "reteam_1" } as never],
    });
    const pick = { gameId: "meddlers_1", structureId: "structure-3" };
    expect(await detail(pick)).toBe(
      "Structure: “By journey” · Lets go of the plan to move to “By product” (it stays in Reteaming)"
    );
    expect(await detail({ ...pick, structureId: "structure-2" })).toBe(
      "Structure: “By product” · Already chosen"
    );
    // The plan's reteaming is gone: nothing to let go of, only the choice before.
    useWorkspaceStore.setState({ reteamings: [] });
    expect(await detail(pick)).toBe("Structure: “By journey” · Instead of: “By product”");
    useWorkspaceStore.setState({ meddlersGames: [game({ structures: three() })] });
    expect(await detail(pick)).toBe("Structure: “By journey”");
    // choose would refuse: the card falls back to its own reading.
    expect(await detail({ ...pick, structureId: "structure-9" })).toBeNull();
    expect(await detail({ gameId: exampleId("g"), structureId: "structure-1" })).toBeNull();
  });

  it("names the game on remove_game's card", async () => {
    const detail = cardOf("remove_game");
    useWorkspaceStore.setState({ meddlersGames: [game(), game({ id: exampleId("g") })] });
    expect(await detail({ gameId: "meddlers_1" })).toBe("Game: “Next year's teams”");
    // remove_game would refuse: the card falls back to its own reading.
    expect(await detail({ gameId: exampleId("g") })).toBeNull();
    expect(await detail({ gameId: "meddlers_9" })).toBeNull();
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
