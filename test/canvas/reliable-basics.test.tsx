/**
 * The basics that went wrong with a mouse or a trackpad: a fit or a
 * selection box that counted a connector's empty box at the board's
 * origin, a right-click on an object that opened the board's menu, a line
 * with a box's handles and none on its ends, and a trackpad whose scroll
 * could only zoom.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { pointerAt, stubBoardLayout, stubFrames } from "./touch-harness";
import { lineFixture, shapeFixture, stickyFixture } from "./object-fixtures";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import { makeConnector } from "@/app/(tools)/canvas/lib/create-object";
import { straightened, withLineEnd } from "@/app/(tools)/canvas/lib/line-ends";
import { contentRects, selectionFrame } from "@/app/(tools)/canvas/lib/selection-box";
import { createWheelReader, useWheelMode, wheelDevice } from "@/app/(tools)/canvas/lib/wheel-input";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useUndoAvailability } from "@/app/(tools)/canvas/use-undo-stack";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";

const BOARD = "board-basics";
const a = stickyFixture({ id: "a", boardId: BOARD, x: 500, y: 400, w: 100, h: 100, z: 1 });
const b = shapeFixture("rect", { id: "b", boardId: BOARD, x: 700, y: 400, w: 100, h: 100, z: 2 });
const wire = { ...makeConnector({ boardId: BOARD, z: 3 }, { fromId: "a", toId: "b" }), id: "wire" };
const line = lineFixture("line", {
  id: "line",
  boardId: BOARD,
  x: 300,
  y: 300,
  w: 200,
  h: 0,
  z: 4,
});

let restoreLayout: () => void;
let frames: ReturnType<typeof stubFrames>;

function renderBoard(objects: WhiteboardObject[], selection: string[] = []) {
  useWorkspaceStore.setState({ whiteboardObjects: objects });
  useCanvasStore.setState({
    activeBoardId: BOARD,
    selection,
    tool: "select",
    editingObjectId: null,
    camera: { x: 0, y: 0, zoom: 1 },
    snapToGrid: false,
    snapToObjects: false,
    drag: null,
    resize: null,
    rotation: null,
    marquee: null,
    drawing: null,
    presentationFrameIndex: null,
  });
  render(<WhiteboardCanvas boardId={BOARD} />);
}

beforeEach(() => {
  restoreLayout = stubBoardLayout();
  frames = stubFrames();
  localStorage.clear();
  useWheelMode.setState({ mode: "auto" });
  useBoardChromeStore.setState({ keepToolLocked: false, selectMore: false, sheet: null });
});
afterEach(() => {
  cleanup();
  frames.restore();
  restoreLayout();
});

const board = () => screen.getByRole("application");
const state = () => useCanvasStore.getState();
const find = (id: string) =>
  (useWorkspaceStore.getState().whiteboardObjects ?? []).find((o) => o.id === id);
const el = (id: string) => document.querySelector(`[data-canvas-object-id="${id}"]`)!;

describe("a connector's box", () => {
  it("counts in no fit and no selection box but its own bar's", () => {
    const byId = new Map<string, WhiteboardObject>([a, b, wire].map((o) => [o.id, o]));
    expect(contentRects([a, b, wire])).toHaveLength(2);
    expect(selectionFrame([a, wire], byId)).toEqual({ x: 500, y: 400, w: 100, h: 100 });
    // By itself, what it joins.
    expect(selectionFrame([wire], byId)).toEqual({ x: 500, y: 400, w: 300, h: 100 });
    // A line drawn up and to the left has a box like any other.
    expect(contentRects([{ ...line, w: -200, h: -50 }])).toEqual([
      { x: 100, y: 250, w: 200, h: 50 },
    ]);
  });

  it("leaves Fit where it is without the connector", () => {
    const fit = () => {
      act(() => board().focus());
      fireEvent.keyDown(board(), { key: "1", ctrlKey: true });
      return state().camera;
    };
    renderBoard([a, b]);
    const without = fit();
    cleanup();
    renderBoard([a, b, wire]);
    expect(fit()).toEqual(without);
  });

  it("has no handles of its own", () => {
    renderBoard([a, b, wire], ["wire"]);
    expect(document.querySelector("[data-resize-handle]")).toBeNull();
    expect(screen.queryByRole("slider", { name: "Rotate selection" })).toBeNull();
  });
});

describe("the mouse's other buttons on an object", () => {
  it("the right one selects it and holds nothing, so its menu is the object's", () => {
    renderBoard([a, b]);
    const capture = vi.spyOn(board(), "setPointerCapture");
    fireEvent(el("a"), pointerAt("pointerdown", "mouse", 550, 450, { button: 2 }));
    expect(state()).toMatchObject({ selection: ["a"], drag: null });
    expect(capture).not.toHaveBeenCalled();
  });

  it("the middle one pans, and leaves the object where it is", () => {
    renderBoard([a, b]);
    fireEvent(el("a"), pointerAt("pointerdown", "mouse", 550, 450, { button: 1 }));
    fireEvent(board(), pointerAt("pointermove", "mouse", 530, 440));
    act(() => frames.run());
    fireEvent(board(), pointerAt("pointerup", "mouse", 530, 440));
    expect(state().camera).toEqual({ x: 20, y: 10, zoom: 1 });
    expect(find("a")).toMatchObject({ x: 500, y: 400 });
  });

  it("the right one draws nothing with a tool on", () => {
    renderBoard([a]);
    act(() => state().setTool("rect"));
    fireEvent(board(), pointerAt("pointerdown", "mouse", 200, 200, { button: 2 }));
    fireEvent(board(), pointerAt("pointerup", "mouse", 200, 200, { button: 2 }));
    expect(useWorkspaceStore.getState().whiteboardObjects).toHaveLength(1);
    expect(state().tool).toBe("rect");
  });
});

describe("Esc while something is being moved", () => {
  const canUndo = () => renderHook(() => useUndoAvailability(BOARD)).result.current.canUndo;

  it("puts a dragged object back, with nothing to undo", () => {
    renderBoard([a, b]);
    fireEvent(el("a"), pointerAt("pointerdown", "mouse", 550, 450));
    fireEvent(board(), pointerAt("pointermove", "mouse", 600, 500));
    fireEvent(board(), pointerAt("pointermove", "mouse", 650, 520));
    expect(find("a")).not.toMatchObject({ x: 500, y: 400 });
    fireEvent.keyDown(board(), { key: "Escape" });
    fireEvent(board(), pointerAt("pointermove", "mouse", 700, 560));
    fireEvent(board(), pointerAt("pointerup", "mouse", 700, 560));
    expect(find("a")).toMatchObject({ x: 500, y: 400 });
    expect(state().selection).toEqual(["a"]);
    expect(canUndo()).toBe(false);
  });

  it("takes an Alt-drag's copy away", () => {
    renderBoard([a, b]);
    fireEvent(el("a"), pointerAt("pointerdown", "mouse", 550, 450, { altKey: true }));
    fireEvent(board(), pointerAt("pointermove", "mouse", 600, 500, { altKey: true }));
    fireEvent(board(), pointerAt("pointermove", "mouse", 650, 520, { altKey: true }));
    expect(useWorkspaceStore.getState().whiteboardObjects).toHaveLength(3);
    fireEvent.keyDown(board(), { key: "Escape" });
    fireEvent(board(), pointerAt("pointerup", "mouse", 650, 520));
    expect(useWorkspaceStore.getState().whiteboardObjects).toHaveLength(2);
    expect(find("a")).toMatchObject({ x: 500, y: 400 });
  });

  it("puts a line's end back", () => {
    renderBoard([line], ["line"]);
    const end = screen.getByRole("button", { name: "End of the line" });
    fireEvent(end, pointerAt("pointerdown", "mouse", 500, 300));
    fireEvent(board(), pointerAt("pointermove", "mouse", 540, 360));
    expect(find("line")).not.toMatchObject({ w: 200, h: 0 });
    fireEvent.keyDown(board(), { key: "Escape" });
    expect(find("line")).toMatchObject({ x: 300, y: 300, w: 200, h: 0 });
  });
});

describe("a line's ends", () => {
  const end = (name: string) => screen.getByRole("button", { name: `${name} of the line` });

  it("has a handle at each end, in place of a box's", () => {
    renderBoard([line], ["line"]);
    expect(end("Start")).toBeInTheDocument();
    expect(end("End")).toBeInTheDocument();
    expect(document.querySelector("[data-resize-handle]")).toBeNull();
    act(() => state().setSelection([]));
    expect(document.querySelector("[data-line-end]")).toBeNull();
  });

  it("pulls one end and leaves the other, in one step", () => {
    renderBoard([line], ["line"]);
    fireEvent(end("Start"), pointerAt("pointerdown", "mouse", 300, 300));
    fireEvent(board(), pointerAt("pointermove", "mouse", 320, 340));
    fireEvent(board(), pointerAt("pointermove", "mouse", 340, 380));
    fireEvent(board(), pointerAt("pointerup", "mouse", 340, 380));
    expect(find("line")).toMatchObject({ x: 340, y: 380, w: 160, h: -80 });
    act(() => board().focus());
    fireEvent.keyDown(board(), { key: "z", ctrlKey: true });
    expect(find("line")).toMatchObject({ x: 300, y: 300, w: 200, h: 0 });
  });

  it("moves with the arrow keys", () => {
    renderBoard([line], ["line"]);
    fireEvent.keyDown(end("End"), { key: "ArrowDown", shiftKey: true });
    expect(find("line")).toMatchObject({ x: 300, y: 300, w: 200, h: 10 });
  });

  it("has none on a locked line", () => {
    renderBoard([{ ...line, locked: true }], ["line"]);
    expect(document.querySelector("[data-line-end]")).toBeNull();
  });

  it("straightens with Shift, and never shrinks to nothing", () => {
    expect(straightened(100, 10)).toEqual({ x: 100, y: 0 });
    expect(straightened(-10, 100)).toEqual({ x: 0, y: 100 });
    expect(straightened(80, -100)).toEqual({ x: 100, y: -100 });
    expect(withLineEnd(line, "end", { x: 480, y: 310 }, true)).toEqual({
      x: 300,
      y: 300,
      w: 180,
      h: 0,
    });
    expect(withLineEnd(line, "end", { x: 301, y: 300 })).toBeNull();
  });
});

describe("the wheel", () => {
  const scroll = (init: WheelEventInit) => {
    fireEvent(
      board(),
      new WheelEvent("wheel", {
        bubbles: true,
        cancelable: true,
        clientX: 400,
        clientY: 300,
        ...init,
      })
    );
    act(() => frames.run());
    return state().camera;
  };

  it("is a mouse's or a trackpad's by its first event", () => {
    const e = { deltaMode: 0, deltaX: 0, deltaY: 0, shiftKey: false };
    expect(wheelDevice({ ...e, deltaY: 100, wheelDeltaY: -120 })).toBe("mouse");
    expect(wheelDevice({ ...e, deltaMode: 1, deltaY: 3 })).toBe("mouse");
    // A Mac's mouse, turned slowly.
    expect(wheelDevice({ ...e, deltaY: 4.000244140625, wheelDeltaY: -12 })).toBe("mouse");
    expect(wheelDevice({ ...e, deltaY: 4, wheelDeltaY: -12 })).toBe("trackpad");
    expect(wheelDevice({ ...e, deltaY: 40, wheelDeltaY: -120 })).toBe("trackpad");
    expect(wheelDevice({ ...e, deltaX: 60, deltaY: 60 })).toBe("trackpad");
    // A fast flick is still the trackpad that began it.
    const read = createWheelReader();
    expect(read({ ...e, deltaY: 3 }, 1000)).toBe("trackpad");
    expect(read({ ...e, deltaY: 240 }, 1016)).toBe("trackpad");
    expect(read({ ...e, deltaY: 100 }, 5000)).toBe("mouse");
  });

  it("moves the board under a trackpad's fingers, any way", () => {
    renderBoard([a]);
    expect(scroll({ deltaX: 12, deltaY: 30 })).toEqual({ x: 12, y: 30, zoom: 1 });
  });

  it("adds up the events of one frame", () => {
    renderBoard([a]);
    for (const deltaY of [4, 6]) {
      fireEvent(board(), new WheelEvent("wheel", { deltaY, bubbles: true, cancelable: true }));
    }
    act(() => frames.run());
    expect(state().camera).toEqual({ x: 0, y: 10, zoom: 1 });
  });

  it("zooms for a mouse, a pinch, and Ctrl or Cmd with either", () => {
    renderBoard([a]);
    expect(scroll({ deltaY: -100 }).zoom).toBeGreaterThan(1.1);
    act(() => state().setCamera({ x: 0, y: 0, zoom: 1 }));
    const pinched = scroll({ deltaY: -5, ctrlKey: true }).zoom;
    expect(pinched).toBeGreaterThan(1.04);
    expect(pinched).toBeLessThan(1.06);
  });

  it("goes sideways with Shift", () => {
    renderBoard([a]);
    expect(scroll({ deltaY: 100, shiftKey: true })).toEqual({ x: 100, y: 0, zoom: 1 });
  });

  it("does as the Board menu's Scrolling says, whatever it looks like", () => {
    renderBoard([a]);
    act(() => useWheelMode.getState().setMode("trackpad"));
    expect(scroll({ deltaY: 100 })).toEqual({ x: 0, y: 100, zoom: 1 });
    act(() => useWheelMode.getState().setMode("mouse"));
    expect(scroll({ deltaY: -4 }).zoom).toBeGreaterThan(1);
  });
});
