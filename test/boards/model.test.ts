import { describe, expect, it } from "vitest";
import {
  BOARD_REFUSALS,
  BOARD_SHIFT_NONE,
  TRAY_CELL,
  addCards,
  boardCells,
  boardMarkdown,
  boardSummary,
  cardCell,
  cardsByCell,
  cardsIn,
  cellKey,
  cellMax,
  cellName,
  cleanBoardCards,
  hasTray,
  layoutProblems,
  moveCard,
  rankOf,
  removeCards,
  setShift,
  shiftLabel,
  shiftValues,
  stepCard,
  type BoardCard,
  type BoardLayout,
} from "@/lib/boards/model";
import { SECTION_ID_PATTERN, lineKey } from "@/lib/sectioned/model";
import { BOARD_LANE_ID_RE, TOOL_LIST_MAX, TOOL_TEXT_MAX } from "@/lib/stores/workspace-types";

/** Piles with a tray (the values sort's shape). */
const PILES: BoardLayout = {
  id: "values",
  name: "Values",
  columns: [
    { id: "most", label: "Matters most" },
    { id: "some", label: "Matters some", hint: "Still matters, just less" },
    { id: "less", label: "Matters less" },
  ],
  tray: { label: "Not sorted yet" },
  cardMax: 34,
};

/** One ranked column with a shift and no tray (Moving Motivators' shape). */
const RANKED: BoardLayout = {
  id: "motivators",
  name: "Motivators",
  columns: [{ id: "order", label: "Most important at the top" }],
  ranked: true,
  shift: {
    min: -1,
    max: 1,
    label: "How the change moves it",
    down: "Less of it",
    up: "More of it",
  },
  placeAll: true,
  cardMax: 10,
};

/** Spaces by slots, one session a cell, with a tray (Open Space's agenda). */
const AGENDA: BoardLayout = {
  id: "agenda",
  name: "Agenda",
  columns: [
    { id: "room-1", label: "Room 1", max: 1 },
    { id: "room-2", label: "Room 2", max: 1 },
  ],
  rows: [
    { id: "am", label: "10:00" },
    { id: "pm", label: "13:30" },
  ],
  tray: { label: "Not placed yet" },
  cardMax: 48,
};

/** Two columns, no tray, nothing capped (Team Types without a tray). */
const PLAIN: BoardLayout = {
  id: "plain",
  name: "Plain",
  columns: [
    { id: "a", label: "A" },
    { id: "b", label: "B" },
  ],
  cardMax: 20,
};

const card = (
  id: string,
  col: string | null,
  order: number,
  extra: Partial<BoardCard> = {}
): BoardCard => ({
  id,
  text: `Card ${id}`,
  col,
  order,
  ...extra,
});

const ids = (cards: readonly BoardCard[]) => cards.map((c) => c.id);

