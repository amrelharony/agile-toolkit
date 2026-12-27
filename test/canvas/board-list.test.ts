import { describe, expect, it } from "vitest";
import {
  boardList,
  filterList,
  isListed,
  type ListPlace,
} from "@/app/(tools)/canvas/lib/board-list";
import { freeSpot, moveTo, spotInFrame, spotInOpen } from "@/app/(tools)/canvas/lib/list-moves";
import { frameOf } from "@/app/(tools)/canvas/lib/frame-membership";
import {
  commonFrame,
  groupChoices,
  lotsInFrame,
  lotsInFrames,
  noteLots,
} from "@/app/(tools)/canvas/lib/group-by";
import { makeFrame } from "@/app/(tools)/canvas/lib/create-object";
import { objectWords } from "@/lib/whiteboard/object-words";
import type { WhiteboardFrame, WhiteboardObject } from "@/lib/stores/workspace-types";
import {
  cardFixture,
  frameFixture,
  kanbanFixture,
  lineFixture,
  shapeFixture,
  stickyFixture,
} from "./object-fixtures";

const note = (id: string, x: number, y: number, content = id, more = {}) =>
  stickyFixture({ id, x, y, w: 200, h: 200, content, z: 10, ...more });
const frame = (id: string, x: number, more: Partial<WhiteboardFrame> = {}) =>
  frameFixture({ id, x, y: 0, w: 440, h: 900, z: 1, label: id, ...more });
const A = frame("Went well", 0);
const B = frame("To improve", 472);

const names = (objects: readonly WhiteboardObject[]) =>
  boardList(objects).map((g) => `${g.name}: ${g.rows.map((o) => objectWords(o)).join(", ")}`);
const after = (objects: readonly WhiteboardObject[], changed: readonly WhiteboardObject[]) => {
  const next = new Map(changed.map((o) => [o.id, o]));
  return [
    ...objects.map((o) => next.get(o.id) ?? o),
    ...changed.filter((o) => !objects.some((x) => x.id === o.id)),
  ];
};
const inside = (board: readonly WhiteboardObject[], id: string) =>
  frameOf(board.find((o) => o.id === id)!, board)?.id ?? null;
const clash = (a: WhiteboardObject, b: WhiteboardObject) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const anyClash = (list: readonly WhiteboardObject[]) =>
  list.some((a, i) => list.slice(i + 1).some((b) => clash(a, b)));

describe("the board as a list", () => {
  it("goes through the frames in order, then what is in none, each as it's read", () => {
    const board = [
      note("loose", 1200, 40),
      note("b1", 490, 60),
      note("a3", 16, 300),
      note("a2", 230, 70),
      note("a1", 16, 60),
      B,
      A,
    ];
    expect(names(board)).toEqual([
      "Went well: a1, a2, a3",
      "To improve: b1",
      "Not in a frame: loose",
    ]);
  });

  it("keeps an empty frame, which a note can be added to, and calls a plain board just that", () => {
    expect(names([A])).toEqual(["Went well: ", "Not in a frame: "]);
    expect(names([note("a", 0, 0)])).toEqual(["On the board: a"]);
  });

  it("leaves out lines, ink and shapes that say nothing", () => {
    expect(isListed(lineFixture("arrow", { id: "c", label: "yes" }))).toBe(false);
    expect(isListed(shapeFixture("rect", { id: "s", content: "" }))).toBe(false);
    expect(isListed(shapeFixture("rect", { id: "s", content: "Start" }))).toBe(true);
    // A note with nothing on it is still a note to write on.
    expect(isListed(note("n", 0, 0, ""))).toBe(true);
  });

  it("reads a kanban by its columns", () => {
    const k = kanbanFixture({
      id: "k",
      x: 0,
      y: 0,
      w: 600,
      h: 500,
      label: "Work",
      columns: ["todo", "done"],
      columnLabels: ["To do", "Done"],
    });
    const card = (id: string, x: number, status: string) =>
      cardFixture({ id, x, y: 60, w: 200, h: 88, title: id, status, frameId: "k" });
    expect(names([k, card("second", 350, "done"), card("first", 50, "todo")])).toEqual([
      "Work: To do: first",
      "Work: Done: second",
      "Not in a frame: ",
    ]);
  });

  it("keeps only what matches, and the sections it is in", () => {
    const groups = boardList([A, B, note("apples", 16, 60), note("pears", 490, 60)]);
    const found = filterList(groups, (o) => objectWords(o).includes("pear"));
    expect(found.map((g) => g.name)).toEqual(["To improve"]);
  });
});

