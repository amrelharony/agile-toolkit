/**
 * A grouped problem counts with all of its votes: the verdict, the Discuss
 * order, the big screen, the export, Amr's list and the AI prompt put it
 * where the team's votes do, and taking the group apart gives each card its
 * own votes back.
 */

import { describe, expect, it } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { retroFormats } from "@/lib/constants/retro-formats";
import { generateRetroPrompts } from "@/lib/ai-prompts/retro";
import { groupCardUnder, votesWithGroup } from "@/lib/retro/cards";
import { leanTopics } from "@/lib/retro/lean-coffee";
import { RetroCardItem } from "@/app/(tools)/retro/components/retro-card-item";
import { sortedByVotes } from "@/app/(tools)/retro/helpers";
import { toMarkdown } from "@/app/(tools)/retro/markdown";
import { RetroBigScreenRound } from "@/app/(tools)/retro/room/big-screen";
import type { BoardState, RetroCard } from "@/app/(tools)/retro/types";
import { retroVerdict } from "@/app/(tools)/retro/verdict";

const format = retroFormats.find((f) => f.id === "start-stop-continue")!;
const card = (
  id: string,
  columnKey: string,
  text: string,
  votes: number,
  over: Partial<RetroCard> = {}
): RetroCard => ({
  id,
  columnKey,
  text,
  votes,
  groupedWith: null,
  isActionItem: false,
  assignee: "",
  discussing: false,
  ...over,
});
/** One problem on three cards (3 + 2 + 2 votes), and one card with 4. */
const cards = [
  card("standup", "stop", "Standup runs long", 4),
  card("flaky", "stop", "Flaky tests block the pipeline", 3),
  card("ci", "stop", "CI fails at random", 2, { groupedWith: "flaky" }),
  card("rerun", "stop", "We re-run the build every morning", 2, { groupedWith: "flaky" }),
  card("pair", "start", "Pair on the first story", 1),
];
const board = (phase: BoardState["phase"], list: RetroCard[] = cards): BoardState =>
  ({
    format,
    cards: list,
    phase,
    timerSeconds: 0,
    timerRunning: false,
    timerPreset: 0,
    votesPerPerson: 5,
  }) as unknown as BoardState;
const apart = cards.map((c) => ({ ...c, groupedWith: null }));

describe("a group's votes", () => {
  it("are its top card's and the cards' under it; a grouped card has its own", () => {
    const votes = votesWithGroup(cards);
    expect(cards.map(votes)).toEqual([4, 7, 2, 2, 1]);
    expect(apart.map(votesWithGroup(apart))).toEqual([4, 3, 2, 2, 1]);
    // Cards written without votes, or with one that isn't a count, add nothing.
    expect(
      votesWithGroup([{ id: "a" }, { id: "b", groupedWith: "a", votes: "2" }])({ id: "a" })
    ).toBe(2);
    expect(
      votesWithGroup([
        { id: "a", votes: -3 },
        { id: "b", groupedWith: "a", votes: "lots" },
      ])({
        id: "a",
        votes: -3,
      })
    ).toBe(0);
  });

  it("are the ones a Lean Coffee topic already had", () => {
    expect(leanTopics(cards).map((t) => [t.id, t.votes])).toEqual([
      ["standup", 4],
      ["flaky", 7],
      ["pair", 1],
    ]);
  });
});

