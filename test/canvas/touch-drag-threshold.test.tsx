/**
 * The drag threshold (PR 4 of the mobile-first Canvas plan). A press on an
 * object or a handle changes nothing until the pointer has travelled past
 * its slop: 8 px for a finger, 4 for a pen, none for a mouse. A finger's
 * tap stays a tap, and the undo step is recorded on the first move past
 * the slop rather than on the press.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { stickyFixture } from "./object-fixtures";
import { pointerAt, stubBoardLayout } from "./touch-harness";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
// The pinch recognisers aren't under test here.
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { useOpenCanvasActions } from "@/app/(tools)/canvas/hooks/use-canvas-shortcuts";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useUndoAvailability } from "@/app/(tools)/canvas/use-undo-stack";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";

const BOARD = "board-1";
// At the default camera a client point is the board point.
const s1 = stickyFixture({ id: "s1", boardId: BOARD, x: 100, y: 100, w: 200, h: 160 });

let restoreLayout: () => void;

beforeEach(() => {
  restoreLayout = stubBoardLayout();
  useWorkspaceStore.setState({ whiteboardObjects: [s1] });
  useCanvasStore.setState({
    selection: [],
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
  });
});

afterEach(() => {
  cleanup();
  restoreLayout();
});

const board = () => screen.getByRole("application");
const objectEl = (kind: string) =>
  document.querySelector(`[data-canvas-object-kind="${kind}"]`) as HTMLElement;
const find = (id: string) =>
  (useWorkspaceStore.getState().whiteboardObjects ?? []).find((o) => o.id === id) as
    | WhiteboardObject
    | undefined;

/** Press `el`, then move and lift on the board, as the captured pointer does. */
const press = (el: Element, type: string, x: number, y: number) =>
  fireEvent(el, pointerAt("pointerdown", type, x, y));
const move = (type: string, x: number, y: number) =>
  fireEvent(board(), pointerAt("pointermove", type, x, y));
const lift = (type: string, x: number, y: number) =>
  fireEvent(board(), pointerAt("pointerup", type, x, y));

function renderBoard() {
  const undo = renderHook(() => useUndoAvailability(BOARD));
  const edit = renderHook(() => useOpenCanvasActions());
  render(<WhiteboardCanvas boardId={BOARD} />);
  return { canUndo: () => undo.result.current.canUndo, edit: () => edit.result.current! };
}

describe("dragging an object", () => {
  it("a finger's wobble of up to 8 px moves nothing; past it the sticky follows the finger", () => {
    const { canUndo } = renderBoard();
    press(objectEl("sticky"), "touch", 150, 150);
    move("touch", 156, 150);
    move("touch", 150, 158);
    expect(find("s1")).toMatchObject({ x: 100, y: 100, version: 1 });
    expect(canUndo()).toBe(false);

    // 12 px: a drag, from where the finger landed, so the sticky stays under it.
    move("touch", 162, 150);
    expect(find("s1")).toMatchObject({ x: 112, y: 100 });
    // The undo step came with the first change.
    expect(canUndo()).toBe(true);
    lift("touch", 162, 150);
    expect(useCanvasStore.getState().selection).toEqual(["s1"]);
  });

  it("a tap selects and records no undo step", () => {
    const { canUndo } = renderBoard();
    press(objectEl("sticky"), "touch", 150, 150);
    move("touch", 154, 153);
    lift("touch", 154, 153);
    expect(useCanvasStore.getState().selection).toEqual(["s1"]);
    expect(find("s1")).toMatchObject({ x: 100, y: 100, version: 1 });
    expect(canUndo()).toBe(false);
  });

  it("the step recorded on the first move takes the whole drag back", () => {
    const { edit } = renderBoard();
    press(objectEl("sticky"), "touch", 150, 150);
    for (const x of [170, 200, 230]) move("touch", x, 160);
    lift("touch", 230, 160);
    expect(find("s1")).toMatchObject({ x: 180, y: 110 });
    act(() => edit().undo());
    expect(find("s1")).toMatchObject({ x: 100, y: 100 });
  });

  it("a pen's slop is 4 px", () => {
    renderBoard();
    press(objectEl("sticky"), "pen", 150, 150);
    move("pen", 153, 150);
    expect(find("s1")).toMatchObject({ x: 100 });
    move("pen", 155, 150);
    expect(find("s1")).toMatchObject({ x: 105 });
    lift("pen", 155, 150);
  });

  it("a mouse drags from its first px, as before", () => {
    renderBoard();
    press(objectEl("sticky"), "mouse", 150, 150);
    move("mouse", 151, 150);
    expect(find("s1")).toMatchObject({ x: 101 });
    lift("mouse", 151, 150);
  });

  it("a mouse click that never moves records no undo step", () => {
    const { canUndo } = renderBoard();
    press(objectEl("sticky"), "mouse", 150, 150);
    lift("mouse", 150, 150);
    expect(useCanvasStore.getState().selection).toEqual(["s1"]);
    expect(canUndo()).toBe(false);
  });
});

describe("the selection handles", () => {
  const selectSticky = () => act(() => useCanvasStore.getState().setSelection(["s1"]));

  it("a resize waits for the slop too", () => {
    const { canUndo } = renderBoard();
    selectSticky();
    // The east handle, on the sticky's right edge at (300, 180).
    const east = document.querySelector('[style*="cursor: ew-resize"]') as HTMLElement;
    press(east, "touch", 300, 180);
    move("touch", 306, 180);
    expect(find("s1")).toMatchObject({ w: 200 });
    expect(canUndo()).toBe(false);
    move("touch", 330, 180);
    expect(find("s1")?.w).toBeCloseTo(230);
    expect(canUndo()).toBe(true);
    lift("touch", 330, 180);
  });

  it("so does a rotation", () => {
    const { canUndo } = renderBoard();
    selectSticky();
    // The knob sits above the top edge's centre; the sticky's centre is (200, 180).
    press(screen.getByRole("slider", { name: "Rotate selection" }), "touch", 200, 76);
    move("touch", 206, 76);
    expect(find("s1")?.rotation).toBeUndefined();
    expect(canUndo()).toBe(false);
    // Round to the right of the centre: a quarter turn.
    move("touch", 300, 180);
    expect(find("s1")?.rotation).toBe(90);
    expect(canUndo()).toBe(true);
    lift("touch", 300, 180);
  });
});
