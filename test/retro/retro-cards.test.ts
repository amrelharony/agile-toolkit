/**
 * lib/retro/cards: retro cards counted the way the Retro page draws them,
 * shared by the page's header and tool.retro.list_state.
 *
 *   1. the example board: 8 stored, 7 at the top of a column (the header),
 *      1 grouped, every column in order with its badge's number;
 *   2. a card written without groupedWith is top-level, as the page now
 *      draws it;
 *   3. never drawn: a column the format doesn't have, or grouped under a
 *      card that is missing, itself grouped or in another column;
 *   4. a format with no columns calls no key wrong (add_card's rule);
 *   4b. withDrawnFields and drawnCards: the cards the page's parts
 *      and its numbers read, with a missing groupedWith as null;
 *   5. withCardDefaults fills the fields the page reads, never refusing;
 *   6. groupCardUnder moves a card's own grouped cards with it.
 */

import { describe, expect, it } from "vitest";
import {
  drawnCards,
  groupCardUnder,
  retroCardCounts,
  withCardDefaults,
  voteCount,
  withDrawnFields,
  withRetroCardDefaults,
} from "@/lib/retro/cards";
import { retroFormats } from "@/lib/constants/retro-formats";
import { buildExample } from "@/app/(tools)/retro/example";
import type { RetroBoard, RetroCard } from "@/lib/stores/workspace-types";

const SSC = retroFormats.find((f) => f.id === "start-stop-continue")!;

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

const board = (cards: RetroCard[], format = SSC) => ({ format, cards });

describe("retroCardCounts", () => {
  it("counts the example board as the page draws it", () => {
    const counts = retroCardCounts(buildExample());
    expect(counts).toMatchObject({ total: 8, topLevel: 7, grouped: 1, undrawn: 0, example: 8 });
    expect(counts.byColumn).toEqual([
      { columnKey: "start", label: "Start", count: 3, grouped: 0 },
      { columnKey: "stop", label: "Stop", count: 3, grouped: 1 },
      { columnKey: "continue", label: "Continue", count: 2, grouped: 0 },
    ]);
  });

  it("lists every column in the format's order, empty ones too", () => {
    const counts = retroCardCounts(board([card("a", "continue")]));
    expect(counts.byColumn.map((c) => [c.columnKey, c.count])).toEqual([
      ["start", 0],
      ["stop", 0],
      ["continue", 1],
    ]);
  });

  it("counts a card written without groupedWith as top-level", () => {
    const loose = { ...card("a", "start") } as Partial<RetroCard>;
    delete loose.groupedWith;
    const counts = retroCardCounts(board([loose as RetroCard, card("b", "start")]));
    expect(counts).toMatchObject({ total: 2, topLevel: 2, grouped: 0, undrawn: 0 });
  });

  it("names the cards that are stored but never drawn", () => {
    const counts = retroCardCounts(
      board([
        card("top", "start"),
        card("child", "start", { groupedWith: "top" }),
        card("grandchild", "start", { groupedWith: "child" }),
        card("lost", "start", { groupedWith: "gone" }),
        card("across", "stop", { groupedWith: "top" }),
        card("self", "stop", { groupedWith: "self" }),
        card("orphan", "kudos"),
      ])
    );
    expect(counts).toMatchObject({ total: 7, topLevel: 1, grouped: 1, undrawn: 5 });
    expect(counts.undrawnCards.map((c) => c.id)).toEqual([
      "grandchild",
      "lost",
      "across",
      "self",
      "orphan",
    ]);
    // The badges count every card in the column; the orphan key comes last.
    expect(counts.byColumn).toEqual([
      { columnKey: "start", label: "Start", count: 4, grouped: 1 },
      { columnKey: "stop", label: "Stop", count: 2, grouped: 0 },
      { columnKey: "continue", label: "Continue", count: 0, grouped: 0 },
      { columnKey: "kudos", label: null, count: 1, grouped: 0, orphan: true },
    ]);
  });

  it("calls no key wrong when the format lists no columns, as add_card accepts any", () => {
    const counts = retroCardCounts({
      format: { columns: [] },
      cards: [card("a", "good"), card("b", "good", { groupedWith: "a" }), card("c", "bad")],
    });
    expect(counts).toMatchObject({ topLevel: 2, grouped: 1, undrawn: 0 });
    expect(counts.byColumn).toEqual([
      { columnKey: "good", label: null, count: 2, grouped: 1 },
      { columnKey: "bad", label: null, count: 1, grouped: 0 },
    ]);
  });

  it("reads a board with no cards or no format", () => {
    expect(retroCardCounts({})).toMatchObject({ total: 0, topLevel: 0, byColumn: [] });
  });

  it("matches a grouped card to its parent as the page does, an id stored as a number too", () => {
    // The page draws a grouped card under the card whose id === its
    // groupedWith: a number under the same number, never under its text.
    const cards = [
      { id: 7, columnKey: "start", text: "a", groupedWith: null },
      { id: 8, columnKey: "start", text: "b", groupedWith: 7 },
      { id: "9", columnKey: "start", text: "c", groupedWith: "7" },
    ] as unknown as RetroCard[];
    const counts = retroCardCounts(board(cards));
    expect(counts).toMatchObject({ topLevel: 1, grouped: 1, undrawn: 1 });
    expect(counts.undrawnCards.map((c) => c.id)).toEqual(["9"]);
  });
});

