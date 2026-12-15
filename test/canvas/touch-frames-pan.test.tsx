/**
 * Frames and kanban boards on touch (PR 5 of the mobile-first Canvas
 * plan). A finger on a big frame's body used to drag the whole frame
 * away when it meant to move the board, and a frame can fill the screen.
 * Now its body is board to a finger until the frame is selected: it pans
 * (and a tap there clears the selection). Its name tab always grabs it.
 * A mouse drags a kanban from anywhere, as before; a frame's body starts
 * a mouse's marquee until it's selected (Canvas round 2, PR 10).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { frameFixture, kanbanFixture, stickyFixture } from "./object-fixtures";
import { pointerAt, stubBoardLayout, stubFrames } from "./touch-harness";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";

const BOARD = "board-1";
const frame = frameFixture({ id: "f", boardId: BOARD, x: 100, y: 100, w: 400, h: 300, z: 1 });
const kanban = kanbanFixture({ id: "k", boardId: BOARD, x: 100, y: 100, w: 400, h: 300, z: 1 });
const other = stickyFixture({ id: "other", boardId: BOARD, x: 600, y: 100, w: 60, h: 60, z: 2 });

let restoreLayout: () => void;
let frames: ReturnType<typeof stubFrames>;

beforeEach(() => {
  restoreLayout = stubBoardLayout();
  frames = stubFrames();
  useCanvasStore.setState({
    selection: ["other"],
    tool: "select",
    editingObjectId: null,
    camera: { x: 0, y: 0, zoom: 1 },
    snapToGrid: false,
    snapToObjects: false,
    drag: null,
    marquee: null,
  });
});

afterEach(() => {
  cleanup();
  frames.restore();
  restoreLayout();
});

function renderBoard(objects: WhiteboardObject[]) {
  useWorkspaceStore.setState({ whiteboardObjects: objects });
  render(<WhiteboardCanvas boardId={BOARD} />);
}
const board = () => screen.getByRole("application");
const objectEl = (kind: string) =>
  document.querySelector(`[data-canvas-object-kind="${kind}"]`) as HTMLElement;
const tabEl = (id: string) =>
  document.querySelector(`[data-canvas-title-tab="${id}"]`) as HTMLElement;
const find = (id: string) =>
  (useWorkspaceStore.getState().whiteboardObjects ?? []).find((o) => o.id === id);
const state = () => useCanvasStore.getState();

/** A press on `el` at (x, y), a move by (dx, dy), and the lift. */
function dragFrom(el: Element, x: number, y: number, dx: number, dy: number, type = "touch") {
  fireEvent(el, pointerAt("pointerdown", type, x, y));
  fireEvent(board(), pointerAt("pointermove", type, x + dx, y + dy));
  act(() => frames.run());
  fireEvent(board(), pointerAt("pointerup", type, x + dx, y + dy));
}

describe.each([
  ["frame", frame],
  ["kanban", kanban],
] as const)("a finger on a %s", (kind, container) => {
  it("pans the board from its body while it isn't selected", () => {
    renderBoard([container, other]);
    dragFrom(objectEl(kind), 300, 250, 40, 20);
    expect(find(container.id)).toMatchObject({ x: 100, y: 100 });
    expect(state().camera).toEqual({ x: -40, y: -20, zoom: 1 });
    expect(state().selection).toEqual(["other"]);
  });

  it("clears the selection with a tap on its body, as on bare board", () => {
    renderBoard([container, other]);
    fireEvent(objectEl(kind), pointerAt("pointerdown", "touch", 300, 250));
    fireEvent(board(), pointerAt("pointerup", "touch", 300, 250));
    expect(state().selection).toEqual([]);
  });

  it("drags it by its name tab", () => {
    renderBoard([container, other]);
    dragFrom(tabEl(container.id), 150, 90, 40, 20);
    expect(find(container.id)).toMatchObject({ x: 140, y: 120 });
    expect(state().camera).toEqual({ x: 0, y: 0, zoom: 1 });
  });

  it("drags it by its name tab wherever the label reaches", () => {
    // The tab's own element decides, not an estimate of its size: here a
    // press past the frame's right edge, where a long name runs on.
    renderBoard([container, other]);
    dragFrom(tabEl(container.id), 560, 90, 40, 20);
    expect(find(container.id)).toMatchObject({ x: 140, y: 120 });
  });

  it("drags it from anywhere once it's selected", () => {
    renderBoard([container, other]);
    act(() => state().setSelection([container.id]));
    dragFrom(objectEl(kind), 300, 250, 40, 20);
    expect(find(container.id)).toMatchObject({ x: 140, y: 120 });
  });
});

describe("a mouse on a frame", () => {
  // A frame is a section of the board (Canvas round 2, PR 10): its body
  // starts a marquee until it's selected, and its tab drags it.
  it("starts a marquee from its body while it isn't selected", () => {
    renderBoard([frame, other]);
    dragFrom(objectEl("frame"), 300, 250, 40, 20, "mouse");
    expect(find("f")).toMatchObject({ x: 100, y: 100 });
    expect(state().camera).toEqual({ x: 0, y: 0, zoom: 1 });
    // The marquee drawn inside it doesn't take it.
    expect(state().selection).toEqual([]);
  });

  it("drags it by its name tab, and from its body once it's selected", () => {
    renderBoard([frame, other]);
    dragFrom(tabEl("f"), 150, 90, 40, 20, "mouse");
    expect(find("f")).toMatchObject({ x: 140, y: 120 });
    expect(state().selection).toEqual(["f"]);
    dragFrom(objectEl("frame"), 300, 250, 40, 20, "mouse");
    expect(find("f")).toMatchObject({ x: 180, y: 140 });
  });
});

it("a mouse drags an unselected kanban from its body, as before", () => {
  renderBoard([kanban, other]);
  dragFrom(objectEl("kanban"), 300, 250, 40, 20, "mouse");
  expect(find("k")).toMatchObject({ x: 140, y: 120 });
  expect(state().camera).toEqual({ x: 0, y: 0, zoom: 1 });
});
