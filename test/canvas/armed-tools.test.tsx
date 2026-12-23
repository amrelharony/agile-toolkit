/**
 * Armed tools (mobile-first Canvas PR 8). On touch and pen the drawing
 * tools (Pen, Line, Arrow, Connector) stay armed after a stroke, so a few
 * strokes don't each need the Pen picked again, and what they draw isn't
 * selected: no handles or bars come up between strokes, and the next one
 * starts on bare board. "Keep tool selected" keeps any tool armed. A mouse
 * with the switch off keeps the Pen and the Highlighter, and goes back to
 * Select after anything else.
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
import {
  applyCanvasSnapshot,
  canvasPrefsChanged,
  canvasSnapshot,
  useCanvasStore,
} from "@/app/(tools)/canvas/use-canvas-store";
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
/** What the board's live region says now (spaces as a screen reader hears them). */
const said = () =>
  (board().querySelector('[role="status"][aria-live="polite"]')?.textContent ?? "")
    .replace(/\s+/g, " ")
    .trim();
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

  it("draws a mouse's next stroke over the first too, from a press on it", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => useCanvasStore.getState().setTool("freehand"));
    stroke("mouse", 100, 100);
    const [first] = strokes();
    const firstEl = document.querySelector(`[data-canvas-object-id="${first.id}"]`)!;
    stroke("mouse", 120, 110, firstEl);
    expect(strokes()).toHaveLength(2);
    expect(useCanvasStore.getState().selection).toEqual([]);
  });

  it("draws in the Pen's own colour and width", () => {
    useCanvasStore.setState({ penColor: "#f87171", penWidth: 5 });
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => useCanvasStore.getState().setTool("freehand"));
    stroke("pen", 100, 100);
    expect(strokes()[0]).toMatchObject({ stroke: "#f87171", strokeWidth: 5 });
  });

  it("stays on for a mouse, its strokes unselected, until Esc or V", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    for (const key of ["Escape", "v"]) {
      useWorkspaceStore.setState({ whiteboardObjects: [] });
      act(() => useCanvasStore.getState().setTool("freehand"));
      stroke("mouse", 100, 100);
      stroke("mouse", 100, 300);
      expect(strokes()).toHaveLength(2);
      expect(useCanvasStore.getState()).toMatchObject({ tool: "freehand", selection: [] });
      act(() => board().focus());
      fireEvent.keyDown(board(), { key });
      expect(useCanvasStore.getState().tool).toBe("select");
    }
  });

  it("goes back to Select after a mouse's line, which it selects, as before", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => useCanvasStore.getState().setTool("line"));
    stroke("mouse", 100, 100);
    const [line] = useWorkspaceStore.getState().whiteboardObjects ?? [];
    expect(useCanvasStore.getState()).toMatchObject({ tool: "select", selection: [line.id] });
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

describe("the Eraser and the Laser, saved and synced", () => {
  // The desktop layout, where a saved or synced tool is taken.
  beforeEach(() => localStorage.removeItem(FORCE_COMPACT_STORAGE_KEY));
  const saved = () => JSON.parse(localStorage.getItem("agile-toolkit:canvas")!).state.tool;

  it("are saved as Select and never sent: a reload never wakes up erasing, another device keeps its tool", () => {
    act(() => useCanvasStore.setState({ tool: "select" }));
    for (const tool of ["eraser", "laser"] as const) {
      act(() => useCanvasStore.setState({ tool }));
      expect(useCanvasStore.getState().tool).toBe(tool);
      expect(canvasSnapshot().tool).toBe("select");
      expect(saved()).toBe("select");
    }
    // Every other tool goes across as it always did.
    act(() => useCanvasStore.setState({ tool: "freehand" }));
    expect(canvasSnapshot().tool).toBe("freehand");
    expect(saved()).toBe("freehand");
  });

  it("picked after the Pen, send the Pen still: the owner's other desktops never drop to Select (PR 17)", () => {
    act(() => useCanvasStore.setState({ tool: "freehand" }));
    for (const tool of ["eraser", "laser"] as const) {
      const prev = useCanvasStore.getState();
      act(() => useCanvasStore.setState({ tool }));
      // Nothing for another device in the switch itself.
      expect(canvasPrefsChanged(useCanvasStore.getState(), prev)).toBe(false);
      // And a sync that goes for another reason (a pan) carries the Pen.
      act(() => useCanvasStore.setState({ camera: { x: 40, y: 0, zoom: 1 } }));
      expect(canvasSnapshot().tool).toBe("freehand");
      // A reload here still opens on Select.
      expect(saved()).toBe("select");
    }
    // Back on a maker tool: that one goes across.
    const prev = useCanvasStore.getState();
    act(() => useCanvasStore.setState({ tool: "rect" }));
    expect(canvasPrefsChanged(useCanvasStore.getState(), prev)).toBe(true);
    expect(canvasSnapshot().tool).toBe("rect");
  });

  it("aren't taken from another device's sync, the rest of its prefs are", () => {
    useCanvasStore.setState({ tool: "rect", showGrid: true });
    applyCanvasSnapshot({ tool: "eraser", showGrid: false });
    expect(useCanvasStore.getState()).toMatchObject({ tool: "rect", showGrid: false });
    applyCanvasSnapshot({ tool: "laser", showGrid: true });
    expect(useCanvasStore.getState()).toMatchObject({ tool: "rect", showGrid: true });
    applyCanvasSnapshot({ tool: "freehand" });
    expect(useCanvasStore.getState().tool).toBe("freehand");
  });

  it("open on Select from a copy saved with one on", async () => {
    localStorage.setItem(
      "agile-toolkit:canvas",
      JSON.stringify({ state: { tool: "eraser" }, version: 0 })
    );
    await useCanvasStore.persist.rehydrate();
    expect(useCanvasStore.getState().tool).toBe("select");
  });
});