describe("where a thing put in a section lands", () => {
  it("takes the first gap in reading order", () => {
    expect(freeSpot({ x: 0, y: 0, w: 440, h: 900 }, { w: 200, h: 200 }, [])).toMatchObject({
      x: 0,
      y: 0,
    });
    const one = freeSpot({ x: 0, y: 0, w: 440, h: 900 }, { w: 200, h: 200 }, [
      { x: 0, y: 0, w: 200, h: 200 },
    ]);
    expect(one).toMatchObject({ x: 216, y: 0 });
    // The hole a deleted note left is filled before a new row starts.
    const hole = freeSpot({ x: 0, y: 0, w: 440, h: 900 }, { w: 200, h: 200 }, [
      { x: 216, y: 0, w: 200, h: 200 },
      { x: 0, y: 216, w: 200, h: 200 },
    ]);
    expect(hole).toMatchObject({ x: 0, y: 0 });
  });

  it("grows a full frame down, but not a locked one, nor over what's under it", () => {
    const full = frame("f", 0, { h: 232 });
    const held = [note("1", 16, 16), note("2", 232, 16)];
    const grown = spotInFrame(full, { w: 200, h: 200 }, [full, ...held]);
    expect(grown.growTo).toBeGreaterThanOrEqual(448);
    expect(grown.rect.y).toBeGreaterThanOrEqual(232);

    for (const board of [
      [{ ...full, locked: true }, ...held],
      [full, ...held, frame("under", 0, { y: 260, h: 300 })],
    ]) {
      const f = board[0] as WhiteboardFrame;
      const piled = spotInFrame(f, { w: 200, h: 200 }, board);
      expect(piled.growTo).toBeNull();
      const put = { ...note("new", piled.rect.x, piled.rect.y), z: 20 };
      expect(inside([...board, put], "new")).toBe("f");
    }
  });

  it("puts what leaves the frames under them all, a row at a time", () => {
    const board = [A, B];
    const first = spotInOpen({ w: 200, h: 200 }, board, { x: 0, y: 0 });
    expect(first.y).toBeGreaterThan(900);
    const next = spotInOpen({ w: 200, h: 200 }, [...board, note("x", first.x, first.y)], {
      x: 0,
      y: 0,
    });
    expect(next).toMatchObject({ x: first.x + 216, y: first.y });
  });
});

