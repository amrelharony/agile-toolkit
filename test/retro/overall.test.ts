// @vitest-environment node
/**
 * The overall retro across teams (lib/retro/overall, P3.10): the format and
 * its detection, the readers of `teams` and `team` (a team capped at 60, one
 * of the board's, ALL_TEAMS only on actions), what more than one team raised
 * (untagged cards, actions and ALL_TEAMS left out), our last retro's top 3,
 * the filter, what Amr reads and how his themes come back; and that an
 * overall retro is never a team's retro: `retroFor`, `newestArchivedRetro`
 * (both modes), `archivedCards`, Surprise me's formats and the facts'
 * follow-through leave it out. Then the exports: Markdown, JSON, the share
 * link and its import.
 */

import { describe, expect, it } from "vitest";
import {
  OVERALL_RETRO_FORMAT,
  RETRO_COLUMN_PALETTE,
  retroFormats,
} from "@/lib/constants/retro-formats";
import type { RetroBoard, RetroCard, Sprint } from "@/lib/stores/workspace-types";
import {
  ALL_TEAMS,
  NO_TEAM_FILTER,
  OVERALL_AI_CARDS_MAX,
  OVERALL_AI_TEXT_MAX,
  OVERALL_COLUMNS,
  OVERALL_RETRO_FORMAT_ID,
  TEAM_NAME_MAX,
  boardTeams,
  cardsByTeam,
  cardsForTeam,
  cleanTeamName,
  isOverallRetro,
  lastRetroTopItems,
  onBoardFor,
  overallRetroCreditLine,
  overallSummary,
  overallTeamsProblem,
  overallThemesInput,
  readTeams,
  sharedThemeLine,
  sharedThemes,
  teamItemLines,
  teamLabel,
  teamOf,
  themeCardText,
  themesFromOverallAi,
} from "@/lib/retro/overall";
import {
  RETRO_CURRENT_ID,
  blankRetroBoard,
  newestArchivedRetro,
  nextRetroSprint,
  retroFor,
} from "@/lib/retro/board";
import { retroCardCounts } from "@/lib/retro/cards";
import { archivedCards, archivedRetroCount } from "@/lib/retro/recurring-themes";
import { formatsFromBoards, recentFormatIds } from "@/lib/retro/surprise";
import { retroFacts } from "@/lib/retro/facts";
import { retroColumnFor } from "@/lib/handoffs/targets/retro-board";
import { readRetro } from "@/lib/share/snapshot-import";
import { buildOverallExample, isOverallExampleBoard } from "@/app/(tools)/retro/example";
import { buildExportJson, buildShareState, retroFileStem } from "@/app/(tools)/retro/helpers";
import { toMarkdown } from "@/app/(tools)/retro/markdown";
import { retroVerdict } from "@/app/(tools)/retro/verdict";
import { toRoomSnapshot } from "@/app/(tools)/retro/room/snapshot";

const TEAMS = ["Checkout", "Payments", "Data"];

let n = 0;
function card(over: Partial<RetroCard> = {}): RetroCard {
  n += 1;
  return {
    id: `c${n}`,
    columnKey: "between-us",
    text: `Card ${n}`,
    votes: 0,
    groupedWith: null,
    isActionItem: false,
    assignee: "",
    discussing: false,
    ...over,
  };
}

const overallBoard = (cards: RetroCard[], over: Partial<RetroBoard> = {}): RetroBoard => ({
  ...blankRetroBoard(OVERALL_RETRO_FORMAT, { teams: TEAMS }),
  cards,
  ...over,
});

const teamBoard = (cards: RetroCard[], over: Partial<RetroBoard> = {}): RetroBoard => ({
  ...blankRetroBoard(retroFormats[0]),
  cards,
  ...over,
});

/**
 * A card in teamBoard's first column (Start), where the page draws it;
 * card()'s "between-us" is a column a team format doesn't have.
 */
const teamCard = (over: Partial<RetroCard> = {}): RetroCard =>
  card({ columnKey: retroFormats[0].columns[0].key, ...over });

