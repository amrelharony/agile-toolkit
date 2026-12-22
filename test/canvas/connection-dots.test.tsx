/**
 * Building a diagram without the Connector tool: the dots beside the
 * object under a mouse, what a connector let go on nothing can go to, the
 * + buttons of a shape, Mod+Arrow, and Tab while typing in one.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { diagramShapeFixture, frameFixture, shapeFixture, stickyFixture } from "./object-fixtures";
import { pointerAt, stubBoardLayout, stubFrames } from "./touch-harness";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import {
  BRANCH_GAP,
  droppedShapeRect,
  NEXT_SHAPE_GAP,
  nextShapeRect,
} from "@/app/(tools)/canvas/lib/next-shape";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardConnector, WhiteboardObject } from "@/lib/stores/workspace-types";

const BOARD = "board-dots";
const a = shapeFixture("rect", {
  id: "a",
  boardId: BOARD,
  x: 100,
  y: 100,
  w: 100,
  h: 60,
  z: 1,
  content: "Start",
  fill: "#1d4ed8",
});
const b = stickyFixture({ id: "b", boardId: BOARD, x: 500, y: 100, w: 100, h: 100, z: 2 });

let restoreLayout: () => void;
let frames: ReturnType<typeof stubFrames>;

beforeEach(() => {
  restoreLayout = stubBoardLayout();
  frames = stubFrames();
  localStorage.clear();
  useWorkspaceStore.setState({ whiteboardObjects: [a, b] });
  useCanvasStore.setState({
    activeBoardId: BOARD,
    selection: [],
    tool: "select",
    editingObjectId: null,
    camera: { x: 0, y: 0, zoom: 1 },
    snapToGrid: false,
    snapToObjects: false,
    drag: null,
    marquee: null,
    presentationFrameIndex: null,
    pendingConnectorFromId: null,
  });
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  frames.restore();
  restoreLayout();
});

const all = () => useWorkspaceStore.getState().whiteboardObjects ?? [];
const find = (id: string) => all().find((o) => o.id === id) as WhiteboardObject;
const wires = () => all().filter((o) => o.type === "connector") as WhiteboardConnector[];
const boxes = () => all().filter((o) => o.type !== "connector" && !["a", "b", "f"].includes(o.id));
const state = () => useCanvasStore.getState();
const objectEl = (id: string) =>
  document.querySelector(`[data-canvas-object-id="${id}"]`) as HTMLElement;
const board = () => screen.getByRole("application");
const dots = () => document.querySelectorAll("[data-connection-dot]");
const dot = (side: string) =>
  document.querySelector(`[data-connection-dot="${side}"]`) as HTMLElement;
const menu = () => screen.queryByTestId("connector-drop-menu");

const hover = (id: string, x: number, y: number, type = "mouse") =>
  fireEvent(objectEl(id), pointerAt("pointermove", type, x, y, { buttons: 0 }));

/** Pulls the dot on `side` of `a` to a point on the board. */
function pull(side: string, to: [number, number], steps: [number, number][] = []) {
  hover("a", 150, 130);
  fireEvent(dot(side), pointerAt("pointerdown", "mouse", 211, 130));
  for (const p of [...steps, to]) fireEvent(board(), pointerAt("pointermove", "mouse", ...p));
  fireEvent(board(), pointerAt("pointerup", "mouse", ...to));
}