describe("cell board layouts", () => {
  it("shares the sectioned kit's lane id shape", () => {
    expect(BOARD_LANE_ID_RE.source).toBe(SECTION_ID_PATTERN.source);
  });

  it("finds nothing wrong with sound layouts", () => {
    for (const layout of [PILES, RANKED, AGENDA, PLAIN]) expect(layoutProblems(layout)).toEqual([]);
  });

  it("names every problem a layout can have", () => {
    const bad: BoardLayout = {
      id: "Bad id",
      name: " ",
      columns: [
        { id: "x", label: "X", max: 0 },
        { id: "x", label: "" },
        { id: "9y", label: "y".repeat(41), hint: " " },
      ],
      rows: [],
      tray: { label: "" },
      shift: { min: -3 as -2, max: 1, label: "", down: "", up: "Up", none: " " },
      placeAll: true,
      cardMax: 121,
    };
    const problems = layoutProblems(bad).join("\n");
    for (const part of [
      "the id must be lower case",
      "it needs a name",
      "cardMax must be a whole number from 1 to 120",
      'column "x": max must be a whole number',
      'column "x": the id is used twice',
      'column "x": it needs a label',
      'column "9y": the id must be lower case',
      'column "9y": the label is longer than 40',
      'column "9y": the hint is empty',
      "it has 0 rows, and 1 to 8 fit",
      "the tray needs a label",
      "a board that places every card has no tray",
      "the shift runs from -2 or -1 to 1 or 2",
      "the shift needs a question",
      'the shift\'s "down" word is empty',
      'the shift\'s "none" word is empty',
    ]) {
      expect(problems).toContain(part);
    }
    expect(problems).not.toContain('"up" word');
  });

  it("counts columns and rows against the caps", () => {
    const lanes = (n: number) =>
      Array.from({ length: n }, (_, i) => ({ id: `l${i}`, label: `L${i}` }));
    expect(layoutProblems({ ...PLAIN, columns: [] }).join()).toContain(
      "it has 0 columns, and 1 to 12 fit"
    );
    expect(layoutProblems({ ...PLAIN, columns: lanes(13) }).join()).toContain("it has 13 columns");
    expect(layoutProblems({ ...PLAIN, rows: lanes(9) }).join()).toContain(
      "it has 9 rows, and 1 to 8 fit"
    );
    expect(layoutProblems({ ...PLAIN, columns: lanes(12), rows: lanes(8) })).toEqual([]);
  });

  it("refuses capped cells that can't hold every card on a board without a tray", () => {
    const tight: BoardLayout = {
      ...PLAIN,
      columns: [
        { id: "a", label: "A", max: 3 },
        { id: "b", label: "B", max: 3 },
      ],
      cardMax: 7,
    };
    expect(layoutProblems(tight).join()).toContain(
      "its cells hold 6 cards and it has no tray, but cardMax is 7"
    );
    expect(layoutProblems({ ...tight, cardMax: 6 })).toEqual([]);
    expect(layoutProblems({ ...tight, tray: { label: "Later" } })).toEqual([]);
  });

  it("knows its cells in reading order, the tray first", () => {
    expect(boardCells(AGENDA)).toEqual([
      TRAY_CELL,
      { col: "room-1", row: "am" },
      { col: "room-2", row: "am" },
      { col: "room-1", row: "pm" },
      { col: "room-2", row: "pm" },
    ]);
    expect(boardCells(RANKED)).toEqual([{ col: "order", row: null }]);
    expect(hasTray(PILES)).toBe(true);
    expect(hasTray(RANKED)).toBe(false);
    // placeAll wins over a stray tray.
    expect(hasTray({ ...PILES, placeAll: true })).toBe(false);
  });

  it("keys, names and caps cells", () => {
    expect(cellKey(TRAY_CELL)).toBe("(tray)");
    expect(cellKey({ col: "most", row: null })).toBe("most");
    expect(cellKey({ col: "room-1", row: "am" })).toBe("room-1/am");
    expect(cellName(PILES, TRAY_CELL)).toBe("Not sorted yet");
    expect(cellName(PILES, { col: "some", row: null })).toBe("Matters some");
    expect(cellName(AGENDA, { col: "room-2", row: "pm" })).toBe("Room 2, 13:30");
    expect(cellMax(AGENDA, { col: "room-1", row: "am" })).toBe(1);
    expect(cellMax(AGENDA, TRAY_CELL)).toBeUndefined();
    expect(cellMax(PILES, { col: "most", row: null })).toBeUndefined();
    const both: BoardLayout = {
      ...AGENDA,
      rows: [{ id: "am", label: "10:00", max: 3 }],
      columns: [{ id: "big", label: "Big", max: 5 }],
    };
    expect(cellMax(both, { col: "big", row: "am" })).toBe(3);
  });

  it("reads a card's cell against the layout", () => {
    expect(cardCell(card("a", "most", 0), PILES)).toEqual({ col: "most", row: null });
    expect(cardCell(card("a", "gone", 0), PILES)).toEqual(TRAY_CELL);
    expect(cardCell(card("a", "room-1", 0, { row: "am" }), AGENDA)).toEqual({
      col: "room-1",
      row: "am",
    });
    expect(cardCell(card("a", "room-1", 0, { row: "eve" }), AGENDA)).toEqual(TRAY_CELL);
    expect(cardCell(card("a", "room-1", 0), AGENDA)).toEqual(TRAY_CELL);
  });
});