describe("withDrawnFields and drawnCards", () => {
  it("reads a missing or empty groupedWith as null and leaves every other card as it is", () => {
    const loose = { ...card("loose", "stop") } as Partial<RetroCard>;
    delete loose.groupedWith;
    const a = card("a", "start");
    const b = card("b", "start", { groupedWith: "a" });
    const read = withDrawnFields([
      a,
      b,
      loose as RetroCard,
      card("e", "stop", { groupedWith: "" }),
    ]);
    expect(read.map((c) => [c.id, c.groupedWith])).toEqual([
      ["a", null],
      ["b", "a"],
      ["loose", null],
      ["e", null],
    ]);
    // Untouched cards keep their identity, and a board needing nothing keeps its array.
    expect(read[0]).toBe(a);
    expect(read[1]).toBe(b);
    const tidy = [a, b];
    expect(withDrawnFields(tidy)).toBe(tidy);
  });

  it("reads votes as a count the vote buttons can add to, never undefined or NaN", () => {
    const sent = [
      { id: "none", columnKey: "start", text: "a", groupedWith: null },
      { id: "text", columnKey: "start", text: "b", groupedWith: null, votes: "3" },
      { id: "nan", columnKey: "start", text: "c", groupedWith: null, votes: Number.NaN },
      { id: "neg", columnKey: "start", text: "d", groupedWith: null, votes: -2 },
    ] as unknown as RetroCard[];
    expect(withDrawnFields(sent).map((c) => c.votes)).toEqual([0, 3, 0, 0]);
    expect(drawnCards(board(sent)).map((c) => c.votes)).toEqual([0, 3, 0, 0]);
    expect([undefined, null, "lots", true, 2.5, "4"].map(voteCount)).toEqual([0, 0, 0, 0, 2.5, 4]);
  });

  it("keeps the cards the page draws, so every number counts what the reader sees", () => {
    const loose = { ...card("loose", "stop") } as Partial<RetroCard>;
    delete loose.groupedWith;
    const b = board([
      card("a", "start", { votes: 2, isActionItem: true }),
      card("under-a", "start", { votes: 1, groupedWith: "a" }),
      loose as RetroCard,
      card("orphan", "kudos", { votes: 5, isActionItem: true }),
      card("lost", "start", { groupedWith: "gone", votes: 4, isActionItem: true }),
    ]);
    const kept = drawnCards(b);
    expect(kept.map((c) => [c.id, c.groupedWith])).toEqual([
      ["a", null],
      ["under-a", "a"],
      ["loose", null],
    ]);
    const counts = retroCardCounts(b);
    expect(kept.filter((c) => c.groupedWith === null)).toHaveLength(counts.topLevel);
    expect(kept).toHaveLength(counts.topLevel + counts.grouped);
    // Votes and actions on a card the page never draws don't count.
    expect(kept.reduce((n, c) => n + c.votes, 0)).toBe(3);
    expect(kept.filter((c) => c.isActionItem)).toHaveLength(1);
    // A format with no columns calls no key wrong.
    expect(drawnCards({ format: { columns: [] }, cards: [card("x", "any")] })).toHaveLength(1);
    // A board with nothing hidden keeps its array.
    const tidy = board([card("a", "start")]);
    expect(drawnCards(tidy)).toBe(tidy.cards);
  });
});