describe("where the next box goes", () => {
  it("is beside the source with room for the arrow, on any side", () => {
    expect(nextShapeRect(a, "right", [a])).toEqual({
      x: 200 + NEXT_SHAPE_GAP,
      y: 100,
      w: 100,
      h: 60,
    });
    expect(nextShapeRect(a, "bottom", [a])).toMatchObject({ x: 100, y: 160 + NEXT_SHAPE_GAP });
    expect(nextShapeRect(a, "left", [a])).toMatchObject({ x: -NEXT_SHAPE_GAP, y: 100 });
    expect(nextShapeRect(a, "top", [a])).toMatchObject({ x: 100, y: 40 - NEXT_SHAPE_GAP });
  });

  it("branches when that spot is taken", () => {
    const first = { ...a, id: "n1", ...nextShapeRect(a, "right", [a]) };
    const second = nextShapeRect(a, "right", [a, first]);
    expect(second.x).toBe(first.x);
    expect(Math.abs(second.y - first.y)).toBe(60 + BRANCH_GAP);
    const third = nextShapeRect(a, "right", [a, first, { ...a, id: "n2", ...second }]);
    expect(Math.sign(third.y - first.y)).toBe(-Math.sign(second.y - first.y));
  });

  it("puts a dropped one with its near edge where the arrow was let go", () => {
    expect(droppedShapeRect(a, { x: 400, y: 130 }, { w: 100, h: 60 })).toEqual({
      x: 400,
      y: 100,
      w: 100,
      h: 60,
    });
  });
});

describe("connection dots", () => {
  it("stand on the four sides of what a mouse is over", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    expect(dots()).toHaveLength(0);
    hover("a", 150, 130);
    expect(dots()).toHaveLength(4);
    // Still there on the way to one, gone well past it.
    fireEvent(board(), pointerAt("pointermove", "mouse", 212, 130));
    expect(dots()).toHaveLength(4);
    fireEvent(board(), pointerAt("pointermove", "mouse", 300, 130));
    expect(dots()).toHaveLength(0);
  });

  it("don't show for a finger, a selected or locked object, or a viewer", () => {
    const { unmount } = render(<WhiteboardCanvas boardId={BOARD} />);
    hover("a", 150, 130, "touch");
    expect(dots()).toHaveLength(0);
    act(() => useCanvasStore.setState({ selection: ["a"] }));
    hover("a", 150, 130);
    expect(dots()).toHaveLength(0);
    act(() => {
      useCanvasStore.setState({ selection: [] });
      useWorkspaceStore.setState({ whiteboardObjects: [{ ...a, locked: true }, b] });
    });
    hover("a", 150, 130);
    expect(dots()).toHaveLength(0);
    unmount();
    useWorkspaceStore.setState({ whiteboardObjects: [a, b] });
    render(<WhiteboardCanvas boardId={BOARD} readOnly />);
    hover("a", 150, 130);
    expect(dots()).toHaveLength(0);
  });

  it("connect to the object one is pulled to, from that side", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    pull("right", [550, 150], [[300, 140]]);
    expect(wires()).toHaveLength(1);
    expect(wires()[0]).toMatchObject({ fromId: "a", toId: "b", fromAnchor: "right" });
    expect(state()).toMatchObject({
      tool: "select",
      selection: [wires()[0].id],
      pendingConnectorFromId: null,
    });
    expect(find("a")).toEqual(a);
    expect(menu()).toBeNull();
  });

  it("ring what the connector would end on", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    hover("a", 150, 130);
    fireEvent(dot("right"), pointerAt("pointerdown", "mouse", 211, 130));
    fireEvent(board(), pointerAt("pointermove", "mouse", 300, 140));
    expect(screen.getByTestId("connector-source-ring")).toBeInTheDocument();
    expect(screen.queryByTestId("connector-target-ring")).toBeNull();
    fireEvent(board(), pointerAt("pointermove", "mouse", 550, 150));
    expect(screen.getByTestId("connector-target-ring")).toBeInTheDocument();
    fireEvent(board(), pointerAt("pointerup", "mouse", 550, 150));
    expect(screen.queryByTestId("connector-target-ring")).toBeNull();
  });

  it("select the object when one is only clicked", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    hover("a", 150, 130);
    fireEvent(dot("right"), pointerAt("pointerdown", "mouse", 211, 130));
    fireEvent(board(), pointerAt("pointermove", "mouse", 212, 130));
    fireEvent(board(), pointerAt("pointerup", "mouse", 212, 130));
    expect(state()).toMatchObject({ selection: ["a"], pendingConnectorFromId: null });
    expect(all()).toHaveLength(2);
  });

  it("make nothing when one is pulled back onto its own object", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    pull("right", [150, 130], [[300, 140]]);
    expect(all()).toHaveLength(2);
    expect(menu()).toBeNull();
    expect(state().pendingConnectorFromId).toBeNull();
  });
});