describe("cleanBoardCards", () => {
  it("reads only a list of cards with an id and a text, the first of each id", () => {
    expect(cleanBoardCards(null, PILES)).toEqual([]);
    expect(cleanBoardCards({ a: 1 }, PILES)).toEqual([]);
    const cards = cleanBoardCards(
      [
        { id: "a", text: "One", col: "most", order: 0 },
        { id: "", text: "No id", col: "most", order: 1 },
        { id: "x".repeat(65), text: "Long id", col: "most", order: 2 },
        { id: "b", text: 7, col: "most", order: 3 },
        "junk",
        { id: "a", text: "Again", col: "some", order: 0 },
        { id: "c", text: "Three", col: "most", order: 9 },
      ],
      PILES
    );
    expect(cards).toEqual([
      { id: "a", text: "One", col: "most", order: 0 },
      { id: "c", text: "Three", col: "most", order: 1 },
    ]);
  });

  it("keeps the first cardMax cards, or the caps' max", () => {
    const raw = Array.from({ length: 40 }, (_, i) => card(`c${i}`, "most", i));
    expect(cleanBoardCards(raw, PILES)).toHaveLength(34);
    expect(cleanBoardCards(raw, PILES, { max: 5 }).map((c) => c.id)).toEqual([
      "c0",
      "c1",
      "c2",
      "c3",
      "c4",
    ]);
    const many = Array.from({ length: 130 }, (_, i) => card(`c${i}`, "a", i));
    expect(cleanBoardCards(many, { ...PLAIN, cardMax: 500 })).toHaveLength(
      TOOL_LIST_MAX.boardCards
    );
  });

  it("cuts text and notes without splitting a character, and drops empty extras", () => {
    const [c] = cleanBoardCards(
      [
        {
          id: "a",
          text: `${"x".repeat(TOOL_TEXT_MAX.short - 1)}😀`,
          note: "y".repeat(1200),
          owner: " ",
          ref: "r".repeat(81),
          col: "most",
          order: 0,
        },
      ],
      PILES
    );
    expect(c.text).toBe("x".repeat(TOOL_TEXT_MAX.short - 1));
    expect(c.note).toHaveLength(TOOL_TEXT_MAX.text);
    expect(c).not.toHaveProperty("owner");
    expect(c).not.toHaveProperty("ref");
    const [d] = cleanBoardCards(
      [{ id: "d", text: "Hi", note: "  ", owner: "Sam", ref: "mastery", col: "most", order: 0 }],
      PILES,
      { textMax: 1, noteMax: 5 }
    );
    expect(d).toEqual({ id: "d", text: "H", owner: "Sam", ref: "mastery", col: "most", order: 0 });
  });

  it("keeps valid hand-off links only, one per route", () => {
    const [c] = cleanBoardCards(
      [
        {
          id: "a",
          text: "One",
          col: "most",
          order: 0,
          sentTo: [
            { route: "retro-action", targetId: "r1", at: "2026-11-01T00:00:00.000Z" },
            { route: "nowhere", targetId: "x", at: "2026-11-01T00:00:00.000Z" },
            { route: "retro-action", targetId: "r2", at: "2026-11-02T00:00:00.000Z" },
            { route: "impediment", targetId: "", at: "2026-11-02T00:00:00.000Z" },
          ],
        },
        { id: "b", text: "Two", col: "most", order: 1, sentTo: "no" },
      ],
      PILES
    );
    expect(c.sentTo).toEqual([
      { route: "retro-action", targetId: "r2", at: "2026-11-02T00:00:00.000Z" },
    ]);
  });

  it("puts a card on an unknown lane in the tray, or on a board without one in the first column", () => {
    expect(
      cleanBoardCards([card("a", "gone", 0), card("b", null, 0)], PILES).map((c) => c.col)
    ).toEqual([null, null]);
    const plain = cleanBoardCards(
      [card("a", "gone", 0), card("b", null, 0), card("c", "b", 0)],
      PLAIN
    );
    expect(plain.map((c) => [c.col, c.order])).toEqual([
      ["a", 0],
      ["a", 1],
      ["b", 0],
    ]);
    expect(plain.every((c) => !("row" in c))).toBe(true);
  });

  it("places by column and row on a board with rows, the tray's row null", () => {
    const cards = cleanBoardCards(
      [
        card("a", "room-1", 0, { row: "am" }),
        card("b", "room-1", 0, { row: "eve" }),
        card("c", "room-1", 0),
        card("d", null, 0, { row: "pm" }),
      ],
      AGENDA
    );
    expect(cards.map((c) => [c.id, c.col, c.row])).toEqual([
      ["a", "room-1", "am"],
      ["b", null, null],
      ["c", null, null],
      ["d", null, null],
    ]);
    // Without a tray, a known column keeps its place and an unknown row becomes the first.
    const noTray = {
      ...AGENDA,
      tray: undefined,
      columns: [
        { id: "room-1", label: "Room 1" },
        { id: "room-2", label: "Room 2" },
      ],
    };
    const placed = cleanBoardCards(
      [card("b", "room-2", 0, { row: "eve" }), card("c", "gone", 0, { row: "pm" })],
      noTray
    );
    expect(placed.map((c) => [c.col, c.row])).toEqual([
      ["room-2", "am"],
      ["room-1", "pm"],
    ]);
  });

  it("drops a row on a board without rows", () => {
    const [c] = cleanBoardCards([card("a", "most", 0, { row: "am" })], PILES);
    expect(c).not.toHaveProperty("row");
  });

  it("makes orders dense in each cell, in the order the cards had, odd orders last", () => {
    const cards = cleanBoardCards(
      [
        card("a", "most", 7),
        card("b", "most", 2),
        { id: "c", text: "C", col: "most" },
        card("d", "most", Number.NaN),
        card("e", "some", 40),
      ],
      PILES
    );
    expect(cards.map((c) => [c.id, c.order])).toEqual([
      ["a", 1],
      ["b", 0],
      ["c", 2],
      ["d", 3],
      ["e", 0],
    ]);
  });

  it("keeps a shift in the layout's range, never 0, and none without a shift", () => {
    const cards = cleanBoardCards(
      [
        card("a", "order", 0, { shift: 2 }),
        card("b", "order", 1, { shift: -1 }),
        card("c", "order", 2, { shift: 0 }),
        card("d", "order", 3, { shift: 0.5 }),
      ],
      RANKED
    );
    expect(cards.map((c) => c.shift)).toEqual([1, -1, undefined, undefined]);
    expect(cleanBoardCards([card("a", "most", 0, { shift: 1 })], PILES)[0]).not.toHaveProperty(
      "shift"
    );
  });

  it("keeps a card's other fields as they are", () => {
    const notes = ["Bring the slides"];
    const [session] = cleanBoardCards(
      [
        {
          ...card("a", "room-1", 0, { row: "am" }),
          interest: 12,
          notes,
          actions: [],
          wasRing: "near",
        },
      ],
      AGENDA
    );
    expect(session).toMatchObject({ interest: 12, actions: [], wasRing: "near" });
    expect((session as BoardCard & { notes: string[] }).notes).toBe(notes);
  });

  it("leaves an overfull cell as it is, for the tool to point out", () => {
    const cards = cleanBoardCards(
      [card("a", "room-1", 0, { row: "am" }), card("b", "room-1", 1, { row: "am" })],
      AGENDA
    );
    expect(cards.map((c) => [c.col, c.row, c.order])).toEqual([
      ["room-1", "am", 0],
      ["room-1", "am", 1],
    ]);
    expect(boardSummary(AGENDA, cards).perCell["room-1/am"]).toBe(2);
  });
});