describe("withCardDefaults", () => {
  it("fills what a generic write left out and keeps the rest", () => {
    const written = {
      id: "c1",
      columnKey: "start",
      text: "Pair more",
      dueDate: "2026-12-10",
    } as unknown as RetroCard;
    expect(withCardDefaults(written)).toEqual({
      id: "c1",
      columnKey: "start",
      text: "Pair more",
      dueDate: "2026-12-10",
      votes: 0,
      groupedWith: null,
      isActionItem: false,
      assignee: "",
      discussing: false,
    });
  });

  it("keeps good values and replaces ones it can't read", () => {
    const kept = card("c1", "start", {
      votes: 3,
      groupedWith: "p",
      isActionItem: true,
      assignee: "Sam",
      discussing: true,
    });
    expect(withCardDefaults(kept)).toEqual(kept);
    const odd = {
      id: "",
      columnKey: "start",
      text: { words: "x" },
      votes: "many",
      groupedWith: "",
      isActionItem: "yes",
      assignee: null,
      discussing: 1,
    } as unknown as RetroCard;
    const fixed = withCardDefaults(odd);
    expect(fixed).toMatchObject({
      text: "",
      votes: 0,
      groupedWith: null,
      isActionItem: false,
      assignee: "",
      discussing: false,
    });
    expect(fixed.id).toMatch(/\S/);
  });

  it("converts what a model sent as the wrong kind instead of dropping it", () => {
    // Ids, a text and a parent id sent as numbers, votes sent as a string:
    // kept, so a grouped card still points at its parent.
    const sent = [
      { id: 1, columnKey: "start", text: 42, votes: "3" },
      { id: 2, columnKey: "start", text: "Pair more", groupedWith: 1, assignee: 7 },
      { id: "c3", columnKey: "start", text: "x", votes: Number.NaN },
    ] as unknown as RetroCard[];
    const [parent, child, third] = sent.map(withCardDefaults);
    expect(parent).toMatchObject({ id: "1", text: "42", votes: 3, groupedWith: null });
    expect(child).toMatchObject({ id: "2", groupedWith: "1", assignee: "7" });
    expect(third.votes).toBe(0);
    // Nobody casts fewer than no votes: a negative count reads as 0.
    for (const votes of [-2, "-4"]) {
      const sentVotes = { id: "v", columnKey: "start", text: "x", votes } as unknown as RetroCard;
      expect(withCardDefaults(sentVotes).votes, String(votes)).toBe(0);
    }
    const counts = retroCardCounts({
      format: { columns: [{ key: "start", label: "Start" }] },
      cards: [parent, child, third],
    });
    expect(counts).toMatchObject({ topLevel: 2, grouped: 1, undrawn: 0 });
  });

  it("reads a seismograph card's day as votes are read, and drops one it can't read", () => {
    const sent = (day: unknown) =>
      withCardDefaults({ id: "d", columnKey: "highs", text: "x", day } as unknown as RetroCard);
    // A whole number in range, or one sent as text: stored as the number the chart reads.
    expect(sent(2).day).toBe(2);
    expect(sent("6").day).toBe(6);
    expect(sent(" 0 ").day).toBe(0);
    // Anything else would only show as "No day": it goes.
    for (const day of ["Monday", 2.5, -1, 31, "", null, Number.NaN]) {
      expect(sent(day), String(day)).not.toHaveProperty("day");
    }
    // A card with no day gets none.
    expect(withCardDefaults(card("c", "highs"))).not.toHaveProperty("day");
  });

  it("reads a flag sent as the text true, in any case", () => {
    const sent = [
      { id: "a", columnKey: "start", text: "x", isActionItem: "true", discussing: " TRUE " },
      { id: "b", columnKey: "start", text: "y", isActionItem: "false", discussing: "yes" },
    ] as unknown as RetroCard[];
    const [a, b] = sent.map(withCardDefaults);
    expect(a).toMatchObject({ isActionItem: true, discussing: true });
    expect(b).toMatchObject({ isActionItem: false, discussing: false });
  });

  it("fills every card of a board", () => {
    const b = {
      id: "retro:current",
      cards: [{ id: "a", columnKey: "start", text: "x" }],
    } as unknown as RetroBoard;
    expect(withRetroCardDefaults(b).cards[0]).toMatchObject({ groupedWith: null, votes: 0 });
  });
});