describe("the format", () => {
  it("is its own export, out of the team formats, with colours from the palette", () => {
    expect(retroFormats.some((f) => f.id === OVERALL_RETRO_FORMAT.id)).toBe(false);
    expect(OVERALL_RETRO_FORMAT.id).toBe(OVERALL_RETRO_FORMAT_ID);
    expect(OVERALL_RETRO_FORMAT.name).toBe("Overall retro");
    expect(OVERALL_RETRO_FORMAT.columns.map((c) => c.key)).toEqual(Object.values(OVERALL_COLUMNS));
    expect(OVERALL_RETRO_FORMAT.columns.map((c) => c.label)).toEqual([
      "Helps across teams",
      "Gets in the way between teams",
      "Change the system",
    ]);
    for (const c of OVERALL_RETRO_FORMAT.columns) expect(RETRO_COLUMN_PALETTE).toContain(c.color);
  });

  it("is told apart by its id and its three columns", () => {
    expect(isOverallRetro({ format: OVERALL_RETRO_FORMAT })).toBe(true);
    expect(isOverallRetro({ format: retroFormats[0] })).toBe(false);
    expect(
      isOverallRetro({
        format: { ...OVERALL_RETRO_FORMAT, columns: OVERALL_RETRO_FORMAT.columns.slice(1) },
      })
    ).toBe(false);
    expect(isOverallRetro(null)).toBe(false);
    expect(isOverallRetro({ format: { id: "overall", columns: "nope" } })).toBe(false);
  });

  it("names its export file by its id", () => {
    expect(retroFileStem(OVERALL_RETRO_FORMAT)).toBe("retro-overall");
  });
});

describe("the readers", () => {
  it("reads 2 to 12 teams: cleaned, unique ignoring case, each with a letter or digit", () => {
    expect(readTeams([" Checkout ", "checkout", "Payments", "*", "", 5])).toEqual([
      "Checkout",
      "Payments",
    ]);
    expect(readTeams(["Only one"])).toBeNull();
    expect(readTeams("Checkout")).toBeNull();
    const many = Array.from({ length: 15 }, (_, i) => `Team ${i + 1}`);
    expect(readTeams(many)).toHaveLength(12);
    expect(cleanTeamName("x".repeat(TEAM_NAME_MAX + 1))).toBeNull();
    expect(cleanTeamName("---")).toBeNull();
    expect(cleanTeamName("Équipe")).toBe("Équipe");
  });

  it("gives an overall board's teams, and none on any other board", () => {
    expect(boardTeams(overallBoard([]))).toEqual(TEAMS);
    expect(boardTeams(teamBoard([], { teams: TEAMS }))).toBeNull();
    expect(boardTeams(overallBoard([], { teams: ["Solo"] }))).toBeNull();
  });

  it("reads a card's team as the board spells it, capped at 60, and ALL_TEAMS only on actions", () => {
    const board = overallBoard([]);
    expect(teamOf(card({ team: "payments" }), board)).toBe("Payments");
    expect(teamOf(card({ team: "Nobody" }), board)).toBeUndefined();
    expect(teamOf(card({ team: "C".repeat(61) }), board)).toBeUndefined();
    expect(teamOf(card({ team: ALL_TEAMS }), board)).toBeUndefined();
    expect(teamOf(card({ team: ALL_TEAMS, isActionItem: true }), board)).toBe(ALL_TEAMS);
    expect(teamOf(card({ team: "Checkout" }), teamBoard([]))).toBeUndefined();
    expect(teamLabel(ALL_TEAMS)).toBe("All teams");
  });

  it("says why a list of teams can't start an overall retro", () => {
    expect(overallTeamsProblem(["Checkout", "Payments"])).toBeNull();
    expect(overallTeamsProblem(["Checkout"])).toBe("Add at least 2 teams.");
    expect(overallTeamsProblem(["Checkout", "checkout"])).toContain("is there twice");
    expect(overallTeamsProblem(["Checkout", "*"])).toBe(
      "“*” can't be a team's name: give each team a name of up to 60 characters, with a letter or a number."
    );
    // The one that fails is named, its first 40 characters quoted.
    const long = `Waiting on legal ${"review ".repeat(8)}`;
    expect(overallTeamsProblem(["Checkout", long, "Data"])).toBe(
      `“${long.trim().slice(0, 39).trimEnd()}…” can't be a team's name: give each team a name of up to 60 characters, with a letter or a number.`
    );
    expect(overallTeamsProblem(["Checkout", "  ", "Data"])).toBe(
      "Give each team a name of up to 60 characters, with a letter or a number."
    );
    expect(overallTeamsProblem(["Checkout", 7])).toBe(
      "Give each team a name of up to 60 characters, with a letter or a number."
    );
    expect(overallTeamsProblem(Array.from({ length: 13 }, (_, i) => `T${i}`))).toBe(
      "Add at most 12 teams."
    );
  });

  it("starts a board with valid teams only", () => {
    expect(blankRetroBoard(OVERALL_RETRO_FORMAT, { teams: TEAMS }).teams).toEqual(TEAMS);
    expect("teams" in blankRetroBoard(OVERALL_RETRO_FORMAT, { teams: ["One"] })).toBe(false);
    expect("teams" in blankRetroBoard(retroFormats[0])).toBe(false);
  });
});

