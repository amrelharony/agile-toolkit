/**
 * What a frame holds (Canvas round 2, PR 10; lib/frame-membership): the
 * centre rule, the topmost frame, no nesting, a kanban first, and the
 * frameId a move records; with the tab's count, a new sticky's colour, a
 * drop into a frame drawn over it, Tidy contents' layout and the drop
 * highlight.
 */
import { describe, expect, it } from "vitest";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { isValidObject } from "@/lib/whiteboard/object-validator";
import {
  besideFrames,
  dropTargets,
  frameAt,
  frameCounts,
  frameDropChange,
  frameMembers,
  frameOf,
  placedCopies,
  placedNew,
  raiseOrder,
  tidyContentsLayout,
  tidyKeepsFrames,
  withFrameId,
  withFrameIds,
  zUnder,
} from "@/app/(tools)/canvas/lib/frame-membership";
import {
  cardFixture,
  frameFixture,
  kanbanFixture,
  lineFixture,
  stickyFixture,
  textFixture,
} from "./object-fixtures";

const byIdOf = (objects: readonly WhiteboardObject[]) => new Map(objects.map((o) => [o.id, o]));
const ids = (objects: readonly WhiteboardObject[] | undefined) => (objects ?? []).map((o) => o.id);

// A 400 x 300 frame at the origin, under what's on it.
const glad = frameFixture({ id: "glad", label: "Glad", x: 0, y: 0, w: 400, h: 300, z: 1 });