describe("withRetroCardDefaults", () => {
  const write = (cards: unknown[]) =>
    withRetroCardDefaults({ id: "retro:current", format: SSC, cards } as unknown as RetroBoard);

  it("puts a card named by its column's label in that column", () => {
    const out = write([
      { id: "a", columnKey: "Stop", text: "x" },
      { id: "b", columnKey: " CONTINUE ", text: "y" },
      { id: "c", columnKey: "kudos", text: "z" },
      { id: "d", columnKey: 3, text: "w" },
    ]);
    expect(out.cards.map((c) => c.columnKey)).toEqual(["stop", "continue", "kudos", "3"]);
  });

  it("never throws on a format whose columns aren't all columns", () => {
    const format = {
      id: "custom-x",
      name: "Odd",
      columns: [
        null,
        "went",
        { key: 4, label: "Four" },
        { label: "No key" },
        { key: "good" },
        { key: "bad", label: "Rough" },
      ],
    };
    const out = withRetroCardDefaults({
      id: "retro:current",
      format,
      cards: [
        { id: "a", columnKey: "GOOD", text: "x" },
        { id: "b", columnKey: "rough", text: "y" },
        { id: "c", columnKey: "Four", text: "z" },
      ],
    } as unknown as RetroBoard);
    expect(out.cards.map((c) => c.columnKey)).toEqual(["good", "bad", "Four"]);
  });

  it("stands a card on its own when the page could never draw it under its parent", () => {
    const out = write([
      { id: "top", columnKey: "start", text: "a" },
      { id: "ok", columnKey: "start", text: "b", groupedWith: "top" },
      { id: "missing", columnKey: "start", text: "c", groupedWith: "gone" },
      { id: "nested", columnKey: "start", text: "d", groupedWith: "ok" },
      { id: "across", columnKey: "stop", text: "e", groupedWith: "top" },
      { id: "self", columnKey: "start", text: "f", groupedWith: "self" },
      { id: "loopA", columnKey: "stop", text: "g", groupedWith: "loopB" },
      { id: "loopB", columnKey: "stop", text: "h", groupedWith: "loopA" },
    ]);
    expect(out.cards.map((c) => [c.id, c.groupedWith])).toEqual([
      ["top", null],
      ["ok", "top"],
      ["missing", null],
      ["nested", null],
      ["across", null],
      ["self", null],
      ["loopA", null],
      ["loopB", null],
    ]);
    expect(retroCardCounts(out)).toMatchObject({ total: 8, topLevel: 7, grouped: 1, undrawn: 0 });
  });

  it("keeps a parent named by its column's label, once both are in the same column", () => {
    const out = write([
      { id: "top", columnKey: "Start", text: "a" },
      { id: "under", columnKey: "start", text: "b", groupedWith: "top" },
    ]);
    expect(out.cards.map((c) => [c.id, c.columnKey, c.groupedWith])).toEqual([
      ["top", "start", null],
      ["under", "start", "top"],
    ]);
  });

  it("matches a parent within the card's own column, as the page does, even with an id used twice", () => {
    const out = write([
      { id: "1", columnKey: "start", text: "a" },
      { id: "2", columnKey: "start", text: "b", groupedWith: "1" },
      { id: "1", columnKey: "stop", text: "c" },
    ]);
    expect(out.cards.map((c) => c.groupedWith)).toEqual([null, "1", null]);
    expect(retroCardCounts(out)).toMatchObject({ topLevel: 2, grouped: 1, undrawn: 0 });
  });

  it("keeps a column key the format itself holds as written, even a number", () => {
    const out = withRetroCardDefaults({
      id: "retro:current",
      format: {
        id: "custom-n",
        name: "Numbered",
        columns: [
          { key: 1, label: "Good" },
          { key: 2, label: "Bad" },
        ],
      },
      cards: [
        { id: "a", columnKey: 1, text: "x" },
        { id: "b", columnKey: "Bad", text: "y" },
      ],
    } as unknown as RetroBoard);
    // The page matches columnKey === key, so the number stays a number.
    expect(out.cards.map((c) => c.columnKey)).toEqual([1, "Bad"]);
    expect(retroCardCounts(out)).toMatchObject({ topLevel: 1, undrawn: 1 });
  });
});

describe("groupCardUnder", () => {
  const cards = () => [
    card("a", "start"),
    card("b", "start", { groupedWith: "a" }),
    card("c", "start"),
    card("d", "stop"),
  ];

  it("moves the card's own grouped cards under the new parent with it", () => {
    const next = groupCardUnder(cards(), "a", "c")!;
    expect(next.map((c) => [c.id, c.groupedWith])).toEqual([
      ["a", "c"],
      ["b", "c"],
      ["c", null],
      ["d", null],
    ]);
    // Every card is still drawn: one level of grouping.
    expect(retroCardCounts(board(next))).toMatchObject({ topLevel: 2, grouped: 2, undrawn: 0 });
  });

  it("refuses itself, a missing card, another column and a loop", () => {
    expect(groupCardUnder(cards(), "a", "a")).toBeNull();
    expect(groupCardUnder(cards(), "a", "gone")).toBeNull();
    expect(groupCardUnder(cards(), "gone", "a")).toBeNull();
    expect(groupCardUnder(cards(), "a", "d")).toBeNull();
    // a under b, while b is under a.
    expect(groupCardUnder(cards(), "a", "b")).toBeNull();
  });
});
