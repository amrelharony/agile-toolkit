/**
 * A mouse's double-click on an object opens it to edit (Canvas round 2,
 * PR 9). A press on an object captures the pointer to the board, so a
 * drag carries on past the board's edge, and the browser then sends that
 * press's click and double-click to the board, not to the object: the
 * object's own onDoubleClick never ran, and a sticky, a frame's name or a
 * shape's label didn't open with a mouse (Enter or typing did). The board
 * now keeps the object each press landed on and edits it when the
 * double-click comes to the board there, as a finger's double-tap does.
 *
 * jsdom doesn't retarget a captured pointer's clicks, so these send the
 * double-click to the board as the browser does.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { frameFixture, stickyFixture } from "./object-fixtures";
import { pointerAt, stubBoardLayout } from "./touch-harness";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

const BOARD = "board-1";

let restoreLayout: () => void;

beforeEach(() => {
  restoreLayout = stubBoardLayout();
  useWorkspaceStore.setState({
    whiteboardObjects: [
      frameFixture({
        id: "f1",
        boardId: BOARD,
        label: "Glad",
        x: 400,
        y: 40,
        w: 300,
        h: 300,
        z: 1,
      }),
      stickyFixture({ id: "s1", boardId: BOARD, x: 100, y: 100, w: 200, h: 160, z: 2 }),
    ],
    whiteboardActivityLog: [],
  });
  useCanvasStore.setState({
    selection: [],
    tool: "select",
    editingObjectId: null,
    camera: { x: 0, y: 0, zoom: 1 },
    drag: null,
    marquee: null,
  });
  useBoardChromeStore.setState({ selectMore: false, keepToolLocked: false });
});

afterEach(() => {
  cleanup();
  restoreLayout();
  vi.restoreAllMocks();
  useBoardChromeStore.setState({ selectMore: false, keepToolLocked: false });
});

const board = () => screen.getByRole("application");
const objectEl = (id: string) =>
  document.querySelector<HTMLElement>(`[data-canvas-object-kind][data-canvas-object-id="${id}"]`)!;
const editing = () => useCanvasStore.getState().editingObjectId;

/**
 * Two clicks of `pointerType` pressed on `on` at (x, y), the double-click
 * coming to the board at `at` (where it was pressed, unless given).
 * `keys`: modifiers held throughout.
 */
function doubleClick(
  on: HTMLElement,
  x: number,
  y: number,
  pointerType = "mouse",
  at = { x, y },
  keys: { shiftKey?: boolean; metaKey?: boolean; ctrlKey?: boolean } = {}
) {
  for (let i = 0; i < 2; i++) {
    fireEvent(on, pointerAt("pointerdown", pointerType, x, y, { button: 0, buttons: 1, ...keys }));
    fireEvent(board(), pointerAt("pointerup", pointerType, at.x, at.y, { button: 0, ...keys }));
  }
  fireEvent.doubleClick(board(), { clientX: at.x, clientY: at.y, detail: 2, ...keys });
}

describe("a mouse's double-click", () => {
  it("opens the sticky it was pressed on, though the board took the click", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    doubleClick(objectEl("s1"), 200, 180);
    expect(editing()).toBe("s1");
  });

  it("opens a frame's name, and a pen's does as a mouse's", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => useCanvasStore.getState().setSelection(["f1"]));
    doubleClick(objectEl("f1"), 550, 190, "pen");
    expect(editing()).toBe("f1");
  });

  it("edits nothing after a press on bare board, or a drag off the object", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    doubleClick(board(), 50, 500);
    expect(editing()).toBeNull();
    // Pressed on the sticky, let go 40 px away: a drag, not a double-click on it.
    doubleClick(objectEl("s1"), 200, 180, "mouse", { x: 240, y: 180 });
    expect(editing()).toBeNull();
  });

  it("leaves a finger's to its double-tap, and edits nothing in Select more", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    // A finger's double-tap edits through its own timing (the touch
    // gestures); a browser's double-click after one tap is no edit here.
    fireEvent(objectEl("s1"), pointerAt("pointerdown", "touch", 200, 180));
    fireEvent(board(), pointerAt("pointerup", "touch", 200, 180));
    fireEvent.doubleClick(board(), { clientX: 200, clientY: 180, detail: 2 });
    expect(editing()).toBeNull();
    act(() => useBoardChromeStore.setState({ selectMore: true }));
    doubleClick(objectEl("s1"), 200, 180);
    expect(editing()).toBeNull();
  });

  it("on an unselected frame's body is the board's, as a finger's is; its name tab renames it", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    doubleClick(objectEl("f1"), 550, 190);
    expect(editing()).toBeNull();
    const tab = objectEl("f1").querySelector<HTMLElement>("[data-canvas-title-tab]")!;
    expect(tab).toBeTruthy();
    doubleClick(tab, 420, 30);
    expect(editing()).toBe("f1");
  });

  it("with Shift or Cmd on a frame's body takes the frame, as its press does, and renames it", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    // The first press adds the frame, the second takes it out again: it
    // ends unselected, but neither press went through it to the board.
    doubleClick(objectEl("f1"), 550, 190, "mouse", undefined, { shiftKey: true });
    expect(editing()).toBe("f1");
    act(() => useCanvasStore.setState({ editingObjectId: null, selection: [] }));
    doubleClick(objectEl("f1"), 550, 190, "mouse", undefined, { metaKey: true });
    expect(editing()).toBe("f1");
  });

  it("edits nothing with an armed tool, whose presses go over what's under them", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    // Kept, the Pen's stroke and the Sticky's new note go over the sticky
    // (drawsOverObjects), the board taking the pointer, so the browser's
    // double-click comes to the board.
    act(() => useBoardChromeStore.setState({ keepToolLocked: true }));
    for (const tool of ["freehand", "sticky"] as const) {
      act(() => useCanvasStore.setState({ tool, editingObjectId: null, selection: [] }));
      doubleClick(objectEl("s1"), 200, 180);
      expect(editing()).not.toBe("s1");
      expect(useCanvasStore.getState().tool).toBe(tool);
    }
    // A stylus keeps a Line armed by itself (touchArmed).
    act(() => useBoardChromeStore.setState({ keepToolLocked: false }));
    act(() => useCanvasStore.setState({ tool: "line", editingObjectId: null, selection: [] }));
    doubleClick(objectEl("s1"), 200, 180, "pen");
    expect(editing()).not.toBe("s1");
  });

  it("goes by each press once: a double-click with none before it edits nothing", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    doubleClick(objectEl("s1"), 200, 180);
    expect(editing()).toBe("s1");
    act(() => useCanvasStore.setState({ editingObjectId: null }));
    fireEvent.doubleClick(board(), { clientX: 200, clientY: 180, detail: 2 });
    expect(editing()).toBeNull();
  });

  it("that reaches the object itself is the object's, handled once", () => {
    // Spied before the board reads it, so it's the same function throughout.
    const opened = vi.spyOn(useCanvasStore.getState(), "setEditingObjectId");
    render(<WhiteboardCanvas boardId={BOARD} />);
    fireEvent(
      objectEl("s1"),
      pointerAt("pointerdown", "mouse", 200, 180, { button: 0, buttons: 1 })
    );
    fireEvent(objectEl("s1"), pointerAt("pointerup", "mouse", 200, 180, { button: 0 }));
    fireEvent.doubleClick(objectEl("s1"), { clientX: 200, clientY: 180, detail: 2 });
    expect(editing()).toBe("s1");
    expect(opened.mock.calls.filter(([id]) => id === "s1")).toHaveLength(1);
  });
});
