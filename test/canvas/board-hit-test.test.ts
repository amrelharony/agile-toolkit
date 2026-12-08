// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  hitsObject,
  isTitleTab,
  objectAtPoint,
  pansAsBoard,
  tableCellAt,
  titleTabBox,
  toLocalPoint,
} from "@/app/(tools)/canvas/lib/board-hit-test";
import {
  frameFixture,
  kanbanFixture,
  lineFixture,
  shapeFixture,
  stickyFixture,
} from "./object-fixtures";

/**
 * The touch model reads a finger's gesture from what lies under it on the
 * board (lib/board-hit-test), not from the element the press landed on.
 */

describe("board hit test", () => {
  const sticky = stickyFixture({ id: "s", x: 100, y: 100, w: 100, h: 100, z: 2 });
  const frame = frameFixture({ id: "f", x: 0, y: 0, w: 400, h: 300, z: 1 });

  it("finds the topmost object, a later one winning a tie", () => {
    const under = stickyFixture({ id: "under", x: 100, y: 100, w: 100, h: 100, z: 2 });
    expect(objectAtPoint([sticky, under], { x: 150, y: 150 })?.id).toBe("under");
    const top = stickyFixture({ id: "top", x: 100, y: 100, w: 100, h: 100, z: 5 });
    expect(objectAtPoint([top, sticky], { x: 150, y: 150 })?.id).toBe("top");
    expect(objectAtPoint([sticky], { x: 50, y: 50 })).toBeNull();
  });

  it("counts an unselected frame's body as bare board, not its name tab", () => {
    expect(objectAtPoint([frame], { x: 50, y: 50 })).toBeNull();
    expect(pansAsBoard(frame, false, [])).toBe(true);
    // The name tab sits in the 26 px above the body.
    expect(isTitleTab(frame, { x: 20, y: -10 })).toBe(true);
    expect(objectAtPoint([frame], { x: 20, y: -10 })?.id).toBe("f");
    expect(pansAsBoard(frame, true, [])).toBe(false);
    // Selected, the whole of it is the frame's.
    expect(objectAtPoint([frame], { x: 50, y: 50 }, ["f"])?.id).toBe("f");
    expect(pansAsBoard(frame, false, ["f"])).toBe(false);
    // What lies on the frame is found as usual.
    expect(objectAtPoint([frame, sticky], { x: 150, y: 150 })?.id).toBe("s");
  });

  it("makes the name tab only as wide as its label", () => {
    // "Frame label" at 14 px: about 110 px of tab from x 6.
    const box = titleTabBox(frame)!;
    expect(box.x).toBe(6);
    expect(box.y).toBe(-26);
    expect(box.w).toBeGreaterThan(90);
    expect(box.w).toBeLessThan(130);
    // Bare board beside the label, above the frame, is no tab.
    expect(isTitleTab(frame, { x: 300, y: -10 })).toBe(false);
    expect(objectAtPoint([frame], { x: 300, y: -10 })).toBeNull();
    // An unnamed frame shows "Frame", in a tab at least 60 px wide.
    expect(titleTabBox(frameFixture({ label: "" }))!.w).toBe(60);
  });

  it("follows a label past a narrow frame's edge, or down where it wraps", () => {
    // One word can't wrap: it runs on past the frame.
    const narrow = frameFixture({ id: "n", x: 0, y: 0, w: 60, h: 300, label: "Retrospective" });
    expect(isTitleTab(narrow, { x: 100, y: -10 })).toBe(true);
    expect(objectAtPoint([narrow], { x: 100, y: -10 })?.id).toBe("n");
    // Words wrap at the frame's edge, and the tab grows down over the body.
    const wraps = frameFixture({
      x: 0,
      y: 0,
      w: 120,
      h: 300,
      label: "Q3 Customer Journey Mapping",
    });
    const box = titleTabBox(wraps)!;
    expect(box.x + box.w).toBe(120);
    expect(box.y + box.h).toBeGreaterThan(0);
    expect(isTitleTab(wraps, { x: 150, y: -10 })).toBe(false);
  });

  it("treats a kanban like a frame", () => {
    const kanban = kanbanFixture({ id: "k", x: 0, y: 0, w: 300, h: 200 });
    expect(pansAsBoard(kanban, false, [])).toBe(true);
    expect(isTitleTab(kanban, { x: 30, y: -10 })).toBe(true);
    expect(pansAsBoard(kanban, true, [])).toBe(false);
    // Its tab, "▣ Sprint board" at 12 px, ends well short of 250.
    expect(isTitleTab(kanban, { x: 250, y: -10 })).toBe(false);
    expect(pansAsBoard(sticky, false, [])).toBe(false);
  });

  it("undoes a rotation about the centre", () => {
    const turned = shapeFixture("rect", { x: 0, y: 0, w: 200, h: 20, rotation: 90 });
    // Turned upright about (100, 10): it now spans y -90..110 at x 90..110.
    expect(hitsObject(turned, { x: 100, y: 100 })).toBe(true);
    expect(hitsObject(turned, { x: 180, y: 10 })).toBe(false);
    const local = toLocalPoint(turned, { x: 100, y: 10 });
    expect(local.x).toBeCloseTo(100);
    expect(local.y).toBeCloseTo(10);
  });

  it("leaves thin strokes out: a fingertip can't land on one reliably", () => {
    const line = lineFixture("line", { x: 0, y: 0, w: 100, h: 100 });
    expect(hitsObject(line, { x: 50, y: 50 })).toBe(false);
  });

  it("finds the table cell under a point, from rendered rows or equal ones", () => {
    const table = {
      w: 200,
      h: 160,
      rows: [
        ["A", "B"],
        ["1", "2"],
      ],
    };
    expect(tableCellAt(table, [0.5, 0.5], [], { x: 150, y: 120 })).toEqual({ row: 1, col: 1 });
    expect(tableCellAt(table, [0.25, 0.75], [], { x: 60, y: 10 })).toEqual({ row: 0, col: 1 });
    // A tall first row (its text wrapped) takes the point.
    expect(tableCellAt(table, [0.5, 0.5], [130, 30], { x: 10, y: 120 })).toEqual({
      row: 0,
      col: 0,
    });
    // Scrolled: the point is further down the table.
    expect(tableCellAt(table, [0.5, 0.5], [100, 100], { x: 10, y: 20 }, { x: 0, y: 90 })).toEqual({
      row: 1,
      col: 0,
    });
    expect(tableCellAt({ w: 10, h: 10, rows: [] }, [], [], { x: 0, y: 0 })).toBeNull();
  });
});
