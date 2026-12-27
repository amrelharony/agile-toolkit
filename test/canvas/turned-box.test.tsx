/**
 * Where a turned object is, for what goes by its box. A long bar turned on
 * its side reaches far out of the box it's stored with: the board stopped
 * drawing it while a good part was still in view, a marquee over its end
 * missed it, and one over the bare board beside it took it.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { pointerAt, stubBoardLayout } from "./touch-harness";
import { freehandFixture, shapeFixture, stickyFixture } from "./object-fixtures";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { lassoTakes, marqueeTakes } from "@/app/(tools)/canvas/lib/locked-background";
import { stepZ } from "@/app/(tools)/canvas/lib/z-step";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";

const BOARD = "board-turned";
// 400 x 40, its middle at (600, 400): turned a quarter it is drawn from
// x 580 to 620 and y 200 to 600.
const bar = shapeFixture("rect", {
  id: "bar",
  boardId: BOARD,
  x: 400,
  y: 380,
  w: 400,
  h: 40,
  rotation: 90,
});
const overItsEnd = { x: 550, y: 500, w: 100, h: 140 };
const besideIt = { x: 700, y: 340, w: 80, h: 120 };
const lasso = ({ x, y, w, h }: typeof overItsEnd) => [x, y, x + w, y, x + w, y + h, x, y + h];

describe("a marquee and a lasso", () => {
  const byId = new Map<string, WhiteboardObject>([["bar", bar]]);

  it("take a turned object where it's drawn, not where it isn't", () => {
    expect(marqueeTakes(bar, overItsEnd, byId)).toBe(true);
    expect(marqueeTakes(bar, besideIt, byId)).toBe(false);
    expect(lassoTakes(bar, lasso(overItsEnd), byId)).toBe(true);
    expect(lassoTakes(bar, lasso(besideIt), byId)).toBe(false);
  });

  it("take a locked one only when they hold all of it as drawn", () => {
    const locked = { ...bar, locked: true };
    const all = { x: 570, y: 190, w: 60, h: 420 };
    expect(marqueeTakes(locked, all, byId)).toBe(true);
    expect(marqueeTakes(locked, { x: 390, y: 370, w: 420, h: 60 }, byId)).toBe(false);
    expect(lassoTakes(locked, lasso(all), byId)).toBe(true);
  });

  it("go by a pen drawing's own box, whatever angle was saved on it", () => {
    const ink = freehandFixture({ x: 400, y: 380, w: 400, h: 40, rotation: 90 });
    expect(marqueeTakes(ink, besideIt, byId)).toBe(true);
    expect(marqueeTakes(ink, overItsEnd, byId)).toBe(false);
  });
});

describe("Bring forward", () => {
  it("steps past what a turned object lies over as drawn", () => {
    const under = { ...bar, z: 1 };
    const atItsEnd = stickyFixture({ id: "end", x: 560, y: 560, w: 80, h: 80, z: 2 });
    const beside = stickyFixture({ id: "beside", x: 700, y: 360, w: 80, h: 80, z: 3 });
    // Over the note at its end, with the one beside it left alone.
    const moved = stepZ([under, atItsEnd, beside], new Set(["bar"]), 1);
    const z = (o: WhiteboardObject) => moved.get(o.id) ?? o.z;
    expect(z(under)).toBeGreaterThan(z(atItsEnd));
    expect(moved.has("beside")).toBe(false);
    expect(stepZ([under, beside], new Set(["bar"]), 1).size).toBe(0);
  });
});

describe("on the board", () => {
  let restoreLayout: () => void;
  beforeEach(() => {
    restoreLayout = stubBoardLayout();
    useWorkspaceStore.setState({ whiteboardObjects: [bar] });
    useCanvasStore.setState({
      activeBoardId: BOARD,
      selection: [],
      tool: "select",
      editingObjectId: null,
      camera: { x: 0, y: 0, zoom: 1 },
      drag: null,
      resize: null,
      marquee: null,
      drawing: null,
      presentationFrameIndex: null,
    });
    render(<WhiteboardCanvas boardId={BOARD} />);
  });
  afterEach(() => {
    cleanup();
    restoreLayout();
    useWorkspaceStore.setState({ whiteboardObjects: [] });
  });
  const drawn = () => document.querySelector('[data-canvas-object-id="bar"]') !== null;
  const lookAt = (x: number, y: number) =>
    act(() => useCanvasStore.setState({ camera: { x, y, zoom: 1 } }));

  it("keeps drawing a turned bar until its end is out of view", () => {
    // The view is 800 x 600, and what's within 15% round it stays too.
    lookAt(0, 580);
    expect(drawn()).toBe(true);
    // Its own box, 400 wide, would still reach in here: nothing of it does.
    lookAt(750, 300);
    expect(drawn()).toBe(false);
    lookAt(0, 700);
    expect(drawn()).toBe(false);
  });

  it("a marquee over its end selects it, one beside it doesn't", () => {
    const board = screen.getByRole("application");
    const sweep = (from: [number, number], to: [number, number]) => {
      fireEvent(board, pointerAt("pointerdown", "mouse", ...from));
      fireEvent(board, pointerAt("pointermove", "mouse", from[0] + 10, from[1] + 10));
      fireEvent(board, pointerAt("pointermove", "mouse", ...to));
      fireEvent(board, pointerAt("pointerup", "mouse", ...to));
      return useCanvasStore.getState().selection;
    };
    expect(sweep([700, 340], [780, 460])).toEqual([]);
    expect(sweep([550, 500], [650, 590])).toEqual(["bar"]);
  });
});