describe("Move to…", () => {
  const to = (id: string): ListPlace => ({ kind: "frame", id });

  it("moves several into a frame, clear of each other and of what is there", () => {
    const board = [A, B, note("1", 16, 60), note("2", 230, 60), note("b", 490, 20)];
    const out = moveTo(to("To improve"), ["1", "2"], board);
    expect(out).toMatchObject({ moved: 2, kept: 0 });
    const next = after(board, out.changed);
    expect(inside(next, "1")).toBe("To improve");
    expect(inside(next, "2")).toBe("To improve");
    expect(anyClash(next.filter((o) => o.type === "sticky"))).toBe(false);
    expect(next.find((o) => o.id === "1")).toMatchObject({ frameId: "To improve" });
  });

  it("leaves what is there already, and what's locked", () => {
    const board = [A, B, note("in", 490, 60), note("stuck", 16, 60, "x", { locked: true })];
    const out = moveTo(to("To improve"), ["in", "stuck"], board);
    expect(out.moved).toBe(0);
    expect(out.kept).toBe(1);
    expect(out.changed).toEqual([]);
  });

  it("keeps a group together", () => {
    const board = [
      A,
      B,
      note("1", 16, 60, "1", { groupId: "g" }),
      note("2", 120, 160, "2", { groupId: "g" }),
    ];
    const next = after(board, moveTo(to("To improve"), ["1"], board).changed);
    const [one, two] = ["1", "2"].map((id) => next.find((o) => o.id === id)!);
    expect([two.x - one.x, two.y - one.y]).toEqual([104, 100]);
    expect(inside(next, "1")).toBe("To improve");
  });

  it("moves a card to another column, and closes up the one it left", () => {
    const k = kanbanFixture({
      id: "k",
      x: 0,
      y: 0,
      w: 600,
      h: 600,
      columns: ["todo", "done"],
    });
    const card = (id: string, y: number) =>
      cardFixture({ id, x: 50, y, w: 200, h: 88, title: id, status: "todo", frameId: "k" });
    const board = [k, card("a", 32), card("b", 132)];
    const place: ListPlace = { kind: "column", id: "k", col: 1 };
    const next = after(board, moveTo(place, ["a"], board).changed);
    expect(next.find((o) => o.id === "a")).toMatchObject({ status: "done", frameId: "k", y: 32 });
    expect(next.find((o) => o.id === "b")).toMatchObject({ status: "todo", y: 32 });
    // A note has no place in a column.
    const withNote = [...board, note("n", 900, 0)];
    const kept = moveTo(place, ["n"], withNote);
    expect(kept).toMatchObject({ moved: 0, kept: 1, changed: [] });
  });

  it("takes a card out of a kanban for good", () => {
    const k = kanbanFixture({ id: "k", x: 0, y: 0, w: 600, h: 600, columns: ["todo", "done"] });
    const c = cardFixture({ id: "c", x: 50, y: 32, w: 200, h: 88, status: "todo", frameId: "k" });
    const out = moveTo({ kind: "open" }, ["c"], [k, c]);
    const next = after([k, c], out.changed);
    expect(
      boardList(next)
        .at(-1)!
        .rows.map((o) => o.id)
    ).toEqual(["c"]);
  });
});

