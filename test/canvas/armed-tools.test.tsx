/**
 * Armed tools (mobile-first Canvas PR 8). On touch and pen the drawing
 * tools (Pen, Line, Arrow, Connector) stay armed after a stroke, so a few
 * strokes don't each need the Pen picked again, and what they draw isn't
 * selected: no handles or bars come up between strokes, and the next one
 * starts on bare board. "Keep tool selected" keeps any tool armed. A mouse
 * with the switch off goes back to Select, as it always did.
 *
 * The tool is persisted and synced, so a compact board opens on Select,
 * and a tool synced in from another device doesn't arm a phone's board.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { pointerAt, stubBoardLayout } from "./touch-harness";
import { stickyFixture } from "./object-fixtures";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { ThumbDock } from "@/app/(tools)/canvas/components/thumb-dock";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import { applyCanvasSnapshot, useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { resetToolAfterUse, toolStaysArmed } from "@/app/(tools)/canvas/lib/tool-catalog";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { FORCE_COMPACT_ATTR, FORCE_COMPACT_STORAGE_KEY } from "@/lib/layout/breakpoints";

const BOARD = "board-armed";
let restoreLayout: () => void;

beforeEach(() => {
  restoreLayout = stubBoardLayout();
  localStorage.clear();
  // A compact board (use-compact-board's development override).
  localStorage.setItem(FORCE_COMPACT_STORAGE_KEY, "1");
  useBoardChromeStore.setState({ selectMore: false, keepToolLocked: false, sheet: null });
  useWorkspaceStore.setState({ whiteboardObjects: [] });
  useCanvasStore.setState({
    activeBoardId: BOARD,
    selection: [],
    tool: "select",
    editingObjectId: null,
    camera: { x: 0, y: 0, zoom: 1 },
    snapToGrid: false,
    snapToObjects: false,
    drag: null,
    drawing: null,
    marquee: null,
    tagFilter: [],
    presentationFrameIndex: null,
  });
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  document.documentElement.removeAttribute(FORCE_COMPACT_ATTR);
  useBoardChromeStore.setState({ keepToolLocked: false, sheet: null });
  restoreLayout();
});

const board = () => screen.getByRole("application");
const dock = () => screen.getByRole("toolbar", { name: "Board tools" });
/** The selection's handles: its resize grips and its rotate slider. */
const handlesShown = () =>
  document.querySelector('[style*="cursor: ew-resize"]') !== null ||
  screen.queryByRole("slider", { name: "Rotate selection" }) !== null;
const strokes = () =>
  (useWorkspaceStore.getState().whiteboardObjects ?? []).filter(
    (o) => o.boardId === BOARD && o.type === "freehand"
  );

/**
 * A stroke with `pointerType` from (x, y), across bare board, or pressed
 * on `on` (an object's element) and drawn on from there.
 */
function stroke(pointerType: string, x: number, y: number, on: Element = board()) {
  fireEvent(on, pointerAt("pointerdown", pointerType, x, y));
  for (let i = 1; i <= 5; i++) {
    fireEvent(board(), pointerAt("pointermove", pointerType, x + i * 12, y + i * 6));
  }
  fireEvent(board(), pointerAt("pointerup", pointerType, x + 60, y + 30));
}