describe("what a board holds", () => {
  const cards = [
    card("a", "most", 1),
    card("b", "most", 0),
    card("c", null, 0),
    card("d", "gone", 0),
    card("e", "less", 0),
  ];

  it("lists one cell's cards in order", () => {
    expect(ids(cardsIn(cards, { col: "most", row: null }))).toEqual(["b", "a"]);
    expect(ids(cardsIn(cards, TRAY_CELL))).toEqual(["c"]);
    expect(ids(cardsIn(cards, { col: "some", row: null }))).toEqual([]);
  });

  it("groups every cell's cards, an unknown lane's in the tray", () => {
    const grouped = cardsByCell(cards, PILES);
    expect(Array.from(grouped.keys())).toEqual(["(tray)", "most", "some", "less"]);
    expect(ids(grouped.get("(tray)")!)).toEqual(["c", "d"]);
    expect(ids(grouped.get("most")!)).toEqual(["b", "a"]);
    expect(cardsByCell([], RANKED).get("(tray)")).toEqual([]);
  });

  it("sums placed and tray cards, and every cell's count", () => {
    expect(boardSummary(PILES, cards)).toEqual({
      placed: 3,
      inTray: 2,
      perCell: { "(tray)": 2, most: 2, some: 0, less: 1 },
    });
    expect(boardSummary(AGENDA, []).perCell).toEqual({
      "(tray)": 0,
      "room-1/am": 0,
      "room-2/am": 0,
      "room-1/pm": 0,
      "room-2/pm": 0,
    });
  });

  it("ranks the placed cards in reading order, without the tray", () => {
    expect(ids(rankOf(cards, PILES))).toEqual(["b", "a", "e"]);
    const sessions = [
      card("x", "room-2", 0, { row: "am" }),
      card("y", "room-1", 0, { row: "pm" }),
      card("z", "room-1", 0, { row: "am" }),
    ];
    expect(ids(rankOf(sessions, AGENDA))).toEqual(["z", "x", "y"]);
  });
});