describe("a connector let go on nothing", () => {
  it("can be just an arrow, stuck where it came from", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    pull("right", [320, 300], [[300, 140]]);
    fireEvent.click(within(menu()!).getByRole("button", { name: "Just an arrow" }));
    expect(menu()).toBeNull();
    expect(wires()).toHaveLength(0);
    const [arrow] = boxes();
    expect(arrow).toMatchObject({ type: "arrow", x: 200, y: 130, w: 120, h: 170 });
    expect(arrow).toMatchObject({ fromId: "a", fromAt: [1, 0.5] });
    expect(state()).toMatchObject({ selection: [arrow.id], editingObjectId: null });
    expect(board()).toHaveFocus();
  });

  it("asks what it goes to, and makes that, joined and open to type in", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    pull("right", [320, 300], [[300, 140]]);
    expect(menu()).toBeInTheDocument();
    expect(all()).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Diamond" }));
    expect(menu()).toBeNull();
    const [made] = boxes();
    expect(made).toMatchObject({ type: "diamond", fill: "#1d4ed8" });
    expect(wires()).toHaveLength(1);
    expect(wires()[0]).toMatchObject({ fromId: "a", toId: made.id, fromAnchor: "right" });
    expect(state()).toMatchObject({ selection: [made.id], editingObjectId: made.id });
  });

  it("makes another like the source, or a sticky", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    pull("bottom", [320, 300]);
    fireEvent.click(screen.getByRole("button", { name: "Another rectangle" }));
    expect(boxes()[0]).toMatchObject({ type: "rect", w: 100, h: 60, fill: "#1d4ed8" });
    act(() => useCanvasStore.setState({ editingObjectId: null, selection: [] }));
    pull("left", [60, 400], [[80, 300]]);
    fireEvent.click(screen.getByRole("button", { name: "Sticky" }));
    expect(boxes().some((o) => o.type === "sticky")).toBe(true);
  });

  it("makes nothing on Escape", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    pull("right", [320, 300]);
    fireEvent.keyDown(menu()!, { key: "Escape" });
    expect(menu()).toBeNull();
    expect(all()).toHaveLength(2);
    expect(state().pendingConnectorFromId).toBeNull();
  });

  it("makes a box in a frame it's let go over, and is one step to undo", () => {
    const f = frameFixture({ id: "f", boardId: BOARD, x: 260, y: 220, w: 220, h: 300, z: 0 });
    useWorkspaceStore.setState({ whiteboardObjects: [f, a, b] });
    render(<WhiteboardCanvas boardId={BOARD} />);
    pull("right", [300, 300]);
    fireEvent.click(screen.getByRole("button", { name: "Another rectangle" }));
    expect(boxes()[0]).toMatchObject({ frameId: "f" });
    act(() => useCanvasStore.setState({ editingObjectId: null }));
    board().focus();
    fireEvent.keyDown(board(), { key: "z", ctrlKey: true });
    expect(all().map((o) => o.id)).toEqual(["f", "a", "b"]);
  });
});