describe("an armed Pen on a compact board", () => {
  it("draws two strokes with a finger, selecting neither, and stays on", () => {
    render(
      <>
        <WhiteboardCanvas boardId={BOARD} />
        <ThumbDock />
      </>
    );
    fireEvent.click(within(dock()).getByRole("button", { name: "Pen" }));
    expect(useCanvasStore.getState().tool).toBe("freehand");
    stroke("touch", 100, 100);
    stroke("touch", 100, 300);
    expect(strokes()).toHaveLength(2);
    expect(useCanvasStore.getState().selection).toEqual([]);
    expect(useCanvasStore.getState().tool).toBe("freehand");
    // Still pressed (armed, it opens its colour and width: its name says so).
    expect(within(dock()).getByRole("button", { name: /^Pen/ })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    // No handles: they show only on Select.
    expect(handlesShown()).toBe(false);
  });

  it("puts away the handles of what was selected once the Pen is armed", () => {
    const note = stickyFixture({ id: "note", boardId: BOARD, x: 300, y: 300, w: 120, h: 120 });
    useWorkspaceStore.setState({ whiteboardObjects: [note] });
    useCanvasStore.setState({ selection: ["note"] });
    render(
      <>
        <WhiteboardCanvas boardId={BOARD} />
        <ThumbDock />
      </>
    );
    // On Select, the selection has its handles (the check can see them).
    expect(handlesShown()).toBe(true);
    fireEvent.click(within(dock()).getByRole("button", { name: "Pen" }));
    expect(handlesShown()).toBe(false);
    stroke("touch", 100, 100);
    expect(handlesShown()).toBe(false);
  });

  it("draws the next stroke over the first, from a press on it, selecting neither", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => useCanvasStore.getState().setTool("freehand"));
    stroke("touch", 100, 100);
    const [first] = strokes();
    const firstEl = document.querySelector(`[data-canvas-object-id="${first.id}"]`)!;
    expect(firstEl).not.toBeNull();
    // An eye inside a drawn circle: the press lands on the first stroke's box.
    stroke("touch", 120, 110, firstEl);
    expect(strokes()).toHaveLength(2);
    expect(useCanvasStore.getState().selection).toEqual([]);
    expect(useCanvasStore.getState().tool).toBe("freehand");
    // A stylus's stroke goes over it too.
    stroke("pen", 130, 115, firstEl);
    expect(strokes()).toHaveLength(3);
    expect(useCanvasStore.getState().selection).toEqual([]);
  });

  it("still selects what a mouse presses with a one-shot Pen, as before", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => useCanvasStore.getState().setTool("freehand"));
    stroke("touch", 100, 100);
    const [first] = strokes();
    const firstEl = document.querySelector(`[data-canvas-object-id="${first.id}"]`)!;
    fireEvent(firstEl, pointerAt("pointerdown", "mouse", 120, 110));
    fireEvent(board(), pointerAt("pointerup", "mouse", 120, 110));
    expect(strokes()).toHaveLength(1);
    expect(useCanvasStore.getState().selection).toEqual([first.id]);
  });

  it("draws in the Pen's own colour and width", () => {
    useCanvasStore.setState({ penColor: "#f87171", penWidth: 5 });
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => useCanvasStore.getState().setTool("freehand"));
    stroke("pen", 100, 100);
    expect(strokes()[0]).toMatchObject({ stroke: "#f87171", strokeWidth: 5 });
  });

  it("goes back to Select after a mouse stroke, which it selects, as before", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => useCanvasStore.getState().setTool("freehand"));
    stroke("mouse", 100, 100);
    expect(strokes()).toHaveLength(1);
    expect(useCanvasStore.getState().tool).toBe("select");
    expect(useCanvasStore.getState().selection).toEqual([strokes()[0].id]);
  });

  it("keeps any tool with Keep tool selected, leaving what it made unselected", () => {
    useBoardChromeStore.setState({ keepToolLocked: true });
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => useCanvasStore.getState().setTool("freehand"));
    stroke("mouse", 100, 100);
    expect(useCanvasStore.getState().tool).toBe("freehand");
    expect(useCanvasStore.getState().selection).toEqual([]);
  });
});