describe("moveCard", () => {
  const piles = () => [
    card("a", "most", 0),
    card("b", "most", 1),
    card("c", "some", 0),
    card("t", null, 0),
  ];

  it("moves a card to the end of another cell, and closes the gap it left", () => {
    const before = piles();
    const { cards, refused } = moveCard(before, "a", { col: "some", row: null }, PILES);
    expect(refused).toBeUndefined();
    expect(cards.map((c) => [c.id, c.col, c.order])).toEqual([
      ["a", "some", 1],
      ["b", "most", 0],
      ["c", "some", 0],
      ["t", null, 0],
    ]);
    // Cards whose place didn't change are the same objects.
    expect(cards[2]).toBe(before[2]);
    expect(cards[3]).toBe(before[3]);
  });

  it("puts it at an index, clamped to the cell", () => {
    expect(
      ids(
        cardsIn(moveCard(piles(), "c", { col: "most", row: null }, PILES, 0).cards, {
          col: "most",
          row: null,
        })
      )
    ).toEqual(["c", "a", "b"]);
    expect(
      ids(
        cardsIn(moveCard(piles(), "c", { col: "most", row: null }, PILES, 99).cards, {
          col: "most",
          row: null,
        })
      )
    ).toEqual(["a", "b", "c"]);
  });

  it("gives back the same array when nothing changes", () => {
    const before = piles();
    expect(moveCard(before, "a", { col: "most", row: null }, PILES).cards).toBe(before);
    expect(moveCard(before, "a", { col: "most", row: null }, PILES, 0).cards).toBe(before);
  });

  it("reorders within a cell", () => {
    const { cards } = moveCard(piles(), "a", { col: "most", row: null }, PILES, 1);
    expect(ids(cardsIn(cards, { col: "most", row: null }))).toEqual(["b", "a"]);
  });

  it("moves to and from the tray", () => {
    const out = moveCard(piles(), "b", TRAY_CELL, PILES).cards;
    expect(out.find((c) => c.id === "b")).toMatchObject({ col: null, order: 1 });
    const back = moveCard(piles(), "t", { col: "less", row: null }, PILES).cards;
    expect(back.find((c) => c.id === "t")).toMatchObject({ col: "less", order: 0 });
  });

  it("refuses a full cell, but reorders inside one", () => {
    const sessions = [card("a", "room-1", 0, { row: "am" }), card("b", null, 0, { row: null })];
    const full = moveCard(sessions, "b", { col: "room-1", row: "am" }, AGENDA);
    expect(full.refused).toBe(BOARD_REFUSALS.full);
    expect(full.refused).toBe("This cell is full.");
    expect(full.cards).toBe(sessions);
    expect(moveCard(sessions, "a", { col: "room-1", row: "am" }, AGENDA, 0).cards).toBe(sessions);
    expect(moveCard(sessions, "b", { col: "room-2", row: "am" }, AGENDA).cards[1]).toMatchObject({
      col: "room-2",
      row: "am",
      order: 0,
    });
  });

  it("sets the row on a board with rows (null in the tray) and drops a stray one elsewhere", () => {
    const sessions = [card("a", "room-1", 0, { row: "am" })];
    expect(moveCard(sessions, "a", TRAY_CELL, AGENDA).cards[0]).toMatchObject({
      col: null,
      row: null,
    });
    const stray = [card("a", "most", 0, { row: "am" })];
    expect(moveCard(stray, "a", { col: "some", row: null }, PILES).cards[0]).not.toHaveProperty(
      "row"
    );
  });

  it("refuses places the board doesn't have, and a card that isn't there", () => {
    const before = piles();
    expect(moveCard(before, "a", { col: "nope", row: null }, PILES).refused).toBe(
      BOARD_REFUSALS.noPlace
    );
    expect(moveCard(before, "a", { col: "most", row: "am" }, PILES).refused).toBe(
      BOARD_REFUSALS.noPlace
    );
    expect(moveCard(before, "zz", { col: "most", row: null }, PILES).refused).toBe(
      BOARD_REFUSALS.gone
    );
    const sessions = [card("a", "room-1", 0, { row: "am" })];
    expect(moveCard(sessions, "a", { col: "room-2", row: null }, AGENDA).refused).toBe(
      BOARD_REFUSALS.noPlace
    );
    expect(moveCard(sessions, "a", { col: "room-2", row: "eve" }, AGENDA).refused).toBe(
      BOARD_REFUSALS.noPlace
    );
    const ranked = [card("m", "order", 0)];
    expect(moveCard(ranked, "m", TRAY_CELL, RANKED)).toEqual({
      cards: ranked,
      refused: BOARD_REFUSALS.noTray,
    });
  });
});

