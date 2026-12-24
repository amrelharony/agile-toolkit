/**
 * tool.retro.list_state reads the board as the Retro page shows it, so what
 * Amr says matches what the reader sees (the 2026-11-10 visitor test: Amr
 * said 8 cards where the page said 7, then named the wrong phase).
 *
 *   1. topLevelCards is the page header's count (the same helper), with
 *      grouped, never-drawn and example cards told apart;
 *   2. the phase as the stepper names it, for every phase;
 *   3. byColumn: every column in the board's order with its label and its
 *      badge's number, then keys the format doesn't have;
 *   4. an example board: example flags (exampleClearsBoard on the overall
 *      example, whose Clear example takes the whole board), and no
 *      previous actions;
 *   5. the first 1024 characters of the description (all a visitor's chat
 *      keeps) say how to read the counts and the phase, and that a badge
 *      is byColumn's count only while an overall retro's team filter picks
 *      no team; after them, what that filter shows, where facts' commitment
 *      comes from and what stays null until the sprint ends, all within a
 *      byte budget (it is one of the biggest tools a visitor's browser sends);
 *   6. the generic workspace.retro_board writes fill the card fields the
 *      page reads, so a card Amr writes there is drawn and counted;
 *   7. add_card and start: their results and confirm cards in the page's
 *      words.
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
import { executeToolUse } from "@/lib/agent/execute-tool";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { RetroBoard, RetroCard } from "@/lib/stores/workspace-types";
import { blankRetroBoard } from "@/lib/retro/board";
import { retroCardCounts } from "@/lib/retro/cards";
import { TEAM_FILTER_LABEL, cardsForTeam } from "@/lib/retro/overall";
import { PHASES, phaseDescription } from "@/lib/retro/phases";
import { OVERALL_RETRO_FORMAT, retroFormats } from "@/lib/constants/retro-formats";
import { REQUEST_LIMITS } from "@/lib/visitor-ai/request";
import { buildExample, buildOverallExample } from "@/app/(tools)/retro/example";
import { exampleId } from "@/lib/utils/example-id";

import "@/lib/actions/tools/retro";
import "@/lib/actions/workspace";

const RB_ID = "retro:current";
const SSC = retroFormats.find((f) => f.id === "start-stop-continue")!;
const ctx = { userId: "u", source: "agent" as const, squadProfileIds: [] as string[] };

type State = Record<string, unknown> & {
  totalCards: number;
  topLevelCards: number;
  groupedCards: number;
  undrawnCards: number;
  undrawn: { id: string; text: string; columnKey: string }[];
  byColumn: { columnKey: string; label: string | null; count: number; grouped: number }[];
  topVoted: {
    groupVotes: number;
    id: string;
    votes: number;
    label: string | null;
    groupedWith: string | null;
    drawn: boolean;
  }[];
  previousActions: unknown[];
};

const listState = () => registry.get("tool.retro.list_state")!.handler({}, ctx) as Promise<State>;
const call = <T>(id: string, params: Record<string, unknown>) =>
  registry.get(id)!.handler(params, ctx) as Promise<T>;
const stored = () => (useWorkspaceStore.getState().retroBoards ?? []).find((b) => b.id === RB_ID);

function card(id: string, columnKey: string, extra: Partial<RetroCard> = {}): RetroCard {
  return {
    id,
    columnKey,
    text: `Card ${id}`,
    votes: 0,
    groupedWith: null,
    isActionItem: false,
    assignee: "",
    discussing: false,
    ...extra,
  };
}

function current(cards: RetroCard[], extra: Partial<RetroBoard> = {}): RetroBoard {
  return { ...blankRetroBoard(SSC), cards, ...extra };
}

/** The example board as the page loads it, stored as the current board. */
function exampleBoard(): RetroBoard {
  return { ...buildExample(), id: RB_ID };
}

/** One archived retro with an action item, which a board not the example follows. */
const ARCHIVED: RetroBoard = {
  ...blankRetroBoard(SSC),
  id: "retro:2026-10-09T15:00:00.000Z",
  archivedAt: "2026-10-09T15:00:00.000Z",
  cards: [card("old-1", "start", { isActionItem: true, text: "Fix CI" })],
};

