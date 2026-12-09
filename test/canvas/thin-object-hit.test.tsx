/**
 * Thin strokes under a finger (mobile-first Canvas PR 12,
 * lib/thin-stroke-hit). A connector, line, arrow or Pen stroke is a pixel
 * or two wide. On a coarse pointer its hit stroke is at least 24 screen px
 * wide at any zoom (max(its own, 24/zoom) board px, in CSS), and a
 * finger's tap that lands on no object picks the nearest thin stroke
 * within 12 screen px. A fine pointer keeps what it had.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { freehandFixture, lineFixture, stickyFixture } from "./object-fixtures";
import { pointerAt, stubBoardLayout } from "./touch-harness";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import {
  BOARD_ZOOM_VAR,
  nearestThinStroke,
  pathPoints,
  THIN_BOX_CLASS,
  THIN_HIT_CLASS,
  THIN_HIT_PX,
  THIN_HIT_WIDTH_CLASS,
  THIN_HIT_WIDTH_VAR,
  THIN_PICK_PX,
  thinHitWidth,
} from "@/app/(tools)/canvas/lib/thin-stroke-hit";
import { newConnector } from "@/app/(tools)/canvas/lib/connector-pick";
import { notePenOnBoard } from "@/app/(tools)/canvas/lib/palm-rejection";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

const BOARD = "board-thin";
// A line from (100, 100) to (300, 100), 2 px wide.
const line = lineFixture("line", {
  id: "ln",
  boardId: BOARD,
  x: 100,
  y: 100,
  w: 200,
  h: 0,
  strokeWidth: 2,
  z: 1,
});
// A diagonal arrow from (100, 300) to (300, 500).
const arrow = lineFixture("arrow", {
  id: "ar",
  boardId: BOARD,
  x: 100,
  y: 300,
  w: 200,
  h: 200,
  strokeWidth: 2,
  z: 2,
});
const ink = freehandFixture({
  id: "ink",
  boardId: BOARD,
  x: 500,
  y: 300,
  w: 100,
  h: 0,
  points: [500, 300, 550, 300, 600, 300],
  strokeWidth: 4,
  z: 3,
});
// Two stickies side by side and the connector between them: its route
// runs from (200, 650) to (400, 650).
const a = stickyFixture({ id: "a", boardId: BOARD, x: 100, y: 600, w: 100, h: 100, z: 4 });
const b = stickyFixture({ id: "b", boardId: BOARD, x: 400, y: 600, w: 100, h: 100, z: 5 });
const wire = newConnector({ id: "wire", boardId: BOARD, fromId: "a", toId: "b", z: 6 });

describe("the hit stroke's width", () => {
  it("is 24 screen px at any zoom, or the stroke's own where that's wider", () => {
    expect(THIN_HIT_PX).toBe(24);
    expect(thinHitWidth(2, 1)).toBe(24);
    expect(thinHitWidth(2, 2)).toBe(12);
    expect(thinHitWidth(2, 0.5)).toBe(48);
    expect(thinHitWidth(30, 1)).toBe(30);
    expect(thinHitWidth(12, 4)).toBe(12);
  });

  it("is worked out in CSS, on coarse pointers only, from the board's zoom", () => {
    // The same rule: max(own width, 24px / zoom).
    expect(THIN_HIT_WIDTH_CLASS).toBe(
      `pointer-coarse:[stroke-width:max(var(${THIN_HIT_WIDTH_VAR}),calc(${THIN_HIT_PX}px/var(${BOARD_ZOOM_VAR},1)))]`
    );
    // Off for a fine pointer; on a coarse one it takes presses on its line.
    expect(THIN_HIT_CLASS.split(" ")).toEqual([
      "pointer-events-none",
      "pointer-coarse:[pointer-events:stroke]",
      THIN_HIT_WIDTH_CLASS,
    ]);
    expect(THIN_BOX_CLASS).toBe("pointer-coarse:pointer-events-none");
  });
});

describe("nearestThinStroke", () => {
  const objects = [line, arrow, ink, a, b, wire];

  it("picks a line within 12 screen px of its edge, and not past it", () => {
    expect(THIN_PICK_PX).toBe(12);
    // 10 px below the centre line: 9 from its 2 px edge.
    expect(nearestThinStroke(objects, { x: 200, y: 110 }, 1)?.id).toBe("ln");
    expect(nearestThinStroke(objects, { x: 200, y: 113 }, 1)?.id).toBe("ln");
    expect(nearestThinStroke(objects, { x: 200, y: 114 }, 1)).toBeNull();
    // Past its end, the distance is to the end.
    expect(nearestThinStroke(objects, { x: 308, y: 100 }, 1)?.id).toBe("ln");
  });

  it("measures in screen px: at zoom 2 that's 6 board px", () => {
    expect(nearestThinStroke(objects, { x: 200, y: 106 }, 2)?.id).toBe("ln");
    expect(nearestThinStroke(objects, { x: 200, y: 108 }, 2)).toBeNull();
    // Zoomed out to 0.5, 24 board px.
    expect(nearestThinStroke(objects, { x: 200, y: 124 }, 0.5)?.id).toBe("ln");
  });

  it("reads a diagonal arrow along its line, not its box", () => {
    // Inside the box, far from the line.
    expect(nearestThinStroke(objects, { x: 280, y: 320 }, 1)).toBeNull();
    // 7 px off the diagonal.
    expect(nearestThinStroke(objects, { x: 205, y: 395 }, 1)?.id).toBe("ar");
  });

  it("reads a Pen stroke along its points, and a connector along its route", () => {
    expect(nearestThinStroke(objects, { x: 560, y: 310 }, 1)?.id).toBe("ink");
    expect(nearestThinStroke(objects, { x: 300, y: 660 }, 1)?.id).toBe("wire");
    expect(nearestThinStroke(objects, { x: 300, y: 700 }, 1)).toBeNull();
  });

  it("takes the nearer of two", () => {
    const below = lineFixture("line", { ...line, id: "ln2", y: 120, z: 0 });
    expect(nearestThinStroke([line, below], { x: 200, y: 108 }, 1)?.id).toBe("ln");
    expect(nearestThinStroke([line, below], { x: 200, y: 113 }, 1)?.id).toBe("ln2");
  });

  it("flattens a curved route", () => {
    const pts = pathPoints("M 0 0 C 0 100, 100 100, 100 0", 4);
    expect(pts[0]).toEqual({ x: 0, y: 0 });
    expect(pts[pts.length - 1]).toEqual({ x: 100, y: 0 });
    expect(pts).toHaveLength(5);
    expect(pts[2]).toEqual({ x: 50, y: 75 });
  });
});

// ─── On the board ──────────────────────────────────────────────────────

let restoreLayout: () => void;

beforeEach(() => {
  restoreLayout = stubBoardLayout();
  useWorkspaceStore.setState({ whiteboardObjects: [line, arrow, ink, a, b, wire] });
  useCanvasStore.setState({
    activeBoardId: BOARD,
    selection: [],
    tool: "select",
    editingObjectId: null,
    camera: { x: 0, y: 0, zoom: 1 },
    drag: null,
    drawing: null,
    marquee: null,
    pendingConnectorFromId: null,
    reconnecting: null,
  });
});

afterEach(() => {
  cleanup();
  restoreLayout();
});

const board = () => screen.getByRole("application");
const objectBox = (id: string) =>
  document.querySelector(`[data-canvas-object-kind][data-canvas-object-id="${id}"]`) as HTMLElement;
const hitOf = (id: string) =>
  document.querySelector(
    `[data-canvas-object-id="${id}"] [data-thin-hit], [data-thin-hit][data-canvas-object-id="${id}"]`
  ) as SVGElement;
const state = () => useCanvasStore.getState();
function tap(type: string, x: number, y: number) {
  fireEvent(board(), pointerAt("pointerdown", type, x, y));
  fireEvent(board(), pointerAt("pointerup", type, x, y));
}

describe("the board's thin strokes", () => {
  it("give a line, an arrow and a Pen stroke a hit stroke, and their box none, on coarse pointers", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    for (const [id, own] of [
      ["ln", 2],
      ["ar", 2],
      ["ink", 4],
    ] as const) {
      expect(objectBox(id)).toHaveClass(THIN_BOX_CLASS);
      const hit = hitOf(id);
      expect(hit).not.toBeNull();
      expect(hit).toHaveClass(...THIN_HIT_CLASS.split(" "));
      expect(hit.style.getPropertyValue(THIN_HIT_WIDTH_VAR)).toBe(`${own}px`);
      expect(hit.getAttribute("stroke")).toBe("transparent");
    }
  });

  it("widen a connector's hit stroke on coarse pointers; a mouse keeps its 12 px", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    const hit = hitOf("wire");
    expect(hit).toHaveClass(THIN_HIT_WIDTH_CLASS);
    expect(hit.getAttribute("stroke-width")).toBe("12");
    expect(hit.style.getPropertyValue(THIN_HIT_WIDTH_VAR)).toBe("12px");
    expect(hit.style.pointerEvents).toBe("stroke");
  });

  it("set the board's zoom on its world layer, for the CSS", () => {
    useCanvasStore.setState({ camera: { x: 0, y: 0, zoom: 2 } });
    render(<WhiteboardCanvas boardId={BOARD} />);
    const layer = objectBox("ln").closest<HTMLElement>("[data-amr-pass]")!;
    expect(layer.style.getPropertyValue(BOARD_ZOOM_VAR)).toBe("2");
  });

  it("a finger's tap just beside a line selects it; further off it clears", () => {
    useCanvasStore.setState({ selection: ["a"] });
    render(<WhiteboardCanvas boardId={BOARD} />);
    tap("touch", 200, 110);
    expect(state().selection).toEqual(["ln"]);
    tap("touch", 200, 140);
    expect(state().selection).toEqual([]);
    tap("touch", 300, 660);
    expect(state().selection).toEqual(["wire"]);
  });

  it("once a pen has been seen on the board, a finger's near miss picks nothing", () => {
    useCanvasStore.setState({ selection: ["a"] });
    render(<WhiteboardCanvas boardId={BOARD} />);
    notePenOnBoard();
    tap("touch", 200, 110);
    expect(state().selection).toEqual([]);
  });

  it("a mouse's press beside it is bare board's, as before", () => {
    useCanvasStore.setState({ selection: ["a"] });
    render(<WhiteboardCanvas boardId={BOARD} />);
    tap("mouse", 200, 110);
    expect(state().selection).toEqual([]);
  });
});