describe("raised by more than one team", () => {
  it("finds the words cards of two or more teams share", () => {
    const board = overallBoard([
      card({ id: "a", team: "Checkout", text: "Test environments are booked out" }),
      card({ id: "b", team: "Payments", text: "We wait for test environments" }),
      card({ id: "c", team: "Data", text: "Schema changes arrive late" }),
    ]);
    const [theme, ...rest] = sharedThemes(board);
    expect(rest).toEqual([]);
    expect(theme.teams).toEqual(["Checkout", "Payments"]);
    expect(theme.cardIds).toEqual(["a", "b"]);
    expect(sharedThemeLine(theme)).toBe(`Raised by 2 teams: ${theme.name}`);
  });

  it("leaves out cards with no team, action items and ALL_TEAMS", () => {
    const board = overallBoard([
      card({ team: "Checkout", text: "Flaky pipelines" }),
      card({ text: "Flaky pipelines again" }),
      card({ team: "Payments", text: "Flaky pipelines too", isActionItem: true }),
      card({ team: ALL_TEAMS, text: "Flaky pipelines everywhere", isActionItem: true }),
      card({ team: "Nobody", text: "Flaky pipelines here" }),
    ]);
    expect(sharedThemes(board)).toEqual([]);
  });

  it("has one shared theme in the example, from two of its nine cards", () => {
    const example = { ...buildOverallExample(), id: RETRO_CURRENT_ID } as RetroBoard;
    expect(example.teams).toHaveLength(3);
    expect(example.cards).toHaveLength(9);
    const themes = sharedThemes(example);
    expect(themes).toHaveLength(1);
    expect(themes[0].cardIds).toHaveLength(2);
    expect(themes[0].teams).toEqual(["Checkout", "Payments"]);
  });

  it("tells the overall example's board by its made-up teams, for Clear example", () => {
    const example = buildOverallExample();
    expect(isOverallExampleBoard(example)).toBe(true);
    expect(isOverallExampleBoard({ ...example, teams: ["data", " Checkout ", "PAYMENTS"] })).toBe(
      true
    );
    expect(isOverallExampleBoard({ ...example, teams: ["Checkout", "Payments"] })).toBe(false);
    expect(isOverallExampleBoard({ ...example, teams: [...TEAMS.slice(0, 2), "Search"] })).toBe(
      false
    );
    expect(isOverallExampleBoard({ format: retroFormats[0], teams: example.teams })).toBe(false);
  });

  it("words a theme's card, within a card's length", () => {
    expect(themeCardText("Test environments", ["Checkout", "Payments", "Data"])).toBe(
      "Test environments (raised by Checkout, Payments and Data)"
    );
    expect(themeCardText("x".repeat(600), ["A1", "B2"]).length).toBeLessThanOrEqual(500);
  });

  it("summarises the board for list_state, and nothing for a team's retro", () => {
    const board = overallBoard([
      card({ team: "Checkout", text: "Test environments booked" }),
      card({ team: "Payments", text: "Test environments missing" }),
      card({ team: ALL_TEAMS, isActionItem: true }),
      card({}),
    ]);
    const s = overallSummary(board);
    expect(s?.teams).toEqual(TEAMS);
    expect(s?.byTeam).toEqual([
      { team: "Checkout", cards: 1 },
      { team: "Payments", cards: 1 },
      { team: "Data", cards: 0 },
      { team: ALL_TEAMS, cards: 1 },
      { team: null, cards: 1 },
    ]);
    expect(s?.shared).toHaveLength(1);
    expect(overallSummary(teamBoard([card()]))).toBeNull();
  });
});