describe("stepCard", () => {
  const ranked = () => [card("m", "order", 0), card("n", "order", 1), card("o", "order", 2)];

  it("steps up and down in a cell, and refuses past either end", () => {
    const up = stepCard(ranked(), "n", "up", RANKED).cards;
    expect(ids(rankOf(up, RANKED))).toEqual(["n", "m", "o"]);
    const down = stepCard(ranked(), "n", "down", RANKED).cards;
    expect(ids(rankOf(down, RANKED))).toEqual(["m", "o", "n"]);
    const before = ranked();
    expect(stepCard(before, "m", "up", RANKED)).toEqual({
      cards: before,
      refused: BOARD_REFUSALS.top,
    });
    expect(stepCard(before, "o", "down", RANKED)).toEqual({
      cards: before,
      refused: BOARD_REFUSALS.bottom,
    });
    expect(stepCard(before, "zz", "up", RANKED).refused).toBe(BOARD_REFUSALS.gone);
  });

  it("steps between columns, the first column's way back being the tray", () => {
    const cards = [card("a", "most", 0), card("t", null, 0)];
    expect(stepCard(cards, "a", "next-col", PILES).cards[0]).toMatchObject({ col: "some" });
    expect(stepCard(cards, "a", "prev-col", PILES).cards[0]).toMatchObject({ col: null });
    expect(stepCard([card("z", "less", 0)], "z", "next-col", PILES).refused).toBe(
      BOARD_REFUSALS.lastColumn
    );
    expect(stepCard(cards, "t", "next-col", PILES).cards[1]).toMatchObject({ col: "most" });
    expect(stepCard(cards, "t", "prev-col", PILES).refused).toBe(BOARD_REFUSALS.notPlaced);
    expect(stepCard([card("a", "a", 0)], "a", "prev-col", PLAIN).refused).toBe(
      BOARD_REFUSALS.firstColumn
    );
    expect(stepCard(ranked(), "m", "next-row", RANKED).refused).toBe(BOARD_REFUSALS.noRows);
  });

  it("steps between rows in the same column, refusing the edges, the tray and a full cell", () => {
    const sessions = [card("a", "room-1", 0, { row: "am" }), card("t", null, 0, { row: null })];
    expect(stepCard(sessions, "a", "next-row", AGENDA).cards[0]).toMatchObject({
      col: "room-1",
      row: "pm",
    });
    expect(stepCard(sessions, "a", "prev-row", AGENDA).refused).toBe(BOARD_REFUSALS.firstRow);
    expect(stepCard([card("b", "room-2", 0, { row: "pm" })], "b", "next-row", AGENDA).refused).toBe(
      BOARD_REFUSALS.lastRow
    );
    expect(stepCard(sessions, "t", "next-row", AGENDA).refused).toBe(BOARD_REFUSALS.notPlaced);
    // From the tray, the next column is the first cell, which is full here.
    expect(stepCard(sessions, "t", "next-col", AGENDA).refused).toBe(BOARD_REFUSALS.full);
  });
});

