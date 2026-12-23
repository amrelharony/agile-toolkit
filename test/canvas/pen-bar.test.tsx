/**
 * The Pen at a desk (Canvas UX audit, the Pen's row): its colours and
 * widths, or the Highlighter's, stay beside the rail while it's armed, so
 * they change between two strokes without selecting one. A line held still
 * at its end, or drawn with Shift, is pulled straight and follows the
 * pointer; a circle or a letter never is. The Eraser's pointer is a ring as
 * wide as its reach.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { pointerAt, stubBoardLayout } from "./touch-harness";
import { freehandFixture } from "./object-fixtures";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { PenBar } from "@/app/(tools)/canvas/components/pen-bar";
import { ERASER_CURSOR } from "@/app/(tools)/canvas/lib/eraser";
import {
  HOLD_MS,
  isNearlyStraight,
  straightStroke,
} from "@/app/(tools)/canvas/lib/straight-stroke";
import { DEFAULT_TOOL_STYLES } from "@/app/(tools)/canvas/lib/tool-styles";
import { selectToolStyles, useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardFreehand, WhiteboardObject } from "@/lib/stores/workspace-types";

const BOARD = "board-pen-bar";

const board = () => screen.getByRole("application");
const strokes = () =>
  (useWorkspaceStore.getState().whiteboardObjects ?? []).filter(
    (o): o is WhiteboardFreehand => o.boardId === BOARD && o.type === "freehand"
  );
const styles = () => selectToolStyles(useCanvasStore.getState());

let restoreLayout: () => void;
beforeEach(() => {
  restoreLayout = stubBoardLayout();
  localStorage.clear();
  useWorkspaceStore.setState({ whiteboardObjects: [] as WhiteboardObject[] });
  useCanvasStore.setState({
    activeBoardId: BOARD,
    selection: [],
    tool: "select",
    editingObjectId: null,
    camera: { x: 0, y: 0, zoom: 1 },
    drawing: null,
    toolStyles: DEFAULT_TOOL_STYLES,
    tagFilter: [],
    presentationFrameIndex: null,
  });
});
afterEach(() => {
  cleanup();
  restoreLayout();
  vi.useRealTimers();
  useCanvasStore.setState({ tool: "select", drawing: null });
});

describe("the bar beside the rail", () => {
  it("shows only for the Pen and the Highlighter, each with its own", () => {
    render(<PenBar />);
    expect(screen.queryByRole("toolbar")).toBeNull();
    act(() => useCanvasStore.setState({ tool: "eraser" }));
    expect(screen.queryByRole("toolbar")).toBeNull();
    act(() => useCanvasStore.setState({ tool: "freehand" }));
    expect(screen.getByRole("toolbar", { name: "Pen colour and width" })).toBeInTheDocument();
    act(() => useCanvasStore.setState({ tool: "highlighter" }));
    expect(
      screen.getByRole("toolbar", { name: "Highlighter colour and width" })
    ).toBeInTheDocument();
    expect(screen.queryByRole("toolbar", { name: "Pen colour and width" })).toBeNull();
  });

  it("sets what the next stroke is drawn in, the tool staying armed", () => {
    render(<PenBar />);
    act(() => useCanvasStore.setState({ tool: "freehand" }));
    const bar = within(screen.getByRole("toolbar"));
    fireEvent.click(bar.getByRole("button", { name: "Pen width 8 px" }));
    expect(bar.getByRole("button", { name: "Pen width 8 px" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    const other = bar
      .getAllByRole("button", { name: /^Pen colour/ })
      .find((b) => b.getAttribute("aria-pressed") === "false")!;
    const before = styles().pen.color;
    fireEvent.click(other);
    expect(other).toHaveAttribute("aria-pressed", "true");
    expect(styles().pen.width).toBe(8);
    expect(styles().pen.color).not.toBe(before);
    expect(useCanvasStore.getState().tool).toBe("freehand");

    act(() => useCanvasStore.setState({ tool: "highlighter" }));
    fireEvent.click(screen.getByRole("button", { name: "Highlighter width 32 px" }));
    expect(styles().highlighter?.width).toBe(32);
    // The Pen's is still its own.
    expect(styles().pen.width).toBe(8);
  });
});

describe("a line pulled straight", () => {
  it("is one nearly straight already, long enough to mean it", () => {
    expect(isNearlyStraight([0, 0, 50, 4, 100, 0], 1)).toBe(true);
    // Zoomed out, the same line is a dot on screen.
    expect(isNearlyStraight([0, 0, 50, 4, 100, 0], 0.2)).toBe(false);
    // A round trip, and a V.
    expect(isNearlyStraight([0, 0, 100, 0, 100, 100, 0, 100, 0, 10], 1)).toBe(false);
    expect(isNearlyStraight([0, 0, 50, 80, 100, 0], 1)).toBe(false);
    expect(isNearlyStraight([0, 0], 1)).toBe(false);
  });

  it("snaps to level when nearly so, keeps its slope otherwise, and drops pressures", () => {
    const stroke = freehandFixture({
      id: "s",
      boardId: BOARD,
      points: [0, 0, 60, 6, 100, 3],
      pressures: [0.2, 0.9, 0.4],
    });
    const level = straightStroke(stroke, { x: 100, y: 3 });
    expect(level.points[1]).toBe(0);
    expect(level.points[level.points.length - 1]).toBeCloseTo(0);
    expect(level).not.toHaveProperty("pressures");
    const slope = straightStroke(stroke, { x: 100, y: 40 });
    expect(slope.points.slice(-2)).toEqual([100, 40]);
    expect(slope).toMatchObject({ x: 0, y: 0, w: 100, h: 40 });
  });

  /** A wavering line across the board, its button still down. */
  const drawAcross = (init: PointerEventInit = {}) => {
    fireEvent(board(), pointerAt("pointerdown", "mouse", 100, 100, init));
    for (let i = 1; i <= 6; i++) {
      fireEvent(
        board(),
        pointerAt("pointermove", "mouse", 100 + i * 30, 100 + i * 15 + (i % 2) * 4, init)
      );
    }
  };

  it("comes of holding still, then its end follows the pointer", () => {
    vi.useFakeTimers();
    useCanvasStore.setState({ tool: "freehand" });
    render(<WhiteboardCanvas boardId={BOARD} />);
    drawAcross();
    const drawn = useCanvasStore.getState().drawing as WhiteboardFreehand;
    expect(drawn.points.length).toBeGreaterThan(6);
    act(() => void vi.advanceTimersByTime(HOLD_MS - 50));
    expect((useCanvasStore.getState().drawing as WhiteboardFreehand).points).toEqual(drawn.points);
    act(() => void vi.advanceTimersByTime(100));
    expect((useCanvasStore.getState().drawing as WhiteboardFreehand).points).toHaveLength(6);
    fireEvent(board(), pointerAt("pointermove", "mouse", 300, 160));
    fireEvent(board(), pointerAt("pointerup", "mouse", 300, 160));
    expect(strokes()).toHaveLength(1);
    const { points } = strokes()[0];
    expect(points).toHaveLength(6);
    expect(points[4] - points[0]).toBeCloseTo(200);
    expect(points[5] - points[1]).toBeCloseTo(60);
  });

  it("comes at once with Shift, and never without a rest or Shift", () => {
    vi.useFakeTimers();
    useCanvasStore.setState({ tool: "highlighter" });
    render(<WhiteboardCanvas boardId={BOARD} />);
    drawAcross({ shiftKey: true });
    fireEvent(board(), pointerAt("pointerup", "mouse", 280, 190, { shiftKey: true }));
    expect(strokes()).toHaveLength(1);
    expect(strokes()[0].points).toHaveLength(6);
    expect(strokes()[0]).toMatchObject({ opacity: 0.35 });
    drawAcross();
    fireEvent(board(), pointerAt("pointerup", "mouse", 280, 190));
    // The rest after the lift changes nothing.
    act(() => void vi.advanceTimersByTime(HOLD_MS * 2));
    expect(strokes()).toHaveLength(2);
    expect(strokes()[1].points.length).toBeGreaterThan(6);
  });
});

describe("the Eraser's pointer", () => {
  it("is its ring on the board, only while it's armed", () => {
    expect(ERASER_CURSOR).toMatch(/^url\("data:image\/svg\+xml,[^"]+"\) 13 13, crosshair$/);
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => useCanvasStore.setState({ tool: "eraser" }));
    expect(board().style.cursor).toContain("data:image/svg+xml");
    act(() => useCanvasStore.setState({ tool: "freehand" }));
    expect(board().style.cursor).toBe("crosshair");
  });
});