describe("a team's items and our last retro's top 3", () => {
  it("reads one item per line, at most 5, each within a card", () => {
    expect(teamItemLines(" One \n\n Two  words ")).toEqual({
      ok: true,
      lines: ["One", "Two words"],
    });
    expect(teamItemLines("  \n ")).toEqual({
      ok: false,
      error: "Write at least one item, one per line.",
    });
    expect(teamItemLines("1\n2\n3\n4\n5\n6")).toEqual({
      ok: false,
      error: "Add at most 5 items at a time.",
    });
    expect(teamItemLines("x".repeat(501))).toMatchObject({ ok: false });
  });

  it("offers the three most-voted cards of our newest team retro, not actions", () => {
    const ours = teamBoard(
      [
        teamCard({ id: "low", text: "Low", votes: 1 }),
        teamCard({ id: "top", text: "Top", votes: 2 }),
        teamCard({ id: "child", text: "Child", votes: 3, groupedWith: "low" }),
        teamCard({ id: "act", text: "Act", votes: 9, isActionItem: true }),
        teamCard({ id: "mid", text: "Mid", votes: 2 }),
        teamCard({ id: "zero", text: "Zero" }),
      ],
      { id: "retro:a", archivedAt: "2026-11-01T10:00:00Z" }
    );
    const overall = overallBoard([card({ text: "Elsewhere", votes: 20 })], {
      id: "retro:b",
      archivedAt: "2026-11-20T10:00:00Z",
    });
    const top = lastRetroTopItems([ours, overall]);
    expect(top?.retro.id).toBe("retro:a");
    // "Low" carries its grouped card's 3 votes; equal votes keep the board's order.
    expect(top?.items.map((i) => [i.id, i.votes])).toEqual([
      ["low", 4],
      ["top", 2],
      ["mid", 2],
    ]);
    expect(lastRetroTopItems([overall])).toBeNull();
  });

  it("reads the cards as the page draws them: no groupedWith is top-level, no votes is 0", () => {
    // As an older write could store them, before master tidied the fields.
    const without = (c: RetroCard, key: "groupedWith" | "votes") => {
      const stored: Record<string, unknown> = { ...c };
      delete stored[key];
      return stored as unknown as RetroCard;
    };
    const ours = teamBoard(
      [
        without(teamCard({ id: "quiet", text: "Quiet" }), "votes"),
        teamCard({ id: "b", text: "B", votes: 2 }),
        teamCard({ id: "c", text: "C", votes: 1 }),
        without(teamCard({ id: "kid", text: "Kid", groupedWith: "c" }), "votes"),
        without(teamCard({ id: "most", text: "Most", votes: 6 }), "groupedWith"),
      ],
      { id: "retro:a", archivedAt: "2026-11-01T10:00:00Z" }
    );
    expect(lastRetroTopItems([ours])?.items.map((i) => [i.id, i.votes])).toEqual([
      ["most", 6],
      ["b", 2],
      ["c", 1],
    ]);
    // The card without votes counts 0 and sorts last, not first.
    expect(lastRetroTopItems([ours], 4)?.items.map((i) => [i.id, i.votes])).toEqual([
      ["most", 6],
      ["b", 2],
      ["c", 1],
      ["quiet", 0],
    ]);
  });

  it("leaves out the cards the page never draws, and their votes", () => {
    const ours = teamBoard(
      [
        teamCard({ id: "a", text: "A", votes: 2 }),
        card({ id: "b", columnKey: "stop", text: "B", votes: 3 }),
        // A column the format doesn't have: stored, never drawn.
        card({ id: "orph", columnKey: "gone", text: "Orphan", votes: 9 }),
        // Under A, but in another column: never drawn, so A doesn't get its votes.
        card({ id: "far", columnKey: "continue", text: "Far", votes: 5, groupedWith: "a" }),
        // Under A in A's column: drawn under it, so its votes count.
        teamCard({ id: "near", text: "Near", votes: 4, groupedWith: "a" }),
      ],
      { id: "retro:a", archivedAt: "2026-11-01T10:00:00Z" }
    );
    // The page's own reader agrees on which cards it never draws.
    expect(retroCardCounts(ours).undrawnCards.map((c) => c.id)).toEqual(["orph", "far"]);
    expect(lastRetroTopItems([ours])?.items.map((i) => [i.id, i.votes])).toEqual([
      ["a", 6],
      ["b", 3],
    ]);
  });

  it("knows a card already on the board for a team", () => {
    const board = overallBoard([card({ team: "Checkout", text: "Flaky  tests" })]);
    expect(onBoardFor(board, "Checkout", "flaky tests")).toBe(true);
    expect(onBoardFor(board, "Payments", "flaky tests")).toBe(false);
  });
});