describe("Sort into groups", () => {
  const facts = {
    colorName: (c: string) => ({ "#fff176": "Yellow", "#90caf9": "Blue" })[c] ?? c,
    person: (o: WhiteboardObject) => o.createdByName ?? null,
  };
  const n = (id: string, i: number, more = {}) => note(id, i * 216, 0, id, more);
  const pile = [
    n("1", 0, { color: "#90caf9", createdByName: "Sam", tags: ["ux"], dotVotes: 1 }),
    n("2", 1, { color: "#fff176", createdByName: "Mona", dotVotes: 3 }),
    n("3", 2, { color: "#90caf9", createdByName: "Mona", tags: ["api", "ux"] }),
  ];
  const lots = (by: Parameters<typeof noteLots>[0]) =>
    noteLots(by, pile, facts).map((l) => `${l.name}: ${l.ids.join(" ")}`);

  it("goes by colour, person, first tag or votes, with what has none last", () => {
    expect(lots("color")).toEqual(["Blue: 1 3", "Yellow: 2"]);
    expect(lots("person")).toEqual(["Mona: 2 3", "Sam: 1"]);
    expect(lots("tag")).toEqual(["api: 3", "ux: 1", "No tag: 2"]);
    expect(lots("votes")).toEqual(["3 votes: 2", "1 vote: 1", "No votes: 3"]);
  });

  it("offers only what tells them apart", () => {
    const same = pile.map((o) => ({ ...o, color: "#fff176", tags: undefined }));
    expect(groupChoices(same as WhiteboardObject[], facts)).toEqual(["person", "votes"]);
    expect(groupChoices([pile[0]], facts)).toEqual([]);
  });

  it("makes a frame for each lot, beside the board, with its notes in it", () => {
    let id = 0;
    const out = lotsInFrames(noteLots("color", pile, facts), pile, (rect, label) =>
      makeFrame({ boardId: "b", z: 0, id: `f${id++}` }, rect, label)
    );
    expect(out.moved).toBe(3);
    expect(out.frames.map((f) => f.label)).toEqual(["Blue", "Yellow"]);
    const next = after(pile, out.changed);
    expect(["1", "3", "2"].map((x) => inside(next, x))).toEqual(["f0", "f0", "f1"]);
    expect(out.frames[0].x).toBeGreaterThan(632);
    expect(anyClash(next.filter((o) => o.type === "sticky"))).toBe(false);
  });

  it("counts a group of two colours once, and puts it in one frame, whole", () => {
    const mixed = [
      n("a", 0, { color: "#fff176", groupId: "g" }),
      n("b", 1, { color: "#90caf9", groupId: "g" }),
      n("c", 2, { color: "#fff176" }),
    ];
    let id = 0;
    const sort = (board: WhiteboardObject[]) =>
      lotsInFrames(noteLots("color", board, facts), board, (rect, label) =>
        makeFrame({ boardId: "b", z: 0, id: `m${id++}` }, rect, label)
      );
    const out = sort(mixed);
    expect(out.moved).toBe(3);
    // One yellow and one blue: a tie, so the first colour's frame takes both.
    expect(out.frames.map((f) => f.label)).toEqual(["Yellow"]);
    const next = after(mixed, out.changed);
    expect(["a", "b", "c"].map((x) => inside(next, x))).toEqual(["m0", "m0", "m0"]);
    // Laid out once: the frame starts with the group, with no hole where it was.
    const first = next.find((o) => o.id === "a")!;
    expect([first.x - out.frames[0].x, first.y - out.frames[0].y]).toEqual([16, 16]);

    // More blue than yellow in it: the blue frame's.
    const blue = [...mixed, n("d", 3, { color: "#90caf9", groupId: "g" })];
    const most = sort(blue);
    expect(most.moved).toBe(4);
    expect(most.frames.map((f) => f.label)).toEqual(["Yellow", "Blue"]);
    const after2 = after(blue, most.changed);
    const [yellow, blues] = most.frames;
    expect(["a", "b", "d", "c"].map((x) => inside(after2, x))).toEqual([
      blues.id,
      blues.id,
      blues.id,
      yellow.id,
    ]);
    const c = after2.find((o) => o.id === "c")!;
    expect([c.x - yellow.x, c.y - yellow.y]).toEqual([16, 16]);

    // Locked, none of it moves, and each of its notes is counted as kept once.
    const locked = mixed.map((o) => (o.id === "a" ? { ...o, locked: true } : o));
    expect(sort(locked as WhiteboardObject[])).toMatchObject({ moved: 1, kept: 2 });
  });

  it("leaves no gap in a frame for a group of two colours", () => {
    const f = frame("f", 0, { w: 660, h: 460 });
    const held = [
      note("c", 16, 16, "c", { color: "#fff176", w: 100 }),
      note("a", 132, 16, "a", { color: "#fff176", w: 100, groupId: "g" }),
      note("b", 248, 16, "b", { color: "#90caf9", w: 100, groupId: "g" }),
      note("d", 364, 16, "d", { color: "#90caf9", w: 100 }),
    ];
    const board = [f, ...held];
    const move = lotsInFrame(noteLots("color", held, facts), f, board);
    const moves = move.changed.map((o) => o.id);
    expect(move.moved).toBe(4);
    expect(moves).toEqual(["c", "a", "b", "d"]);
  });

  it("keeps one frame's notes in it, lot by lot", () => {
    const f = frame("f", 0, { w: 440, h: 460 });
    const held = [
      note("1", 16, 16, "1", { color: "#90caf9" }),
      note("2", 232, 16, "2", { color: "#fff176" }),
      note("3", 16, 232, "3", { color: "#90caf9" }),
    ];
    const board = [f, ...held];
    expect(commonFrame(held, board)?.id).toBe("f");
    expect(commonFrame([...held, n("out", 9)], [...board, n("out", 9)])).toBeNull();
    const next = after(board, lotsInFrame(noteLots("color", held, facts), f, board).changed);
    expect(boardList(next)[0].rows.map((o) => o.id)).toEqual(["1", "3", "2"]);
    expect(["1", "2", "3"].map((x) => inside(next, x))).toEqual(["f", "f", "f"]);
  });
});