describe("toolStaysArmed", () => {
  it("keeps the drawing tools on touch and pen, and a mouse's Pen and Highlighter", () => {
    for (const tool of ["freehand", "line", "arrow", "connector"] as const) {
      expect(toolStaysArmed({ tool, pointerType: "touch" }, false)).toBe(true);
      expect(toolStaysArmed({ tool, pointerType: "pen" }, false)).toBe(true);
      expect(toolStaysArmed({ tool, pointerType: "mouse" }, false)).toBe(tool === "freehand");
      expect(toolStaysArmed({ tool }, false)).toBe(tool === "freehand");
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

  it("counts the switch on every layout, where a lock on the tool shows it", () => {
    // Turned on in a narrow window, which is then widened: the rail's
    // armed tool shows the lock, and Esc, V or Select lets go of it.
    useBoardChromeStore.setState({ keepToolLocked: true });
    const setTool = vi.fn();
    expect(resetToolAfterUse(setTool, { tool: "rect", pointerType: "mouse" })).toBe(false);
    expect(setTool).not.toHaveBeenCalled();
  });
});

describe("a kept tool on the desktop layout", () => {
  beforeEach(() => localStorage.removeItem(FORCE_COMPACT_STORAGE_KEY));

  const drawRect = (x: number) => {
    fireEvent(board(), pointerAt("pointerdown", "mouse", x, 100));
    fireEvent(board(), pointerAt("pointermove", "mouse", x + 100, 180));
    fireEvent(board(), pointerAt("pointerup", "mouse", x + 100, 180));
  };
  const rects = () =>
    (useWorkspaceStore.getState().whiteboardObjects ?? []).filter(
      (o) => o.boardId === BOARD && o.type === "rect"
    );

  it("draws one rectangle after another with a mouse, selecting none", () => {
    useBoardChromeStore.setState({ keepToolLocked: true });
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => useCanvasStore.getState().setTool("rect"));
    drawRect(100);
    drawRect(300);
    expect(rects()).toHaveLength(2);
    expect(useCanvasStore.getState().tool).toBe("rect");
    expect(useCanvasStore.getState().selection).toEqual([]);
  });

  it("is kept with Q, and let go of with Esc, back on Select", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => useCanvasStore.getState().setTool("rect"));
    fireEvent.keyDown(board(), { key: "q" });
    expect(useBoardChromeStore.getState().keepToolLocked).toBe(true);
    // Focus stays on the board, so the board's live region says so.
    expect(said()).toBe("Rectangle kept selected");
    drawRect(100);
    expect(useCanvasStore.getState().tool).toBe("rect");
    fireEvent.keyDown(board(), { key: "Escape" });
    expect(useBoardChromeStore.getState().keepToolLocked).toBe(false);
    expect(useCanvasStore.getState().tool).toBe("select");
    expect(said()).toBe("Rectangle no longer kept");
  });

  it("is let go of with V, or a second Q", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => useCanvasStore.getState().setTool("sticky"));
    fireEvent.keyDown(board(), { key: "q" });
    fireEvent.keyDown(board(), { key: "q" });
    expect(useBoardChromeStore.getState().keepToolLocked).toBe(false);
    expect(said()).toBe("Sticky no longer kept");
    fireEvent.keyDown(board(), { key: "q" });
    fireEvent.keyDown(board(), { key: "v" });
    expect(useBoardChromeStore.getState().keepToolLocked).toBe(false);
    expect(useCanvasStore.getState().tool).toBe("select");
  });

  it("isn't Select or Pan: Q there keeps nothing", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    fireEvent.keyDown(board(), { key: "q" });
    expect(useBoardChromeStore.getState().keepToolLocked).toBe(false);
  });
});

describe("Keep tool selected on a compact board", () => {
  it("stays on through Esc and Select, until it's turned off in Tools", () => {
    useBoardChromeStore.setState({ keepToolLocked: true });
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => useCanvasStore.getState().setTool("rect"));
    fireEvent.keyDown(board(), { key: "Escape" });
    fireEvent.keyDown(board(), { key: "v" });
    expect(useBoardChromeStore.getState().keepToolLocked).toBe(true);
    expect(useCanvasStore.getState().tool).toBe("select");
  });
});