describe("the team filter and the cards by team", () => {
  const cards = [
    card({ id: "p", team: "Checkout" }),
    card({ id: "kid", groupedWith: "p" }),
    card({ id: "q" }),
    card({ id: "r", team: "Payments", groupedWith: "q" }),
    card({ id: "a", team: ALL_TEAMS, isActionItem: true }),
  ];

  it("shows whole groups that carry the team", () => {
    expect(cardsForTeam(cards, TEAMS, "Checkout").map((c) => c.id)).toEqual(["p", "kid"]);
    expect(cardsForTeam(cards, TEAMS, "Payments").map((c) => c.id)).toEqual(["q", "r"]);
    expect(cardsForTeam(cards, TEAMS, ALL_TEAMS).map((c) => c.id)).toEqual(["a"]);
    expect(cardsForTeam(cards, TEAMS, NO_TEAM_FILTER).map((c) => c.id)).toEqual([
      "p",
      "kid",
      "q",
      "r",
    ]);
    expect(cardsForTeam(cards, TEAMS, "")).toHaveLength(cards.length);
  });

  it("groups cards by team, then all teams, then none", () => {
    const groups = cardsByTeam(overallBoard(cards));
    expect(groups.map((g) => [g.team, g.cards.map((c) => c.id)])).toEqual([
      ["Checkout", ["p"]],
      ["Payments", ["r"]],
      ["Data", []],
      [ALL_TEAMS, ["a"]],
      ["", ["kid", "q"]],
    ]);
  });
});

describe("what Amr reads, and how his themes come back", () => {
  it("sends the most-voted tagged cards that aren't actions, by ref and team place", () => {
    const board = overallBoard([
      card({ id: "x", team: "Data", text: "Low", votes: 1 }),
      card({ id: "y", team: "Checkout", text: "High  card", votes: 5 }),
      card({ id: "z", text: "No team", votes: 9 }),
      card({ id: "w", team: "Payments", isActionItem: true, votes: 9 }),
    ]);
    const read = overallThemesInput(board);
    expect(read?.input).toEqual({
      teams: TEAMS,
      cards: [
        { ref: "c1", team: 0, text: "High card" },
        { ref: "c2", team: 2, text: "Low" },
      ],
    });
    expect(read?.refs.get("c1")).toBe("y");
    expect(read?.more).toBe(false);
    expect(overallThemesInput(teamBoard([card()]))).toBeNull();
  });

  it("cuts each card and reads the 80 most-voted, saying there are more", () => {
    const cards = Array.from({ length: OVERALL_AI_CARDS_MAX + 5 }, (_, i) =>
      card({ team: TEAMS[i % 3], text: "w".repeat(300), votes: i })
    );
    const read = overallThemesInput(overallBoard(cards))!;
    expect(read.input.cards).toHaveLength(OVERALL_AI_CARDS_MAX);
    expect(read.more).toBe(true);
    expect(read.input.cards[0].text).toHaveLength(OVERALL_AI_TEXT_MAX);
    expect(read.input.cards[0].text.endsWith("…")).toBe(true);
    expect(read.refs.get("c1")).toBe(cards[cards.length - 1].id);
  });

  it("drops unknown refs and themes from fewer than two teams", () => {
    const board = overallBoard([
      card({ id: "a", team: "Checkout", text: "One" }),
      card({ id: "b", team: "Payments", text: "Two" }),
      card({ id: "c", team: "Checkout", text: "Three" }),
    ]);
    const { refs } = overallThemesInput(board)!;
    const back = Array.from(refs.entries());
    const ref = (id: string) => back.find(([, cid]) => cid === id)![0];
    const found = themesFromOverallAi(board, refs, [
      { name: " Shared  thing ", cardRefs: [ref("a"), ref("b"), "c99"], why: "Both wait." },
      { name: "One team", cardRefs: [ref("c"), ref("a")] },
      { name: "", cardRefs: [ref("c"), ref("b")] },
    ]);
    expect(found).toEqual([
      {
        name: "Shared thing",
        teams: ["Checkout", "Payments"],
        cardIds: ["a", "b"],
        why: "Both wait.",
      },
    ]);
  });
});