beforeEach(() => {
  useWorkspaceStore.setState({ retroBoards: [], sprints: [] });
  vi.mocked(serverStore.serverListEntities).mockReset();
  vi.mocked(serverStore.serverListEntities).mockImplementation(async () => []);
});

describe("tool.retro.list_state: the cards as the page counts them", () => {
  it("gives the example board's header count, 7 of its 8 cards", async () => {
    useWorkspaceStore.setState({ retroBoards: [exampleBoard()] });
    const r = await listState();
    expect(r).toMatchObject({
      totalCards: 8,
      topLevelCards: 7,
      groupedCards: 1,
      undrawnCards: 0,
      example: true,
      exampleCards: 8,
    });

    // Amr adds a card: the page then says 8 and so does Amr.
    const added = await call<Record<string, unknown>>("tool.retro.add_card", {
      columnKey: "start",
      text: "Demo the beta on Fridays",
    });
    expect(added).toMatchObject({ added: true, columnLabel: "Start", topLevelCards: 8 });
    expect(await listState()).toMatchObject({ totalCards: 9, topLevelCards: 8 });
  });

  it("counts grouped, loose, orphan and example cards the way the header does", async () => {
    const loose = { ...card("loose", "stop") } as Partial<RetroCard>;
    delete loose.groupedWith;
    const board = current([
      card("a", "start", { votes: 4 }),
      card("b", "start", { groupedWith: "a", votes: 1 }),
      loose as RetroCard,
      card("c", "kudos", { text: "Thanks Sam" }),
      card(exampleId("retro-9"), "continue"),
      card("d", "continue", { groupedWith: "b" }),
    ]);
    useWorkspaceStore.setState({ retroBoards: [board] });
    const r = await listState();
    const header = retroCardCounts(board);

    expect(r.topLevelCards).toBe(header.topLevel);
    expect(r).toMatchObject({
      totalCards: 6,
      topLevelCards: 3,
      groupedCards: 1,
      undrawnCards: 2,
      example: true,
      exampleCards: 1,
    });
    expect(r.undrawn).toEqual([
      { id: "c", text: "Thanks Sam", columnKey: "kudos" },
      { id: "d", text: "Card d", columnKey: "continue" },
    ]);
    expect(r.byColumn).toEqual([
      { columnKey: "start", label: "Start", count: 2, grouped: 1 },
      { columnKey: "stop", label: "Stop", count: 1, grouped: 0 },
      { columnKey: "continue", label: "Continue", count: 2, grouped: 0 },
      { columnKey: "kudos", label: null, count: 1, grouped: 0, orphan: true },
    ]);
    // The busiest cards say which column they are in, by the page's name.
    expect(r.topVoted.slice(0, 2)).toEqual([
      expect.objectContaining({ id: "a", label: "Start" }),
      expect.objectContaining({ id: "b", label: "Start" }),
    ]);
  });

  it("marks which top-voted cards are grouped or never drawn, as the verdict names only drawn top-level ones", async () => {
    useWorkspaceStore.setState({
      retroBoards: [
        current(
          [
            card("A", "start", { votes: 3 }),
            card("B", "start", { groupedWith: "A", votes: 4 }),
            card("lost", "kudos", { votes: 5 }),
          ],
          { phase: "vote" }
        ),
      ],
    });
    const r = await listState();
    // A leads with its group's 7, as the page's verdict says.
    expect(
      r.topVoted.map(({ id, votes, groupVotes, groupedWith, drawn }) => [
        id,
        votes,
        groupVotes,
        groupedWith,
        drawn,
      ])
    ).toEqual([
      ["A", 3, 7, null, true],
      ["lost", 5, 5, null, false],
      ["B", 4, 4, "A", true],
    ]);
  });

  it("names at most 10 undrawn cards, each cut short", async () => {
    const lost = Array.from({ length: 12 }, (_, i) =>
      card(`x${i}`, "gone", { text: "y".repeat(300) })
    );
    useWorkspaceStore.setState({ retroBoards: [current(lost)] });
    const r = await listState();
    expect(r.undrawnCards).toBe(12);
    expect(r.undrawn).toHaveLength(10);
    expect(r.undrawn[0].text.length).toBeLessThanOrEqual(100);
    expect(r.undrawn[0].text.endsWith("…")).toBe(true);
  });

  it("reads the same on the MCP path", async () => {
    const board = exampleBoard();
    vi.mocked(serverStore.serverListEntities).mockImplementation((async (
      _u: string,
      kind: string
    ) =>
      kind === "workspace:retroBoard" ? [board] : []) as typeof serverStore.serverListEntities);
    const r = (await registry.get("tool.retro.list_state")!.mcpHandler!({}, ctx)) as State;
    expect(r).toMatchObject({ totalCards: 8, topLevelCards: 7, groupedCards: 1, exampleCards: 8 });
  });

  it("says nothing is there with no board", async () => {
    expect(await listState()).toMatchObject({
      exists: false,
      totalCards: 0,
      topLevelCards: 0,
      phase: null,
      phaseLabel: null,
      phaseStep: null,
      phaseSteps: 4,
      example: false,
      byColumn: [],
    });
  });
});