describe("a shape's next one", () => {
  const plus = (name: string) => screen.getByRole("button", { name });

  it("comes from its + buttons, joined to it", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => useCanvasStore.setState({ selection: ["a"] }));
    fireEvent.click(plus("Add connected shape to the right"));
    const [made] = boxes();
    expect(made).toMatchObject({ type: "rect", x: 280, y: 100, w: 100, h: 60, fill: "#1d4ed8" });
    expect((made as { content?: string }).content ?? "").toBe("");
    expect(wires()[0]).toMatchObject({
      fromId: "a",
      toId: made.id,
      fromAnchor: "right",
      toAnchor: "left",
    });
    expect(state().editingObjectId).toBe(made.id);
  });

  it("comes once from a mouse's press and click on one, and a pull connects instead", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => useCanvasStore.setState({ selection: ["a"] }));
    const right = plus("Add connected shape to the right");
    fireEvent(right, pointerAt("pointerdown", "mouse", 220, 130));
    fireEvent(board(), pointerAt("pointermove", "mouse", 550, 150));
    fireEvent(board(), pointerAt("pointerup", "mouse", 550, 150));
    expect(boxes()).toEqual([]);
    expect(wires()[0]).toMatchObject({ fromId: "a", toId: "b", fromAnchor: "right" });
    act(() => useCanvasStore.setState({ selection: ["a"] }));
    const below = plus("Add connected shape below");
    fireEvent(below, pointerAt("pointerdown", "mouse", 150, 180));
    fireEvent(board(), pointerAt("pointerup", "mouse", 150, 180));
    fireEvent.click(below);
    expect(boxes()).toHaveLength(1);
  });

  it("comes from Mod+Arrow on that side, and not from a held key", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => useCanvasStore.setState({ selection: ["a"] }));
    board().focus();
    fireEvent.keyDown(board(), { key: "ArrowDown", ctrlKey: true, repeat: true });
    expect(all()).toHaveLength(2);
    fireEvent.keyDown(board(), { key: "ArrowDown", ctrlKey: true });
    expect(boxes()[0]).toMatchObject({ x: 100, y: 240 });
    expect(wires()[0]).toMatchObject({ fromAnchor: "bottom", toAnchor: "top" });
    expect(find("a")).toMatchObject({ x: 100, y: 100 });
  });

  it("comes from Tab in its editor, keeping its words, and not while it's blank", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => useCanvasStore.setState({ selection: ["a"], editingObjectId: "a" }));
    const editor = () => screen.getByRole("textbox", { name: "Shape text" });
    fireEvent.change(editor(), { target: { value: "First step" } });
    fireEvent.keyDown(editor(), { key: "Tab" });
    expect(find("a")).toMatchObject({ content: "First step" });
    const [made] = boxes();
    expect(state().editingObjectId).toBe(made.id);
    fireEvent.keyDown(editor(), { key: "Tab" });
    expect(boxes()).toHaveLength(1);
    expect(state().editingObjectId).toBe(made.id);
    fireEvent.change(editor(), { target: { value: "Second" } });
    fireEvent.keyDown(editor(), { key: "Tab", shiftKey: true });
    expect(boxes()).toHaveLength(2);
    expect(find(made.id)).toMatchObject({ content: "Second" });
    expect(boxes()[1]).toMatchObject({ x: 280, y: 240 });
  });

  it("comes from Tab in a diagram shape's label too", () => {
    const d = diagramShapeFixture({ id: "d", boardId: BOARD, x: 100, y: 400, w: 120, h: 88, z: 3 });
    useWorkspaceStore.setState({ whiteboardObjects: [a, b, d] });
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => useCanvasStore.setState({ selection: ["d"], editingObjectId: "d" }));
    const label = screen.getByRole("textbox", { name: "Diagram shape label" });
    fireEvent.change(label, { target: { value: "Orders" } });
    fireEvent.keyDown(label, { key: "Tab" });
    expect(find("d")).toMatchObject({ label: "Orders" });
    const made = boxes().find((o) => o.id !== "d")!;
    expect(made).toMatchObject({ type: "diagramShape", kind: d.kind, x: 300, y: 400 });
    expect(wires()[0]).toMatchObject({ fromId: "d", toId: made.id });
  });

  it("leaves a sticky's + buttons as they were: a note, with no connector", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => useCanvasStore.setState({ selection: ["b"] }));
    fireEvent.click(plus("Add sticky below"));
    expect(boxes()).toHaveLength(1);
    expect(wires()).toEqual([]);
  });
});