describe("never a team's retro", () => {
  const sprint: Sprint = {
    id: "s1",
    name: "Sprint 1",
    startDate: "2026-11-02",
    endDate: "2026-11-13",
    status: "completed",
  } as Sprint;

  it("is no sprint's retro, current or archived", () => {
    const current = overallBoard([card({ team: "Checkout" })], { sprintId: "s1" });
    const archived = overallBoard([card()], {
      id: "retro:x",
      archivedAt: "2026-11-14T10:00:00Z",
    });
    expect(retroFor([current, archived], sprint, [sprint], "2026-11-14")).toEqual({});
    expect(nextRetroSprint([archived], [sprint], "2026-11-14")?.id).toBe("s1");
  });

  it("is followed only by the next overall retro", () => {
    const team = teamBoard([card()], { id: "retro:t", archivedAt: "2026-11-01T10:00:00Z" });
    const overall = overallBoard([card()], { id: "retro:o", archivedAt: "2026-11-20T10:00:00Z" });
    expect(newestArchivedRetro([team, overall])?.id).toBe("retro:t");
    expect(newestArchivedRetro([team, overall], { overall: true })?.id).toBe("retro:o");
    expect(newestArchivedRetro([overall])).toBeUndefined();
  });

  it("stays out of the recurring themes, Surprise me and the facts' follow-through", () => {
    const team = teamBoard([card({ text: "Flaky tests" })], {
      id: "retro:t",
      archivedAt: "2026-11-01T10:00:00Z",
    });
    const overall = overallBoard(
      [card({ text: "Flaky tests", team: "Data" }), card({ isActionItem: true })],
      { id: "retro:o", archivedAt: "2026-11-12T10:00:00Z" }
    );
    expect(archivedCards([team, overall]).map((a) => a.board.id)).toEqual(["retro:t"]);
    expect(archivedRetroCount([team, overall])).toBe(1);
    expect(recentFormatIds([team, overall])).toEqual([retroFormats[0].id]);
    expect(formatsFromBoards([overall])).toEqual([]);
    const facts = retroFacts({
      sprint,
      sprints: [sprint],
      stories: [],
      goals: [],
      impediments: [],
      moodEntries: [],
      moodPulses: [],
      retroBoards: [
        { ...team, cards: [card({ isActionItem: true })], archivedAt: "2026-10-30T10:00:00Z" },
        overall,
      ],
      kudos: [],
      today: "2026-11-14",
    });
    expect(facts.followThrough?.boardId).toBe("retro:t");
  });

  it("takes a hand-off in its own columns, by tone", () => {
    expect(retroColumnFor(OVERALL_RETRO_FORMAT, "concern")).toBe("between-us");
    expect(retroColumnFor(OVERALL_RETRO_FORMAT, "appreciation")).toBe("across-helps");
    expect(retroColumnFor(OVERALL_RETRO_FORMAT, "question")).toBe("system");
    // Appending keeps every team format's pick.
    for (const f of retroFormats) {
      expect(["between-us", "across-helps", "system"]).not.toContain(retroColumnFor(f, "concern"));
    }
  });

  it("opens with a line for the teams", () => {
    expect(retroVerdict(overallBoard([]))).toBe("No cards yet: add each team's top items.");
  });

  it("keeps team tags on the host's board: a live room's snapshot carries none", () => {
    const board = overallBoard([
      card({ team: "Checkout", text: "Shared envs" }),
      card({ team: ALL_TEAMS, text: "One calendar", isActionItem: true }),
    ]);
    const snap = toRoomSnapshot(board, {
      by: "host",
      seq: 1,
      endsAt: Date.now() + 60_000,
      members: [{ id: "host", name: "Hana" }],
      votesUsed: {},
      timer: { running: false, remaining: 300 },
      now: Date.now(),
      hideWhileWriting: false,
      votesPerPerson: 3,
    });
    expect(snap.cards).toHaveLength(2);
    const json = JSON.stringify(snap);
    expect(json).not.toContain("Checkout");
    expect(json).not.toContain('"team');
  });
});