describe("tool.retro.list_state: the phase as the stepper names it", () => {
  it.each(PHASES.map((p, i) => [p.key, p.label, i + 1] as const))(
    "%s is step %i, %s",
    async (phase, label, step) => {
      useWorkspaceStore.setState({
        retroBoards: [current([], { phase, votesPerPerson: 5 })],
      });
      expect(await listState()).toMatchObject({
        phase,
        phaseLabel: label,
        phaseStep: step,
        phaseSteps: 4,
        phaseHint: phaseDescription(phase, 5),
      });
    }
  );

  it("gives Vote's hint with the board's votes each, as the page does", async () => {
    useWorkspaceStore.setState({
      retroBoards: [current([], { phase: "vote", votesPerPerson: 5 })],
    });
    expect((await listState()).phaseHint).toBe("Vote on cards (5 votes each)");
  });
});

describe("tool.retro.list_state: an example board", () => {
  it("lists no previous actions on the example, as the page shows no last retro panel", async () => {
    useWorkspaceStore.setState({ retroBoards: [ARCHIVED, exampleBoard()] });
    expect((await listState()).previousActions).toEqual([]);

    // The team's own board follows the archive as before.
    useWorkspaceStore.setState({ retroBoards: [ARCHIVED, current([card("a", "start")])] });
    const own = await listState();
    expect(own).toMatchObject({ example: false, exampleCards: 0 });
    expect(own.previousActions).toEqual([expect.objectContaining({ id: "old-1" })]);
  });

  it("says when Clear example takes the whole board: on the overall example only", async () => {
    // The overall example with a card of the reader's own added to it.
    const example = buildOverallExample();
    const overall: RetroBoard = {
      ...example,
      id: RB_ID,
      cards: [...example.cards, card("mine", "between-us", { team: "Data" })],
    };
    useWorkspaceStore.setState({ retroBoards: [overall] });
    expect(await listState()).toMatchObject({
      example: true,
      exampleCards: 9,
      exampleClearsBoard: true,
    });
    // The same on the MCP path, which never loads the page's parts.
    vi.mocked(serverStore.serverListEntities).mockImplementation((async (
      _u: string,
      kind: string
    ) =>
      kind === "workspace:retroBoard" ? [overall] : []) as typeof serverStore.serverListEntities);
    const r = (await registry.get("tool.retro.list_state")!.mcpHandler!({}, ctx)) as State;
    expect(r.exampleClearsBoard).toBe(true);

    // The ordinary example: Clear example removes only its cards.
    useWorkspaceStore.setState({ retroBoards: [exampleBoard()] });
    const ordinary = await listState();
    expect(ordinary.example).toBe(true);
    expect(ordinary).not.toHaveProperty("exampleClearsBoard");

    // With no example cards left, the page offers no Clear example.
    useWorkspaceStore.setState({
      retroBoards: [{ ...overall, cards: [card("mine", "between-us", { team: "Data" })] }],
    });
    expect(await listState()).not.toHaveProperty("exampleClearsBoard");
  });
});