describe("the shift", () => {
  it("lists its values and words, with No change when the layout names none", () => {
    expect(shiftValues(RANKED.shift!)).toEqual([-1, 0, 1]);
    expect(shiftValues(RANKED.shift!).map((v) => shiftLabel(RANKED.shift!, v))).toEqual([
      "Less of it",
      BOARD_SHIFT_NONE,
      "More of it",
    ]);
    expect(BOARD_SHIFT_NONE).toBe("No change");
    expect(shiftLabel({ ...RANKED.shift!, none: "Stays the same" }, 0)).toBe("Stays the same");
    const wide = { ...RANKED.shift!, min: -2 as const, max: 2 as const };
    expect(shiftValues(wide).map((v) => shiftLabel(wide, v))).toEqual([
      "Less of it (a lot)",
      "Less of it (a little)",
      "No change",
      "More of it (a little)",
      "More of it (a lot)",
    ]);
  });

  it("sets a card's shift in range, and 0 takes it off", () => {
    const before = [card("m", "order", 0), card("n", "order", 1)];
    const set = setShift(before, "m", 1, RANKED);
    expect(set[0].shift).toBe(1);
    expect(set[1]).toBe(before[1]);
    expect(setShift(before, "m", 5, RANKED)[0].shift).toBe(1);
    expect(setShift(set, "m", 0, RANKED)[0]).not.toHaveProperty("shift");
    expect(setShift(set, "m", 1, RANKED)).toBe(set);
    expect(setShift(before, "zz", 1, RANKED)).toBe(before);
    expect(setShift(before, "m", 1, PILES)).toBe(before);
  });
});

