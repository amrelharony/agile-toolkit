/**
 * tool.retro.* on an overall retro across teams (P3.10): `start` with
 * `formatId: "overall"` and its teams (teams_needed, invalid_teams, following
 * the last overall retro, no sprint), `add_card`'s team (kept as the board
 * spells it, unknown_team, teamIgnored elsewhere), the new `set_card_team`
 * (every reason, ALL_TEAMS on actions only), `set_sprint`'s refusal,
 * list_state's `overall` and the previous retro it follows, and a team's
 * board never following an overall one. In the browser and over MCP.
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
import { registry } from "@/lib/actions/registry";
import { FAILURE_FLAGS } from "@/lib/agent/tool-result-text";
import { readsOnly, toolLabel } from "@/lib/agent/tool-label";
import { OVERALL_RETRO_FORMAT, retroFormats } from "@/lib/constants/retro-formats";
import { blankRetroBoard } from "@/lib/retro/board";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { RetroBoard, RetroCard } from "@/lib/stores/workspace-types";

import "@/lib/actions/tools/retro";

const RB_ID = "retro:current";
const TEAMS = ["Checkout", "Payments", "Data"];

const ctx = () => ({
  userId: "test-user",
  source: "agent" as const,
  squadProfileIds: [] as string[],
});

const run = async <T>(name: string, params: Record<string, unknown>) =>
  (await registry.get(`tool.retro.${name}`)!.handler(params, ctx())) as T;

function card(over: Partial<RetroCard> & Pick<RetroCard, "id">): RetroCard {
  return {
    columnKey: "between-us",
    text: "card",
    votes: 0,
    groupedWith: null,
    isActionItem: false,
    assignee: "",
    discussing: false,
    ...over,
  };
}

const overall = (cards: RetroCard[] = [], over: Partial<RetroBoard> = {}): RetroBoard => ({
  ...blankRetroBoard(OVERALL_RETRO_FORMAT, { teams: TEAMS }),
  cards,
  ...over,
});

const current = () => (useWorkspaceStore.getState().retroBoards ?? []).find((b) => b.id === RB_ID);

beforeEach(() => {
  useWorkspaceStore.setState({ retroBoards: [], sprints: [] });
  vi.mocked(serverStore.serverGetEntity).mockReset().mockResolvedValue(null);
  vi.mocked(serverStore.serverListEntities).mockReset().mockResolvedValue([]);
  vi.mocked(serverStore.serverUpsertEntity)
    .mockReset()
    .mockResolvedValue(undefined as never);
});

describe("registration", () => {
  it("adds set_card_team as a write with an MCP path, and names the overall retro in start", () => {
    const action = registry.get("tool.retro.set_card_team");
    expect(action?.category).toBe("write");
    expect(action?.requiresConfirmation).toBe(false);
    expect(action?.mcpHandler).toBeTypeOf("function");
    expect(action?.visitor).not.toBe(false);
    expect(readsOnly(toolLabel("tool.retro.set_card_team"))).toBe(false);
    expect(readsOnly(toolLabel("tool.retro.list_state"))).toBe(true);
    expect(FAILURE_FLAGS).toContain("set");
    expect(FAILURE_FLAGS).toContain("started");
    expect(FAILURE_FLAGS).toContain("updated");
    expect(registry.get("tool.retro.start")?.description).toContain("formatId 'overall'");
  });
});

describe("start", () => {
  it("starts an overall retro with its teams, following the last overall retro, on no sprint", async () => {
    const lastTeam = {
      ...blankRetroBoard(retroFormats[0]),
      id: "retro:t",
      archivedAt: "2026-11-25T10:00:00Z",
    };
    const lastOverall = { ...overall(), id: "retro:o", archivedAt: "2026-11-01T10:00:00Z" };
    useWorkspaceStore.setState({
      retroBoards: [lastTeam, lastOverall],
      sprints: [
        { id: "s1", name: "S1", startDate: "2026-11-23", endDate: "2026-12-04", status: "active" },
      ] as never,
    });
    const r = await run<Record<string, unknown>>("start", {
      formatId: "overall",
      teams: [" Checkout ", "Payments"],
      sprintId: "s1",
    });
    expect(r).toMatchObject({
      started: true,
      formatId: "overall",
      sprintId: null,
      teams: ["Checkout", "Payments"],
      sprintIgnored: true,
    });
    expect((r.columns as { key: string }[]).map((c) => c.key)).toEqual([
      "across-helps",
      "between-us",
      "system",
    ]);
    const board = current()!;
    expect(board.teams).toEqual(["Checkout", "Payments"]);
    expect(board.previousRetroId).toBe("retro:o");
    expect("sprintId" in board).toBe(false);
  });

  it("refuses too few teams, or teams that can't be told apart", async () => {
    expect(await run("start", { formatId: "overall" })).toEqual({
      started: false,
      reason: "teams_needed",
    });
    expect(await run("start", { formatId: "overall", teams: ["Solo"] })).toEqual({
      started: false,
      reason: "teams_needed",
    });
    expect(
      await run("start", { formatId: "overall", teams: ["Checkout", "checkout"] })
    ).toMatchObject({
      started: false,
      reason: "invalid_teams",
      problem: expect.stringContaining("twice"),
    });
    expect(current()).toBeUndefined();
  });

  it("starts a team's board after the team's own last retro, never an overall one", async () => {
    const lastTeam = {
      ...blankRetroBoard(retroFormats[0]),
      id: "retro:t",
      archivedAt: "2026-11-01T10:00:00Z",
    };
    const lastOverall = { ...overall(), id: "retro:o", archivedAt: "2026-11-25T10:00:00Z" };
    useWorkspaceStore.setState({ retroBoards: [lastTeam, lastOverall] });
    const r = await run<Record<string, unknown>>("start", { formatId: "4ls", teams: TEAMS });
    expect(r).toMatchObject({ started: true, teamsIgnored: true });
    expect(current()?.previousRetroId).toBe("retro:t");
    expect("teams" in current()!).toBe(false);
  });

  it("lists the overall retro among the formats when one is unknown", async () => {
    const r = await run<{ formats: string[] }>("start", { formatId: "nope" });
    expect(r.formats).toContain("overall");
  });
});

describe("add_card and set_card_team", () => {
  it("keeps a card's team as the board spells it, and refuses one the board hasn't", async () => {
    useWorkspaceStore.setState({ retroBoards: [overall()] });
    expect(
      await run("add_card", { columnKey: "between-us", text: "Shared envs", team: "payments" })
    ).toMatchObject({ added: true, team: "Payments" });
    expect(current()?.cards[0].team).toBe("Payments");
    expect(await run("add_card", { columnKey: "between-us", text: "x", team: "Nobody" })).toEqual({
      added: false,
      reason: "unknown_team",
      teams: TEAMS,
    });
    expect(await run("add_card", { columnKey: "system", text: "x", team: "*" })).toMatchObject({
      added: false,
      reason: "unknown_team",
    });
    expect(current()?.cards).toHaveLength(1);
  });

  it("ignores a team on any other board", async () => {
    useWorkspaceStore.setState({ retroBoards: [{ ...blankRetroBoard(retroFormats[0]) }] });
    const r = await run<Record<string, unknown>>("add_card", {
      columnKey: "start",
      text: "x",
      team: "Checkout",
    });
    expect(r).toMatchObject({ added: true, teamIgnored: true });
    expect("team" in current()!.cards[0]).toBe(false);
  });

  it("sets, clears and refuses a card's team", async () => {
    useWorkspaceStore.setState({
      retroBoards: [
        overall([card({ id: "a" }), card({ id: "act", isActionItem: true, team: "Data" })]),
      ],
    });
    expect(await run("set_card_team", { cardId: "a", team: "checkout" })).toEqual({
      set: true,
      team: "Checkout",
    });
    expect(await run("set_card_team", { cardId: "a", team: "*" })).toEqual({
      set: false,
      reason: "not_action",
    });
    expect(await run("set_card_team", { cardId: "act", team: "*" })).toEqual({
      set: true,
      team: "*",
    });
    expect(await run("set_card_team", { cardId: "a", team: "Nobody" })).toEqual({
      set: false,
      reason: "unknown_team",
      teams: TEAMS,
    });
    expect(await run("set_card_team", { cardId: "zzz", team: null })).toEqual({
      set: false,
      reason: "unknown_card",
    });
    expect(await run("set_card_team", { cardId: "act", team: null })).toEqual({
      set: true,
      team: null,
    });
    const cards = current()!.cards;
    expect(cards.find((c) => c.id === "a")?.team).toBe("Checkout");
    expect("team" in cards.find((c) => c.id === "act")!).toBe(false);
  });

  it("refuses on a team's board and with no board", async () => {
    expect(await run("set_card_team", { cardId: "a", team: null })).toEqual({
      set: false,
      reason: "no_retro",
    });
    useWorkspaceStore.setState({
      retroBoards: [{ ...blankRetroBoard(retroFormats[0]), cards: [card({ id: "a" })] }],
    });
    expect(await run("set_card_team", { cardId: "a", team: "Checkout" })).toEqual({
      set: false,
      reason: "not_overall",
    });
  });

  it("writes the team on the user's own row over MCP", async () => {
    const row = overall([card({ id: "a" })]);
    vi.mocked(serverStore.serverGetEntity).mockResolvedValue(row as never);
    const r = await registry.get("tool.retro.set_card_team")!.mcpHandler!(
      { cardId: "a", team: "Data" },
      ctx()
    );
    expect(r).toEqual({ set: true, team: "Data" });
    const [user, kind, saved] = vi.mocked(serverStore.serverUpsertEntity).mock
      .calls[0] as unknown as [string, string, RetroBoard];
    expect([user, kind]).toEqual(["test-user", "workspace:retroBoard"]);
    expect(saved.cards[0].team).toBe("Data");
  });
});

describe("set_sprint and list_state", () => {
  it("refuses to link an overall retro to a sprint", async () => {
    useWorkspaceStore.setState({
      retroBoards: [overall()],
      sprints: [{ id: "s1", name: "S1", startDate: "2026-11-01", endDate: "2026-11-14" }] as never,
    });
    expect(await run("set_sprint", { sprintId: "s1" })).toEqual({
      updated: false,
      reason: "overall_retro",
    });
    expect(await run("set_sprint", { sprintId: null })).toEqual({ updated: true });
  });

  it("reports the teams, the cards by team and what more than one team raised", async () => {
    const lastTeam = {
      ...blankRetroBoard(retroFormats[0]),
      id: "retro:t",
      archivedAt: "2026-11-25T10:00:00Z",
      cards: [card({ id: "t-act", isActionItem: true, text: "Team action" })],
    };
    const lastOverall = {
      ...overall([card({ id: "o-act", isActionItem: true, text: "Overall action" })]),
      id: "retro:o",
      archivedAt: "2026-11-01T10:00:00Z",
    };
    useWorkspaceStore.setState({
      retroBoards: [
        lastTeam,
        lastOverall,
        overall([
          card({ id: "a", team: "Checkout", text: "Test environments booked" }),
          card({ id: "b", team: "Payments", text: "Test environments missing" }),
          card({ id: "c", team: "*", isActionItem: true }),
        ]),
      ],
    });
    const r = await run<{
      sprintId: string | null;
      facts: unknown;
      previousActions: { id: string }[];
      overall: {
        teams: string[];
        byTeam: unknown[];
        shared: { teams: string[]; cardIds: string[] }[];
      };
    }>("list_state", {});
    expect(r.sprintId).toBeNull();
    expect(r.facts).toBeNull();
    expect(r.previousActions.map((a) => a.id)).toEqual(["o-act"]);
    expect(r.overall.teams).toEqual(TEAMS);
    expect(r.overall.byTeam).toEqual([
      { team: "Checkout", cards: 1 },
      { team: "Payments", cards: 1 },
      { team: "Data", cards: 0 },
      { team: "*", cards: 1 },
    ]);
    expect(r.overall.shared).toEqual([
      expect.objectContaining({ teams: ["Checkout", "Payments"], cardIds: ["a", "b"] }),
    ]);
  });

  it("reports no overall summary on a team's board, and reads the overall board over MCP", async () => {
    useWorkspaceStore.setState({ retroBoards: [{ ...blankRetroBoard(retroFormats[0]) }] });
    expect((await run<{ overall: unknown }>("list_state", {})).overall).toBeNull();
    const rows = [overall([card({ id: "a", team: "Data" })])];
    vi.mocked(serverStore.serverListEntities).mockResolvedValue(rows as never);
    const r = (await registry.get("tool.retro.list_state")!.mcpHandler!({}, ctx())) as {
      overall: { byTeam: { team: string | null; cards: number }[] };
    };
    expect(r.overall.byTeam.find((g) => g.team === "Data")?.cards).toBe(1);
  });
});

describe("confirm cards on an overall retro", () => {
  const detail = (name: string, params: Record<string, unknown>) =>
    registry.get(`tool.retro.${name}`)!.confirmDetail!(params as never);
  const label = (name: string, params: Record<string, unknown>) => {
    const own = registry.get(`tool.retro.${name}`)!.confirmLabel!;
    return typeof own === "function" ? own(params as never) : own;
  };

  it("start names the overall retro as the page's button does, with its teams", () => {
    const params = { formatId: "overall", teams: [" Checkout ", "payments"] };
    expect(label("start", params)).toBe("Start an overall retro");
    // The teams as the board keeps them: trimmed, spelled as given.
    expect(detail("start", params)).toBe("Teams: Checkout, payments · Votes each: 3");
    expect(detail("start", { ...params, votesPerPerson: 5 })).toBe(
      "Teams: Checkout, payments · Votes each: 5"
    );
    // start would refuse: the card falls back to its own reading.
    expect(label("start", { formatId: "overall", teams: ["Solo"] })).toBe("");
    expect(detail("start", { formatId: "overall", teams: ["Data", "data"] })).toBeNull();
    expect(detail("start", { formatId: "overall", teams: ["Solo"] })).toBeNull();
    expect(detail("start", { formatId: "overall" })).toBeNull();
  });

  it("add_card names the team as the board spells it, and falls back where the add refuses", async () => {
    useWorkspaceStore.setState({ retroBoards: [overall()] });
    expect(
      await detail("add_card", { columnKey: "between-us", text: "Shared envs", team: "payments" })
    ).toBe("Column: Gets in the way between teams · Text: “Shared envs” · Team: Payments");
    expect(await detail("add_card", { columnKey: "between-us", text: "x", team: "Nobody" })).toBe(
      null
    );
    expect(await detail("add_card", { columnKey: "system", text: "x", team: "*" })).toBeNull();
    // Any other board ignores a team (teamIgnored), so its card doesn't say one.
    useWorkspaceStore.setState({ retroBoards: [{ ...blankRetroBoard(retroFormats[0]) }] });
    const column = retroFormats[0].columns[0];
    expect(await detail("add_card", { columnKey: column.key, text: "x", team: "Checkout" })).toBe(
      `Column: ${column.label} · Text: “x”`
    );
  });

  it("set_card_team names the card by its text and the team as the board tags it", async () => {
    const id = "3f2a9c1e-5b7d-4e8f-9a0b-1c2d3e4f5a6b";
    useWorkspaceStore.setState({
      retroBoards: [
        overall([
          card({ id, text: "Shared test envs" }),
          card({ id: "act", text: "One release train", isActionItem: true }),
        ]),
      ],
    });
    expect(await detail("set_card_team", { cardId: id, team: "checkout" })).toBe(
      "Card: “Shared test envs” · Team: Checkout"
    );
    expect(await detail("set_card_team", { cardId: "act", team: "*" })).toBe(
      "Card: “One release train” · Team: All teams"
    );
    expect(await detail("set_card_team", { cardId: id, team: null })).toBe(
      "Card: “Shared test envs” · Team: No team"
    );
    // set_card_team would refuse: the card falls back to its own reading.
    expect(await detail("set_card_team", { cardId: id, team: "*" })).toBeNull();
    expect(await detail("set_card_team", { cardId: id, team: "Nobody" })).toBeNull();
    expect(await detail("set_card_team", { cardId: "zzz", team: null })).toBeNull();
    useWorkspaceStore.setState({ retroBoards: [{ ...blankRetroBoard(retroFormats[0]) }] });
    expect(await detail("set_card_team", { cardId: id, team: null })).toBeNull();
  });
});