describe("the tool on a compact board's load", () => {
  it("opens on Select, whatever tool was left armed", () => {
    useCanvasStore.setState({ tool: "freehand" });
    render(<WhiteboardCanvas boardId={BOARD} />);
    expect(useCanvasStore.getState().tool).toBe("select");
  });

  it("keeps the tool where the board isn't compact", () => {
    localStorage.removeItem(FORCE_COMPACT_STORAGE_KEY);
    useCanvasStore.setState({ tool: "rect" });
    render(<WhiteboardCanvas boardId={BOARD} />);
    expect(useCanvasStore.getState().tool).toBe("rect");
  });

  it("isn't armed by another device's sync on a compact board", () => {
    document.documentElement.setAttribute(FORCE_COMPACT_ATTR, "");
    useCanvasStore.setState({ tool: "select", showGrid: true });
    applyCanvasSnapshot({ tool: "freehand", showGrid: false });
    // The rest of the prefs still come across.
    expect(useCanvasStore.getState()).toMatchObject({ tool: "select", showGrid: false });
    document.documentElement.removeAttribute(FORCE_COMPACT_ATTR);
    applyCanvasSnapshot({ tool: "freehand", showGrid: true });
    expect(useCanvasStore.getState()).toMatchObject({ tool: "freehand", showGrid: true });
  });
});

describe("toolStaysArmed", () => {
  it("keeps the drawing tools on touch and pen, and nothing for a mouse", () => {
    for (const tool of ["freehand", "line", "arrow", "connector"] as const) {
      expect(toolStaysArmed({ tool, pointerType: "touch" }, false)).toBe(true);
      expect(toolStaysArmed({ tool, pointerType: "pen" }, false)).toBe(true);
      expect(toolStaysArmed({ tool, pointerType: "mouse" }, false)).toBe(false);
      expect(toolStaysArmed({ tool }, false)).toBe(false);
    }
    for (const tool of ["sticky", "rect", "text", "comment"] as const) {
      expect(toolStaysArmed({ tool, pointerType: "touch" }, false)).toBe(false);
    }
  });

  it("keeps every tool with Keep tool selected, the switch read from the board's chrome", () => {
    expect(toolStaysArmed({ tool: "rect", pointerType: "mouse" }, true)).toBe(true);
    document.documentElement.setAttribute(FORCE_COMPACT_ATTR, "");
    useBoardChromeStore.setState({ keepToolLocked: true });
    const setTool = vi.fn();
    expect(resetToolAfterUse(setTool, { tool: "sticky", pointerType: "mouse" })).toBe(false);
    expect(setTool).not.toHaveBeenCalled();
    useBoardChromeStore.setState({ keepToolLocked: false });
    expect(resetToolAfterUse(setTool, { tool: "sticky", pointerType: "mouse" })).toBe(true);
    expect(setTool).toHaveBeenCalledWith("select");
  });

  it("counts the switch only on a compact board, where it can be seen", () => {
    // Turned on in a narrow window, which is then widened: the desktop
    // layout has no switch to show it or turn it off.
    useBoardChromeStore.setState({ keepToolLocked: true });
    const setTool = vi.fn();
    expect(resetToolAfterUse(setTool, { tool: "rect", pointerType: "mouse" })).toBe(true);
    expect(setTool).toHaveBeenCalledWith("select");
  });
});

describe("Keep tool selected off a compact board", () => {
  it("leaves a mouse's rectangle selected and the board back on Select", () => {
    localStorage.removeItem(FORCE_COMPACT_STORAGE_KEY);
    useBoardChromeStore.setState({ keepToolLocked: true });
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => useCanvasStore.getState().setTool("rect"));
    fireEvent(board(), pointerAt("pointerdown", "mouse", 100, 100));
    fireEvent(board(), pointerAt("pointermove", "mouse", 200, 180));
    fireEvent(board(), pointerAt("pointerup", "mouse", 200, 180));
    const rects = (useWorkspaceStore.getState().whiteboardObjects ?? []).filter(
      (o) => o.boardId === BOARD && o.type === "rect"
    );
    expect(rects).toHaveLength(1);
    expect(useCanvasStore.getState().tool).toBe("select");
    expect(useCanvasStore.getState().selection).toEqual([rects[0].id]);
  });
});