describe("where the board names a leader", () => {
  it("says so in Vote and in Discuss, and the total stays the votes cast", () => {
    expect(retroVerdict(board("vote"))).toBe(
      "12 votes cast; “Flaky tests block the pipeline” leads with 7."
    );
    expect(retroVerdict(board("discuss"))).toBe(
      "Discuss “Flaky tests block the pipeline” first (7 votes)."
    );
    // Apart again, the single card leads with its own 4.
    expect(retroVerdict(board("discuss", apart))).toBe(
      "Discuss “Standup runs long” first (4 votes)."
    );
  });

  it("ties on group totals", () => {
    const tied = cards.map((c) => (c.id === "standup" ? { ...c, votes: 7 } : c));
    expect(retroVerdict(board("discuss", tied))).toBe(
      "“Standup runs long” and “Flaky tests block the pipeline” tie at 7 votes: start with either."
    );
  });

  it("orders the column, the big screen and the export the same way", () => {
    expect(sortedByVotes(cards).map((c) => c.id)).toEqual([
      "flaky",
      "standup",
      "ci",
      "rerun",
      "pair",
    ]);
    // A column sorted alone still counts the whole board's groups.
    const stop = cards.filter((c) => c.columnKey === "stop" && c.groupedWith === null);
    expect(sortedByVotes(stop, cards).map((c) => c.id)).toEqual(["flaky", "standup"]);

    render(<RetroBigScreenRound board={board("discuss")} />);
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "Flaky tests block the pipeline7 votes",
      "Standup runs long4 votes",
      "Pair on the first story1 vote",
    ]);

    const md = toMarkdown(board("actions"), new Date(2026, 11, 23));
    expect(md).toContain(
      "- **Most votes:** Flaky tests block the pipeline (7 votes, Stop); Standup runs long (4 votes, Stop); Pair on the first story (1 vote, Start)"
    );
    expect(md).toContain(
      "- Flaky tests block the pipeline (7 votes with its group)\n  - CI fails at random (2 votes)\n  - We re-run the build every morning (2 votes)\n- Standup runs long (4 votes)"
    );
  });

  it("tells the AI which topic had the votes, with the cards under it", () => {
    const [insights] = generateRetroPrompts({
      formatName: format.name,
      columns: format.columns,
      cards,
    });
    expect(insights.prompt).toContain(
      "- [7 votes with its group] Flaky tests block the pipeline\n  - [2 votes] CI fails at random\n  - [2 votes] We re-run the build every morning\n- [4 votes] Standup runs long"
    );
    expect(insights.prompt).toContain("with 12 total votes");
  });
});

describe("the card at the top of a group", () => {
  const column = format.columns.find((c) => c.key === "stop")!;
  const show = (id: string, phase: BoardState["phase"], all = cards) =>
    render(
      <RetroCardItem
        card={all.find((c) => c.id === id)!}
        allCards={all}
        column={column}
        phase={phase}
        canVote
        onVote={() => {}}
        onDelete={() => {}}
        onGroup={() => {}}
        onToggleAction={() => {}}
        onAssigneeChange={() => {}}
        onToggleDiscussing={() => {}}
      />
    );
  const LINE = "7 votes with the 2 cards grouped here";

  it("says what the group makes together once voting starts, beside its own votes", async () => {
    for (const phase of ["vote", "discuss", "actions"] as const) {
      const { unmount } = show("flaky", phase);
      expect(screen.getByText(LINE)).toBeInTheDocument();
      if (phase === "vote") {
        expect(screen.getByRole("button", { name: "3 votes, vote for this card" })).toBeEnabled();
      } else {
        expect(screen.queryByRole("button", { name: /vote for this card/ })).toBeNull();
        await waitFor(() => expect(screen.getByText("3")).toBeVisible());
        expect(screen.getByText("3 votes")).toBeInTheDocument();
      }
      unmount();
    }
    show("flaky", "write");
    expect(screen.queryByText(LINE)).toBeNull();
  });

  it("says one vote as one vote", () => {
    const pair = [
      { ...cards.find((c) => c.id === "flaky")!, votes: 0 },
      { ...cards.find((c) => c.id === "ci")!, votes: 1 },
    ];
    show("flaky", "discuss", pair);
    expect(screen.getByText("1 vote with the card grouped here")).toBeInTheDocument();
  });

  it("adds nothing on a card alone or on a grouped one", () => {
    for (const id of ["standup", "ci"]) {
      const { unmount } = show(id, "discuss");
      expect(screen.queryByText(/grouped here/)).toBeNull();
      unmount();
    }
  });
});

describe("a board with no groups", () => {
  it("reads as it did", () => {
    expect(retroVerdict(board("vote", apart))).toBe(
      "12 votes cast; “Standup runs long” leads with 4."
    );
    expect(sortedByVotes(apart).map((c) => c.votes)).toEqual([4, 3, 2, 2, 1]);
    expect(toMarkdown(board("actions", apart), new Date(2026, 11, 23))).not.toContain("group");
  });

  it("keeps each card's own count when one is grouped", () => {
    const grouped = groupCardUnder(apart, "ci", "flaky");
    expect(grouped?.map((c) => c.votes)).toEqual(apart.map((c) => c.votes));
  });
});
