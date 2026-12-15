import { describe, expect, it } from "vitest";

/**
 * Tidy up (lib/whiteboard/layout, canvas round 2 PR 4): the selection as a
 * grid in reading order, 16 px apart, from the pile's top-left. A rough
 * grid or row keeps its column count; a heap gets √n columns. Built on
 * gridLayout, whose `fit` sizes each column and row to what's in it.
 */

import {
  gridLayout,
  readingRows,
  TIDY_GAP,
  tidyColumns,
  tidyUp,
  type TidyNode,
} from "@/lib/whiteboard/layout";

const note = (id: string, x: number, y: number, w = 200, h = 160): TidyNode => ({
  id,
  x,
  y,
  w,
  h,
});

describe("gridLayout", () => {
  it("gives every cell the largest node's size, as before", () => {
    const out = gridLayout(
      [
        { id: "a", w: 100, h: 50 },
        { id: "b", w: 300, h: 80 },
        { id: "c", w: 100, h: 50 },
      ],
      { cols: 2, gap: 10 }
    );
    expect(out).toEqual({ a: { x: 0, y: 0 }, b: { x: 310, y: 0 }, c: { x: 0, y: 90 } });
  });

  it("with fit, sizes each column to its widest and each row to its tallest", () => {
    const out = gridLayout(
      [
        { id: "a", w: 100, h: 50 },
        { id: "b", w: 300, h: 80 },
        { id: "c", w: 120, h: 40 },
        { id: "d", w: 50, h: 40 },
      ],
      { cols: 2, gap: 10, originX: 5, originY: 7, fit: true }
    );
    expect(out).toEqual({
      a: { x: 5, y: 7 },
      b: { x: 5 + 120 + 10, y: 7 },
      c: { x: 5, y: 7 + 80 + 10 },
      d: { x: 5 + 120 + 10, y: 7 + 80 + 10 },
    });
  });
});

describe("reading order", () => {
  it("bands rows by their tops (within half the median height), each left to right", () => {
    const rows = readingRows([
      note("b", 300, 10),
      note("d", 260, 230),
      note("a", 0, 0),
      note("c", 20, 240),
      // 70 px under the row's first top: still that row (half of 160 is 80).
      note("e", 600, 70),
    ]);
    expect(rows.map((r) => r.map((n) => n.id))).toEqual([
      ["a", "b", "e"],
      ["c", "d"],
    ]);
  });
});

describe("the column count", () => {
  it("keeps a rough grid's own count (its longest row)", () => {
    const rows = readingRows([
      note("a", 0, 0),
      note("b", 230, 12),
      note("c", 470, -8),
      note("d", 5, 200),
      note("e", 240, 190),
    ]);
    expect(tidyColumns(rows)).toBe(3);
  });

  it("keeps a row a row, and a column a column", () => {
    expect(tidyColumns(readingRows([note("a", 0, 0), note("b", 250, 5), note("c", 520, 0)]))).toBe(
      3
    );
    expect(tidyColumns(readingRows([note("a", 0, 0), note("b", 5, 200), note("c", 0, 410)]))).toBe(
      1
    );
  });

  it("gives a heap √n columns, rounded up", () => {
    // Ten notes dropped on top of one another, a few px apart.
    const heap = Array.from({ length: 10 }, (_, i) => note(`n${i}`, i * 7, (i % 3) * 9));
    expect(tidyColumns(readingRows(heap))).toBe(4);
  });
});

describe("tidyUp", () => {
  it("lays a heap out from its top-left corner, 16 px apart, in reading order", () => {
    const heap = [
      note("c", 40, 30),
      note("a", 10, 5),
      note("b", 25, 20),
      note("d", 55, 45),
      note("e", 70, 60),
    ];
    const out = tidyUp(heap);
    // Five in a heap: 3 columns. The first row's top is 5, so all of them
    // band together (within 80 px); left to right, a b c d e.
    expect(TIDY_GAP).toBe(16);
    expect(out).toEqual({
      a: { x: 10, y: 5 },
      b: { x: 10 + 216, y: 5 },
      c: { x: 10 + 432, y: 5 },
      d: { x: 10, y: 5 + 176 },
      e: { x: 10 + 216, y: 5 + 176 },
    });
  });

  it("evens out a rough grid without reordering it", () => {
    const out = tidyUp([
      note("a", 0, 0),
      note("b", 230, 12),
      note("c", 470, -8),
      note("d", 5, 200),
      note("e", 240, 190),
    ]);
    expect(out).toEqual({
      a: { x: 0, y: -8 },
      b: { x: 216, y: -8 },
      c: { x: 432, y: -8 },
      d: { x: 0, y: 168 },
      e: { x: 216, y: 168 },
    });
  });

  it("fits mixed sizes: a big group's cell doesn't spread out the notes", () => {
    const out = tidyUp([note("group", 0, 0, 500, 300), note("a", 520, 10), note("b", 760, 5)]);
    // One row of three: each column as wide as what's in it.
    expect(out).toEqual({
      group: { x: 0, y: 0 },
      a: { x: 516, y: 0 },
      b: { x: 516 + 216, y: 0 },
    });
  });

  it("leaves one node where it is, and nothing for none", () => {
    expect(tidyUp([note("a", 30, 40)])).toEqual({ a: { x: 30, y: 40 } });
    expect(tidyUp([])).toEqual({});
  });
});