describe("tool.retro.list_state: its description", () => {
  it("says how to read the counts and the phase within what a visitor's chat keeps", () => {
    const description = registry.get("tool.retro.list_state")!.description;
    const kept = description.slice(0, REQUEST_LIMITS.toolDescriptionChars);
    for (const words of [
      "Read it again before stating a count or the phase",
      "topLevelCards is the card count in the page header",
      "groupedCards",
      "undrawnCards",
      "Write > Vote > Discuss > Actions",
      "write | vote | discuss | actions",
      "Actions is the last step; there is no finished phase",
      "Cards can be added in any phase",
      "actionItems > 0 does not mean Actions",
      "example: true",
      "previousActions is then empty",
      "the page shows them only in Write",
      "facts are not the page's",
      "an overall board has none",
      // The badge is byColumn's count only while no team is picked: a
      // visitor can load the overall example and pick one.
      `byColumn lists every column in order, count as its badge shows unless ${TEAM_FILTER_LABEL} picks a team.`,
      "topVoted",
      // The last rule, whole: it ends just inside what the chat keeps.
      "the page names a leader only among drawn cards with groupedWith null.",
    ]) {
      expect(kept, words).toContain(words);
    }
    expect(description).not.toContain("count as its badge shows.");
    // Plain words for the model: no em dash.
    expect(description).not.toContain("—");
    // The full field list is still there, after it.
    expect(description).toContain("suggestedFormat");
    expect(description).toContain(
      "exampleClearsBoard?: true (the overall example, still with its made-up teams: the page's Clear example removes the whole board, cards added to it included; Undo brings it back)"
    );
  });

  it("says where facts' commitment comes from and what waits for the sprint to end, within its byte budget", () => {
    const description = registry.get("tool.retro.list_state")!.description;
    for (const words of [
      "committed (the sprint's recorded commitment, else its stories' points)",
      "scope (its stories' points now)",
      "ended (closed, or on or past its last day)",
      "sayDo (null until ended)",
      "burndown: {shape: none|steady|late, lateShare (both null until ended), sentence} | null (no pointed stories)",
    ]) {
      expect(description, words).toContain(words);
    }
    // One of the 24 biggest tools a visitor's browser sends: they share the
    // 256 KiB body cap with the chat (test/api/agent-visitor-route.test.ts),
    // so a longer description has to find its room there first.
    expect(new TextEncoder().encode(description).length).toBeLessThanOrEqual(4_650);
  });

  it("says the overall retro's team filter narrows the badges to whole groups, never list_state's counts", async () => {
    const description = registry.get("tool.retro.list_state")!.description;
    expect(description).toContain(
      `while the page's ${TEAM_FILTER_LABEL} filter picks a team, the columns and their badges show only the groups (a card and the cards under it) that hold one of that team's cards; list_state always counts every card, and overall.byTeam counts each team's own cards across the board.`
    );

    // Why groups: a Payments card grouped under a Checkout card comes in
    // with it, so with Checkout picked the column's badge reads 2, while
    // list_state counts the column's 3 cards and Checkout's own 1.
    const teams = ["Checkout", "Payments"];
    const cards = [
      card("p", "between-us", { team: "Checkout" }),
      card("kid", "between-us", { team: "Payments", groupedWith: "p" }),
      card("q", "between-us", { team: "Payments" }),
    ];
    useWorkspaceStore.setState({
      retroBoards: [{ ...blankRetroBoard(OVERALL_RETRO_FORMAT, { teams }), id: RB_ID, cards }],
    });
    const state = (await listState()) as State & {
      overall: { byTeam: { team: string | null; cards: number }[] };
    };
    expect(cardsForTeam(cards, teams, "Checkout").map((c) => c.id)).toEqual(["p", "kid"]);
    expect(state.byColumn.find((c) => c.columnKey === "between-us")?.count).toBe(3);
    expect(state.overall.byTeam).toContainEqual({ team: "Checkout", cards: 1 });
  });
});

describe("workspace.retro_board writes fill the fields the page reads", () => {
  it("fills a created board's cards, so a card without groupedWith is drawn and counted", async () => {
    await call("workspace.retro_board.create", {
      entity: {
        ...blankRetroBoard(SSC),
        cards: [{ id: "w1", columnKey: "start", text: "Written by the generic edit" }],
      },
    });
    expect(stored()?.cards[0]).toEqual({
      id: "w1",
      columnKey: "start",
      text: "Written by the generic edit",
      votes: 0,
      groupedWith: null,
      isActionItem: false,
      assignee: "",
      discussing: false,
    });
  });

  it("fills an updated board's cards and keeps what they had", async () => {
    useWorkspaceStore.setState({ retroBoards: [exampleBoard()] });
    const before = stored()!.cards;
    await call("workspace.retro_board.update", {
      id: RB_ID,
      patch: { cards: [...before, { id: "w2", columnKey: "stop", text: "One more" }] },
    });
    const after = stored()!.cards;
    expect(after.slice(0, before.length)).toEqual(before);
    expect(after[after.length - 1]).toMatchObject({ id: "w2", groupedWith: null, votes: 0 });
    // The page and Amr agree: 7 example cards at the top plus this one.
    const r = await listState();
    expect(r).toMatchObject({ totalCards: 9, topLevelCards: 8, undrawnCards: 0 });
    expect(r.topLevelCards).toBe(retroCardCounts(stored()!).topLevel);
  });
});