describe("the exports", () => {
  const board = overallBoard([
    card({ id: "a", team: "Checkout", text: "Test environments booked", votes: 2 }),
    card({ id: "b", team: "Payments", text: "Test environments missing" }),
    card({ id: "act", team: ALL_TEAMS, text: "One calendar", isActionItem: true, assignee: "Ana" }),
    card({ id: "act2", text: "Ask platform", isActionItem: true }),
  ]);

  it("adds the teams, what's shared and each action's team to the Markdown", () => {
    const md = toMarkdown(board, new Date("2026-12-01T10:00:00Z"));
    expect(md).toContain("## Teams\n\nCheckout, Payments and Data.");
    expect(md).toContain("### Checkout\n\n- Test environments booked (2 votes)");
    expect(md).toContain("### Data\n\nNo cards.");
    expect(md).toContain("### All teams\n\n- Action: One calendar");
    expect(md).toContain("## Raised by more than one team");
    expect(md).toContain("Raised by 2 teams:");
    expect(md).toContain("- One calendar — Owner: Ana — Team: All teams");
    expect(md).toContain("- Ask platform — No owner yet — Team: No team yet");
    // The credit closes the overall sections, once; no board stores it.
    expect(md.split(overallRetroCreditLine())).toHaveLength(2);
    expect(JSON.stringify(board)).not.toContain("LeSS");
  });

  it("leaves a team's retro's Markdown as it was", () => {
    const md = toMarkdown(
      teamBoard([card({ team: "Checkout", isActionItem: true, text: "Fix" })], { teams: TEAMS }),
      new Date("2026-12-01T10:00:00Z")
    );
    expect(md).not.toContain("## Teams");
    expect(md).not.toContain("Team:");
  });

  it("keeps the teams and each card's team in the JSON on an overall retro only", () => {
    const json = buildExportJson(board);
    expect(json.teams).toEqual(TEAMS);
    const flat = json.columns.flatMap((c) => c.cards);
    expect(flat.find((c) => c.text === "Test environments booked")?.team).toBe("Checkout");
    expect(flat.find((c) => c.text === "One calendar")?.team).toBe(ALL_TEAMS);
    expect("team" in (flat.find((c) => c.text === "Ask platform") ?? {})).toBe(false);
    const other = buildExportJson(teamBoard([card({ team: "Checkout" })], { teams: TEAMS }));
    expect("teams" in other).toBe(false);
    expect(other.columns.flatMap((c) => c.cards).some((c) => "team" in c)).toBe(false);
  });

  it("carries the teams in a share link, and the import keeps them and each card's team", () => {
    const state = buildShareState(board);
    expect(state.teams).toEqual(TEAMS);
    const read = readRetro(JSON.parse(JSON.stringify(state)));
    expect(read?.teams).toEqual(TEAMS);
    expect(read?.cards.find((c) => c.id === "a")?.team).toBe("Checkout");
    expect(read?.cards.find((c) => c.id === "act")?.team).toBe(ALL_TEAMS);
    expect(isOverallRetro(read)).toBe(true);
    expect("teams" in buildShareState(teamBoard([]))).toBe(false);
  });

  it("drops a linked team past 60 characters, and teams that aren't valid", () => {
    const read = readRetro({
      format: { name: "Overall", columns: [{ key: "system", label: "System" }] },
      cards: [{ id: "x", columnKey: "system", text: "t", votes: 0, team: "T".repeat(61) }],
      teams: ["Only"],
    });
    expect(read).not.toBeNull();
    expect("team" in read!.cards[0]).toBe(false);
    expect("teams" in read!).toBe(false);
  });
});