describe("addCards and removeCards", () => {
  const counter = () => {
    let n = 0;
    return () => `new-${(n += 1)}`;
  };

  it("adds lines to the end of the tray, skipping blanks, repeats and lines already there", () => {
    const before = [card("a", null, 0, { text: "Ship it" }), card("b", "most", 0)];
    const { cards, added, skipped } = addCards(
      before,
      ["Honesty", "  ship   IT ", "", "honesty", `  ${"Long ".repeat(60)}`],
      counter(),
      PILES
    );
    expect(added).toEqual(["new-1", "new-2"]);
    expect(skipped).toBe(3);
    expect(cards.slice(2)).toEqual([
      { id: "new-1", text: "Honesty", col: null, order: 1 },
      {
        id: "new-2",
        text: "Long ".repeat(60).trim().slice(0, TOOL_TEXT_MAX.short),
        col: null,
        order: 2,
      },
    ]);
    // Repeats are found the way the sectioned kit compares lines.
    expect(lineKey("  ship   IT ")).toBe(lineKey("Ship it"));
  });

  it("adds to the first cell on a board without a tray, or to the cell named", () => {
    expect(addCards([], ["One"], counter(), RANKED).cards).toEqual([
      { id: "new-1", text: "One", col: "order", order: 0 },
    ]);
    expect(addCards([], ["One"], counter(), AGENDA, { col: "room-2", row: "pm" }).cards).toEqual([
      { id: "new-1", text: "One", col: "room-2", row: "pm", order: 0 },
    ]);
    expect(addCards([], ["One"], counter(), AGENDA).cards[0]).toMatchObject({
      col: null,
      row: null,
    });
  });

  it("stops at the board's cardMax and the cell's max, and says why when nothing fits", () => {
    const small = { ...PILES, cardMax: 2 };
    const one = addCards([card("a", null, 0)], ["B", "C", "D"], counter(), small);
    expect(one.added).toEqual(["new-1"]);
    expect(one.skipped).toBe(2);
    expect(one.refused).toBeUndefined();
    const none = addCards(one.cards, ["E"], counter(), small);
    expect(none).toMatchObject({ added: [], skipped: 1, refused: BOARD_REFUSALS.boardFull });
    expect(none.cards).toBe(one.cards);
    const sessions = [card("a", "room-1", 0, { row: "am" })];
    expect(
      addCards(sessions, ["X"], counter(), AGENDA, { col: "room-1", row: "am" })
    ).toMatchObject({
      added: [],
      refused: BOARD_REFUSALS.full,
    });
    expect(addCards(sessions, ["X"], counter(), RANKED, TRAY_CELL).refused).toBe(
      BOARD_REFUSALS.noTray
    );
    // Only repeats: nothing added, and nothing to refuse.
    expect(addCards(sessions, ["card a"], counter(), AGENDA).refused).toBeUndefined();
  });

  it("asks for another id when one is taken", () => {
    const made = ["a", "a", "fresh"];
    const { added } = addCards([card("a", null, 0)], ["New"], () => made.shift() ?? "", PILES);
    expect(added).toEqual(["fresh"]);
    const stuck = addCards([card("a", null, 0)], ["New"], () => "a", PILES);
    expect(stuck).toMatchObject({ added: [], skipped: 1 });
  });

  it("removes cards and closes the gaps", () => {
    const before = [
      card("a", "most", 0),
      card("b", "most", 1),
      card("c", "most", 2),
      card("d", "some", 0),
    ];
    const after = removeCards(before, ["a"]);
    expect(after.map((c) => [c.id, c.order])).toEqual([
      ["b", 0],
      ["c", 1],
      ["d", 0],
    ]);
    expect(after[2]).toBe(before[3]);
    expect(removeCards(before, ["zz"])).toBe(before);
    expect(removeCards(before, ["b"], PILES).map((c) => c.order)).toEqual([0, 1, 0]);
  });
});

describe("boardMarkdown", () => {
  it("writes a ranked board as numbered lists with the shift, owners and notes", () => {
    const cards = [
      card("m", "order", 1, { text: "Mastery", shift: 1 }),
      card("n", "order", 0, { text: "Honour", owner: "Sam", note: "Keeps\npromises" }),
    ];
    expect(boardMarkdown(RANKED, cards, { title: "My motivators" })).toBe(
      [
        "# My motivators",
        "## Most important at the top",
        "1. Honour (Sam) — Keeps promises\n2. Mastery · More of it",
      ].join("\n\n")
    );
  });

  it("writes piles and the tray as bullets, leaving empty cells out", () => {
    const cards = [
      card("a", "most", 0, { text: "Openness" }),
      card("t", null, 0, { text: "Speed", shift: 1 }),
    ];
    expect(boardMarkdown(PILES, cards)).toBe(
      ["## Matters most", "- Openness", "## Not sorted yet", "- Speed"].join("\n\n")
    );
  });

  it("writes rows as ## and their cells as ###", () => {
    const cards = [
      card("x", "room-2", 0, { row: "am", text: "Pairing" }),
      card("y", "room-1", 0, { row: "pm", text: "Testing" }),
    ];
    expect(boardMarkdown(AGENDA, cards)).toBe(
      ["## 10:00", "### Room 2", "- Pairing", "## 13:30", "### Room 1", "- Testing"].join("\n\n")
    );
  });

  it("ends with the credit, its licence, and its link only when it is https", () => {
    const cards = [card("a", "most", 0, { text: "Openness" })];
    expect(
      boardMarkdown(PILES, cards, {
        credit: {
          text: "After a card sort",
          licence: "CC BY 4.0",
          url: "https://example.org/sort",
        },
      })
        .split("\n\n")
        .at(-1)
    ).toBe("After a card sort (CC BY 4.0) · https://example.org/sort");
    expect(
      boardMarkdown(PILES, cards, {
        credit: { text: "After a card sort", url: "http://example.org" },
      })
        .split("\n\n")
        .at(-1)
    ).toBe("After a card sort");
    expect(boardMarkdown(PILES, [])).toBe("");
  });
});