describe("tool.retro.add_card and start: results and confirm cards in the page's words", () => {
  /** The confirm card the visitor's chat shows for one call (every write asks there). */
  async function promptFor(name: string, input: Record<string, unknown>) {
    const confirm = vi.fn().mockResolvedValue(false);
    await executeToolUse(
      { type: "tool_use", id: "tu_1", name, input },
      { userId: "u", confirm, autoApprove: false, forceConfirmWrites: true }
    );
    expect(confirm).toHaveBeenCalledTimes(1);
    return confirm.mock.calls[0][0];
  }

  it("add_card names the column by the board's label, a custom column's own name", async () => {
    await call("tool.retro.start", { name: "Team pulse", columns: ["Went well", "Kudos!"] });
    const prompt = await promptFor("tool_retro_add_card", {
      columnKey: "kudos",
      text: "  Sam   fixed the build  ",
    });
    expect(prompt.detail).toBe("Column: Kudos! · Text: “Sam fixed the build”");
    const long = await promptFor("tool_retro_add_card", {
      columnKey: "went-well",
      text: "x".repeat(60),
    });
    expect(long.detail).toBe(`Column: Went well · Text: “${"x".repeat(39)}…”`);
    // Cut as every card quotes text: never half an emoji or half a flag.
    const emoji = await promptFor("tool_retro_add_card", {
      columnKey: "went-well",
      text: `${"x".repeat(38)}🎉🇪🇬🎉`,
    });
    expect(emoji.detail).toBe(`Column: Went well · Text: “${"x".repeat(38)}🎉…”`);
  });

  it("add_card falls back to the arguments when the key isn't on the board", async () => {
    useWorkspaceStore.setState({ retroBoards: [current([])] });
    const prompt = await promptFor("tool_retro_add_card", { columnKey: "went-well", text: "x" });
    expect(prompt.detail).toBe("Column: Went well · Text: “x”");
  });

  it("add_card's refusal lists the columns with their labels", async () => {
    useWorkspaceStore.setState({ retroBoards: [current([])] });
    expect(await call("tool.retro.add_card", { columnKey: "nope", text: "x" })).toEqual({
      added: false,
      reason: "unknown_column",
      columns: [
        { key: "start", label: "Start" },
        { key: "stop", label: "Stop" },
        { key: "continue", label: "Continue" },
      ],
    });
  });

  it("start names the format and the votes each", async () => {
    const madSadGlad = await promptFor("tool_retro_start", {
      formatId: "mad-sad-glad",
      votesPerPerson: 5,
    });
    expect(madSadGlad).toMatchObject({
      question: "Start a Mad / Sad / Glad retro?",
      confirmLabel: "Start a Mad / Sad / Glad retro",
      detail: "Votes each: 5",
    });
    const byDefault = await promptFor("tool_retro_start", {});
    expect(byDefault).toMatchObject({
      confirmLabel: `Start a ${retroFormats[0].name} retro`,
      detail: "Votes each: 3",
    });
    const custom = await promptFor("tool_retro_start", {
      name: "Anchors and engines",
      columns: ["Anchors", "Engines"],
    });
    expect(custom).toMatchObject({
      confirmLabel: "Start an Anchors and engines retro",
      detail: "Columns: Anchors, Engines · Votes each: 3",
    });
  });

  it("start leaves the card's generic words when it would refuse the format", async () => {
    const unknown = await promptFor("tool_retro_start", { formatId: "nope" });
    expect(unknown.confirmLabel).toBeUndefined();
    expect(unknown.question).not.toMatch(/nope retro/);
  });
});