describe("frame membership", () => {
  it("is by the centre: half in by its middle is in, a corner over the edge is not", () => {
    const inside = stickyFixture({ id: "in", x: 300, y: 200, w: 160, h: 80, z: 2 }); // centre 380, 240
    const corner = stickyFixture({ id: "out", x: 350, y: 250, w: 160, h: 160, z: 3 }); // centre 430, 330
    const board = [glad, inside, corner];
    expect(frameOf(inside, board)?.id).toBe("glad");
    expect(frameOf(corner, board)).toBeNull();
    expect(ids(frameMembers(board).get("glad"))).toEqual(["in"]);
  });

  it("goes to the topmost frame where frames overlap, a later one on a tie", () => {
    const sad = frameFixture({ id: "sad", x: 200, y: 0, w: 400, h: 300, z: 5 });
    const tie = frameFixture({ id: "tie", x: 200, y: 0, w: 400, h: 300, z: 5 });
    const note = stickyFixture({ id: "n", x: 250, y: 100, w: 100, h: 100, z: 9 });
    expect(frameAt([glad, sad], { x: 300, y: 150 })?.id).toBe("sad");
    expect(frameOf(note, [glad, sad, note])?.id).toBe("sad");
    expect(frameOf(note, [glad, sad, tie, note])?.id).toBe("tie");
  });

  it("never nests frames, and holds no kanban or connector", () => {
    const inner = frameFixture({ id: "inner", x: 50, y: 50, w: 100, h: 100, z: 4 });
    const kanban = kanbanFixture({ id: "k", x: 60, y: 160, w: 120, h: 100, z: 5 });
    const board = [glad, inner, kanban];
    expect(frameOf(inner, board)).toBeNull();
    expect(frameOf(kanban, board)).toBeNull();
    expect(frameMembers(board).get("glad")).toBeUndefined();
  });

  it("leaves a kanban's things to the kanban: its box first, and its cards by frameId", () => {
    const kanban = kanbanFixture({ id: "k", x: 20, y: 20, w: 300, h: 200, z: 2 });
    const inKanban = stickyFixture({ id: "s", x: 40, y: 40, w: 40, h: 40, z: 3 });
    // A card the kanban holds by its frameId, wherever it has been put.
    const held = cardFixture({ id: "c", x: 330, y: 240, w: 40, h: 40, z: 3, frameId: "k" });
    const board = [glad, kanban, inKanban, held];
    expect(frameOf(inKanban, board)).toBeNull();
    expect(frameOf(held, board)).toBeNull();
    expect(withFrameId(held, board)).toBe(held);
  });

  it("holds nothing in a rotated frame or a story map's", () => {
    const tilted = frameFixture({ id: "t", x: 0, y: 0, w: 400, h: 300, z: 1, rotation: 10 });
    const map = frameFixture({
      id: "map",
      x: 0,
      y: 0,
      w: 400,
      h: 300,
      z: 1,
      sourceRef: { tool: "story-mapper", entityId: "m1" },
    });
    const note = stickyFixture({ id: "n", x: 10, y: 10, w: 40, h: 40, z: 2 });
    expect(frameOf(note, [tilted, note])).toBeNull();
    expect(frameOf(note, [map, note])).toBeNull();
  });

  it("is worked out again after a move: in, out and across, and says nothing when it stays", () => {
    const sad = frameFixture({ id: "sad", x: 500, y: 0, w: 300, h: 300, z: 1 });
    const note = stickyFixture({ id: "n", x: 600, y: 600, w: 100, h: 100, z: 2 });
    const board = [glad, sad, note];
    expect(withFrameId(note, board)).toBe(note);
    const intoGlad = withFrameId({ ...note, x: 100, y: 100 }, board);
    expect(intoGlad.frameId).toBe("glad");
    const toSad = withFrameId({ ...intoGlad, x: 600, y: 50 }, board);
    expect(toSad.frameId).toBe("sad");
    const out = withFrameId({ ...toSad, x: 1000 }, board);
    expect(out.frameId).toBeUndefined();
    expect(out).toHaveProperty("frameId");
    // Already right: the same object, so nothing is written.
    expect(withFrameId(toSad, board)).toBe(toSad);
    // A stale frameId (a pasted copy's old frame) is put right.
    const pasted = withFrameIds([{ ...note, x: 100, y: 100, frameId: "gone" }], board);
    expect(pasted[0].frameId).toBe("glad");
  });

  it("counts what a frame holds for its tab, its text boxes aside", () => {
    const prompt = textFixture({ id: "q", x: 16, y: 12, w: 368, h: 48, z: 2 });
    const notes = [1, 2, 3].map((i) =>
      stickyFixture({ id: `s${i}`, x: i * 100, y: 100, w: 80, h: 80, z: 2 + i })
    );
    const arrow = lineFixture("arrow", { id: "a", x: 300, y: 250, w: -100, h: -20, z: 9 });
    const empty = frameFixture({ id: "empty", x: 1000, y: 0, w: 100, h: 100, z: 1 });
    const counts = frameCounts([glad, empty, prompt, ...notes, arrow]);
    expect(counts.get("glad")).toBe(4);
    expect(counts.has("empty")).toBe(false);
  });

  it("takes a frame's sticky colour from a peer only as a colour", () => {
    expect(isValidObject({ ...glad, stickyColor: "#bef264" })).toBe(true);
    expect(isValidObject({ ...glad, stickyColor: "" })).toBe(true);
    expect(isValidObject({ ...glad, stickyColor: 7 })).toBe(false);
    expect(isValidObject({ ...glad, stickyColor: "x".repeat(200) })).toBe(false);
  });

  it("gives a new sticky its frame's sticky colour, and leaves a frame without one alone", () => {
    const tinted = { ...glad, stickyColor: "#bef264" };
    const note = stickyFixture({ id: "n", x: 100, y: 100, w: 80, h: 80, z: 9, color: "#fde68a" });
    expect(placedNew(note, [tinted])).toMatchObject({ frameId: "glad", color: "#bef264" });
    expect(placedNew(note, [glad])).toMatchObject({ frameId: "glad", color: "#fde68a" });
    // "" is the sticky tool's own colour.
    expect(placedNew(note, [{ ...glad, stickyColor: "" }]).color).toBe("#fde68a");
    const card = cardFixture({ id: "c", x: 100, y: 100, w: 80, h: 80, z: 9 });
    expect(placedNew(card, [tinted])).toMatchObject({ frameId: "glad" });
    expect(placedNew(card, [tinted])).not.toHaveProperty("color", "#bef264");
  });

  it("puts a new frame drawn round what's there under it, and one round nothing where it is", () => {
    const a = stickyFixture({ id: "a", x: 20, y: 20, w: 40, h: 40, z: 6 });
    const b = stickyFixture({ id: "b", x: 120, y: 20, w: 40, h: 40, z: 4 });
    const drawn = frameFixture({ id: "new", x: 0, y: 0, w: 300, h: 200, z: 10 });
    expect(placedNew(drawn, [a, b]).z).toBe(3);
    expect(placedNew({ ...drawn, x: 2000 }, [a, b]).z).toBe(10);
    expect(zUnder(drawn, [a, b])).toBe(3);
    expect(zUnder({ ...drawn, z: 1 }, [a, b])).toBe(1);
  });

  it("puts a frame drawn round other frames under them, each keeping what it holds", () => {
    // Three columns made first, then their notes, then a frame round them all.
    const cols = [0, 1, 2].map((i) =>
      frameFixture({ id: `c${i}`, x: i * 500, y: 0, w: 440, h: 600, z: i + 1 })
    );
    const notes = [0, 1, 2].flatMap((i) => [
      stickyFixture({ id: `n${i}a`, x: i * 500 + 16, y: 68, w: 200, h: 160, z: 4 + 2 * i }),
      stickyFixture({ id: `n${i}b`, x: i * 500 + 232, y: 68, w: 200, h: 160, z: 5 + 2 * i }),
    ]);
    const loose = stickyFixture({ id: "loose", x: 600, y: 700, w: 100, h: 100, z: 30 });
    const board = [...cols, ...notes, loose];
    const round = frameFixture({ id: "retro", x: -40, y: -40, w: 1520, h: 900, z: 31 });
    const placed = placedNew(round, board);
    expect(placed.z).toBeLessThan(1);
    const held = frameMembers([...board, placed]);
    expect(ids(held.get("c0"))).toEqual(["n0a", "n0b"]);
    expect(ids(held.get("c2"))).toEqual(["n2a", "n2b"]);
    // What no column holds is the new frame's.
    expect(ids(held.get("retro"))).toEqual(["loose"]);
    // One clipping a column's edge still goes under it: its centre is in.
    const clipped = placedNew({ ...round, w: 1400 }, board);
    expect(frameOf(notes[5], [...board, clipped])?.id).toBe("c2");
    // A frame drawn inside a bigger one, round its notes, goes over it.
    const big = frameFixture({ id: "big", x: 0, y: 0, w: 1000, h: 1000, z: 1 });
    const note = stickyFixture({ id: "n", x: 100, y: 100, w: 100, h: 100, z: 5 });
    const inner = placedNew(frameFixture({ id: "in", x: 50, y: 50, w: 300, h: 300, z: 9 }), [
      big,
      note,
    ]);
    expect(inner.z).toBe(4);
    expect(frameOf(note, [big, note, inner])?.id).toBe("in");
  });

  it("puts a frame drawn inside a bigger one over it, over the bigger one's middle too", () => {
    // "Sprint 12" under its notes, and "Blockers" drawn round the middle
    // two, over Sprint 12's centre (1000, 600).
    const sprint = frameFixture({ id: "sprint", x: 0, y: 0, w: 2000, h: 1200, z: 1 });
    const mid = [0, 1].map((i) =>
      stickyFixture({ id: `m${i}`, x: 880 + i * 120, y: 520, w: 100, h: 100, z: 5 + i })
    );
    const far = stickyFixture({ id: "far", x: 100, y: 100, w: 100, h: 100, z: 7 });
    const board = [sprint, ...mid, far];
    const drawn = frameFixture({ id: "blk", x: 800, y: 450, w: 400, h: 300, z: 9 });
    const blockers = placedNew(drawn, board);
    expect(blockers.z).toBe(4);
    const held = frameMembers([...board, blockers]);
    expect(ids(held.get("blk"))).toEqual(["m0", "m1"]);
    expect(ids(held.get("sprint"))).toEqual(["far"]);
    // Sticking out past its edge a little: still a section of it.
    const edge = placedNew({ ...drawn, x: 1650 }, board);
    expect(edge.z).toBeGreaterThan(sprint.z);
    // A smaller frame pasted there, over the same notes: the same.
    const [pasted] = placedCopies([drawn], board);
    expect(pasted.z).toBe(4);
  });

  it("puts a frame over another's edge under it, so each keeps what it holds", () => {
    // Retro columns, each under its two notes, 16 px apart.
    const cols = [0, 1].map((i) =>
      frameFixture({ id: `c${i}`, x: i * 456, y: 0, w: 440, h: 600, z: i + 1 })
    );
    const notes = [0, 1].flatMap((i) => [
      stickyFixture({ id: `n${i}a`, x: i * 456 + 16, y: 68, w: 200, h: 160, z: 3 + 2 * i }),
      stickyFixture({ id: `n${i}b`, x: i * 456 + 232, y: 68, w: 200, h: 160, z: 4 + 2 * i }),
    ]);
    const board = [...cols, ...notes];
    // A column's copy pasted round a point just inside the second column:
    // over its centre, and over the first's right-hand notes.
    const copy = frameFixture({ id: "copy", x: 280, y: 0, w: 440, h: 600, z: 9 });
    const [pasted] = placedCopies([copy], board);
    const held = frameMembers([...board, pasted]);
    expect(ids(held.get("c0"))).toEqual(["n0a", "n0b"]);
    expect(ids(held.get("c1"))).toEqual(["n1a", "n1b"]);
    expect(held.has("copy")).toBe(false);
    // One drawn over a column's right 150 px, clear of its centre, too.
    const drawn = placedNew(frameFixture({ id: "d", x: 290, y: 40, w: 300, h: 200, z: 9 }), [
      cols[0],
      ...notes.slice(0, 2),
    ]);
    expect(frameOf(notes[1], [cols[0], ...notes.slice(0, 2), drawn])?.id).toBe("c0");
  });

  it("puts a section sticking out of its column over it, though it clips the next column", () => {
    // Mad / Sad from a retro: 32 px apart, each column under the next.
    const mad = frameFixture({ id: "mad", x: 0, y: 140, w: 440, h: 600, z: 3 });
    const sad = frameFixture({ id: "sad", x: 472, y: 140, w: 440, h: 600, z: 6 });
    const madNotes = [16, 232].map((x, i) =>
      stickyFixture({ id: `m${i}`, x, y: 200, w: 200, h: 160, z: 7 + i })
    );
    const sadNotes = [488, 600].map((x, i) =>
      stickyFixture({ id: `s${i}`, x, y: 200, w: 100, h: 100, z: 20 + i })
    );
    const board = [mad, sad, ...madNotes, ...sadNotes];
    // "Blockers" round two of Sad's notes, 42 px past Sad's left edge and
    // 10 px into Mad, where none of Mad's notes' middles are.
    const drawn = frameFixture({ id: "blk", x: 430, y: 160, w: 300, h: 200, z: 30 });
    const blockers = placedNew(drawn, board);
    expect(blockers.z).toBeGreaterThan(sad.z);
    const held = frameMembers([...board, blockers]);
    expect(ids(held.get("blk"))).toEqual(["s0", "s1"]);
    expect(ids(held.get("mad"))).toEqual(["m0", "m1"]);
    expect(held.has("sad")).toBe(false);
    // A frame's copy pasted there, 18 px into Mad: the same.
    const [pasted] = placedCopies([{ ...drawn, id: "copy", x: 422, y: 200 }], board);
    expect(pasted.z).toBeGreaterThan(sad.z);
    const after = frameMembers([...board, pasted]);
    expect(ids(after.get("copy"))).toEqual(["s0", "s1"]);
    expect(ids(after.get("mad"))).toEqual(["m0", "m1"]);
  });

  it("puts a frame over part of a kanban under it, its cards over the frame", () => {
    // A kanban's cards are its own however frames stack: a frame over
    // its Done column, clear of its middle, still goes under it.
    const k = kanbanFixture({ id: "k", x: 0, y: 0, w: 900, h: 600, z: 3 });
    const cards = [40, 140].map((y, i) =>
      cardFixture({ id: `d${i}`, x: 612, y, w: 276, h: 88, z: 4 + i })
    );
    const f = placedNew(frameFixture({ id: "f", x: 580, y: 0, w: 720, h: 400, z: 10 }), [
      k,
      ...cards,
    ]);
    expect(f.z).toBeLessThan(k.z);
    expect(frameMembers([k, ...cards, f]).has("f")).toBe(false);
  });

  it("keeps a section over its column when it takes a lower neighbour's note", () => {
    // Built by hand left to right: each column under the next. A Mad note
    // hangs past Mad's edge, its middle still in Mad.
    const mad = frameFixture({ id: "mad", x: 0, y: 0, w: 440, h: 600, z: 1 });
    const m = stickyFixture({ id: "m", x: 300, y: 100, w: 200, h: 160, z: 2 });
    const sad = frameFixture({ id: "sad", x: 472, y: 0, w: 440, h: 600, z: 3 });
    const s0 = stickyFixture({ id: "s0", x: 488, y: 100, w: 200, h: 160, z: 4 });
    const s1 = stickyFixture({ id: "s1", x: 600, y: 300, w: 200, h: 160, z: 5 });
    const board = [mad, m, sad, s0, s1];
    // A section 80% inside Sad, round Sad's notes and the hanging note's middle.
    const section = placedNew(
      frameFixture({ id: "sec", x: 390, y: 80, w: 400, h: 400, z: 6 }),
      board
    );
    expect(section.z).toBeGreaterThanOrEqual(sad.z);
    const held = frameMembers([...board, section]);
    // It holds what it was drawn round, Sad's notes with it.
    expect(ids(held.get("sec"))).toEqual(["m", "s0", "s1"]);
    expect(held.has("sad")).toBe(false);
  });

  it("sets a frame's copy beside the frames and kanbans in its way, level with its original", () => {
    const sad = frameFixture({ id: "sad", x: 432, y: 0, w: 400, h: 300, z: 2 });
    const kanban = kanbanFixture({ id: "k", x: 864, y: 200, w: 300, h: 300, z: 3 });
    const note = stickyFixture({ id: "n", x: 74, y: 74, w: 80, h: 80, z: 9 });
    // Glad's copy and its note's, 24 px down and right of them.
    const copy = { ...glad, id: "copy", x: 24, y: 24, z: 10 };
    const moved = besideFrames([copy, note], [glad, sad, kanban], { x: 24, y: 24 });
    expect(moved[0]).toMatchObject({ x: 1196, y: 0 });
    expect(moved[1]).toMatchObject({ x: 1246, y: 50 });
    // Clear of every frame already (its original gone): where it was put.
    const clear = besideFrames([copy, note], [sad], { x: 24, y: 24 });
    expect(clear[0]).toMatchObject({ x: 24, y: 24 });
    // No frame among the copies: as they are.
    expect(besideFrames([note], [glad], { x: 24, y: 24 })[0]).toMatchObject({ x: 74, y: 74 });
  });

  it("raises what's dropped into a frame drawn over it, and records the frame", () => {
    const over = { ...glad, z: 8 };
    const note = stickyFixture({ id: "n", x: 100, y: 100, w: 80, h: 80, z: 3 });
    const board = [over, note];
    expect(frameDropChange(note, board, byIdOf(board))).toEqual({ frameId: "glad", raise: true });
    const above = { ...note, z: 9, frameId: "glad" };
    expect(frameDropChange(above, [over, above], byIdOf([over, above]))).toBeNull();
  });

  it("raises what a drop takes over a frame in the order it was stacked, frames left", () => {
    const pile = [
      stickyFixture({ id: "top", z: 11 }),
      stickyFixture({ id: "under", z: 10 }),
      // Moved too, already over the frame, but stacked over the pile.
      textFixture({ id: "label", z: 30 }),
      // Moved, under the pile: it stays where it is.
      stickyFixture({ id: "low", z: 2 }),
      frameFixture({ id: "carried", z: 12 }),
    ];
    // Picked top first, but the one under goes up first, then the rest over it.
    expect(raiseOrder(pile, new Set(["top", "under"]))).toEqual(["under", "top", "label"]);
    expect(raiseOrder(pile, new Set())).toEqual([]);
  });

  it("lays out Tidy contents under the frame's headings, in the columns that fit its width", () => {
    const frame = { x: 0, y: 0, w: 460, h: 200 };
    const heading = { x: 16, y: 12, w: 428, h: 48 };
    const nodes = Array.from({ length: 5 }, (_, i) => ({
      id: `n${i}`,
      x: 300 - i * 50,
      y: 100 + i * 7,
      w: 200,
      h: 160,
    }));
    const { spots, h } = tidyContentsLayout(frame, nodes, [heading]);
    // Two 200 px columns fit in 428 (16 px apart), three don't.
    const xs = new Set(Object.values(spots).map((p) => p.x));
    expect(Array.from(xs).sort((a, b) => a - b)).toEqual([16, 232]);
    // Under the heading, and the frame grows to hold the three rows.
    expect(Math.min(...Object.values(spots).map((p) => p.y))).toBe(68);
    expect(h).toBe(68 + 3 * 160 + 2 * 16 + 16);
    // Nothing to lay out: the frame as it is.
    expect(tidyContentsLayout(frame, [])).toEqual({ spots: {}, h: 200 });
  });

  it("tidies a retro column's notes two to a row, where its template and Tab put them", () => {
    // A retro column: 440 wide, its question at the top, 200 x 160 notes.
    const column = { x: 0, y: 0, w: 440, h: 600 };
    const question = { x: 16, y: 12, w: 408, h: 48 };
    const notes = Array.from({ length: 6 }, (_, i) => ({
      id: `n${i}`,
      x: 16,
      y: 68 + i * 30,
      w: 200,
      h: 160,
    }));
    const { spots, h } = tidyContentsLayout(column, notes, [question]);
    const xs = new Set(Object.values(spots).map((p) => p.x));
    expect(Array.from(xs).sort((a, b) => a - b)).toEqual([16, 232]);
    const ys = new Set(Object.values(spots).map((p) => p.y));
    expect(Array.from(ys).sort((a, b) => a - b)).toEqual([68, 244, 420]);
    // Three rows fit: the column stays as it is.
    expect(h).toBe(600);
  });

  it("lets a tidy through only when every frame keeps what it held", () => {
    const upper = frameFixture({ id: "up", x: 0, y: 0, w: 440, h: 400, z: 5 });
    const lower = frameFixture({ id: "low", x: 0, y: 450, w: 440, h: 400, z: 1 });
    const mine = stickyFixture({ id: "m", x: 20, y: 20, w: 200, h: 160, z: 6 });
    const theirs = stickyFixture({ id: "t", x: 20, y: 460, w: 200, h: 40, z: 2 });
    const board = [upper, lower, mine, theirs];
    // Moved within its frame: fine.
    expect(tidyKeepsFrames("up", [{ ...mine, x: 16, y: 16 }], board)).toBe(true);
    // Grown over the lower frame's top, the upper (on top) would take its note.
    expect(
      tidyKeepsFrames(
        "up",
        [
          { ...upper, h: 520 },
          { ...mine, x: 16 },
        ],
        board
      )
    ).toBe(false);
    // A note laid out past the frame's bottom leaves it.
    expect(tidyKeepsFrames("up", [{ ...mine, y: 600 }], board)).toBe(false);
  });

  it("lights up the frame a drag takes objects into, not the one they started in", () => {
    const sad = frameFixture({ id: "sad", x: 500, y: 0, w: 300, h: 300, z: 1 });
    const start = { x: 100, y: 100, w: 80, h: 80 };
    const note = stickyFixture({ id: "n", ...start, z: 4 });
    expect(Array.from(dropTargets([glad, sad, note], { n: start }))).toEqual([]);
    const moved = { ...note, x: 600 };
    expect(Array.from(dropTargets([glad, sad, moved], { n: start }))).toEqual(["sad"]);
    // A frame dragged carries what it holds: nothing drops into another.
    const g = { ...glad, x: 600 };
    expect(
      Array.from(dropTargets([g, sad, moved], { glad: { x: 0, y: 0, w: 400, h: 300 }, n: start }))
    ).toEqual([]);
  });
});
