/**
 * Alt-drag: a drag of copies, the originals staying put (lib/drag-copies).
 * And what copies share with their originals: not their group, nor their
 * mind map (lib/whiteboard/clipboard).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { frameFixture, shapeFixture, stickyFixture } from "./object-fixtures";
import { pointerAt, stubBoardLayout, stubFrames } from "./touch-harness";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { makeMindMapNode } from "@/app/(tools)/canvas/lib/create-object";
import { newConnector } from "@/app/(tools)/canvas/lib/connector-pick";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { duplicateObjects } from "@/lib/whiteboard/clipboard";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardConnector, WhiteboardObject } from "@/lib/stores/workspace-types";

const BOARD = "board-copies";
const a = shapeFixture("rect", { id: "a", boardId: BOARD, x: 100, y: 100, w: 100, h: 100, z: 1 });
const b = stickyFixture({ id: "b", boardId: BOARD, x: 400, y: 100, w: 100, h: 100, z: 2 });
const wire = newConnector({ id: "wire", boardId: BOARD, fromId: "a", toId: "b", z: 3 });

let restoreLayout: () => void;
let frames: ReturnType<typeof stubFrames>;

beforeEach(() => {
  restoreLayout = stubBoardLayout();
  frames = stubFrames();
  localStorage.clear();
  useWorkspaceStore.setState({ whiteboardObjects: [a, b, wire] });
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
const made = () => all().filter((o) => !["a", "b", "wire", "f"].includes(o.id));
const selection = () => useCanvasStore.getState().selection;
const objectEl = (id: string) =>
  document.querySelector(`[data-canvas-object-id="${id}"]`) as HTMLElement;
const board = () => screen.getByRole("application");

function altDrag(id: string, from: [number, number], to: [number, number], type = "mouse") {
  const alt = { altKey: true };
  fireEvent(objectEl(id), pointerAt("pointerdown", type, ...from, alt));
  fireEvent(board(), pointerAt("pointermove", type, from[0] + 20, from[1] + 20, alt));
  fireEvent(board(), pointerAt("pointermove", type, ...to, alt));
  fireEvent(board(), pointerAt("pointerup", type, ...to, alt));
}

describe("Alt-drag", () => {
  it("drags a copy, on top and selected, and leaves the original", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    altDrag("a", [150, 150], [250, 350]);
    expect(find("a")).toMatchObject({ x: 100, y: 100, version: a.version });
    expect(made()).toHaveLength(1);
    const [copy] = made();
    expect(copy).toMatchObject({ type: "rect", x: 200, y: 300, w: 100, h: 100 });
    expect(copy.z).toBeGreaterThan(3);
    expect(selection()).toEqual([copy.id]);
  });

  it("makes nothing for a press that never moves", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    fireEvent(objectEl("a"), pointerAt("pointerdown", "mouse", 150, 150, { altKey: true }));
    fireEvent(board(), pointerAt("pointermove", "mouse", 151, 150, { altKey: true }));
    fireEvent(board(), pointerAt("pointerup", "mouse", 151, 150, { altKey: true }));
    expect(all()).toHaveLength(3);
    expect(selection()).toEqual(["a"]);
  });

  it("copies the whole selection, with the connector between them joining the copies", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => useCanvasStore.setState({ selection: ["a", "b", "wire"] }));
    altDrag("b", [450, 150], [450, 350]);
    expect(find("a")).toMatchObject({ y: 100 });
    expect(find("b")).toMatchObject({ y: 100 });
    const copies = made();
    expect(copies).toHaveLength(3);
    const rect = copies.find((o) => o.type === "rect")!;
    const note = copies.find((o) => o.type === "sticky")!;
    const link = copies.find((o) => o.type === "connector") as WhiteboardConnector;
    expect([rect.x, rect.y, note.x, note.y]).toEqual([100, 300, 400, 300]);
    expect([link.fromId, link.toId]).toEqual([rect.id, note.id]);
    expect([...selection()].sort()).toEqual(copies.map((o) => o.id).sort());
  });

  it("is one step to undo", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    altDrag("a", [150, 150], [250, 350]);
    expect(all()).toHaveLength(4);
    board().focus();
    fireEvent.keyDown(board(), { key: "z", ctrlKey: true });
    expect(all().map((o) => o.id)).toEqual(["a", "b", "wire"]);
    expect(find("a")).toMatchObject({ x: 100, y: 100 });
  });

  it("still moves a frame without what it holds, making no copy", () => {
    const f = frameFixture({ id: "f", boardId: BOARD, x: 50, y: 50, w: 250, h: 250, z: 0 });
    useWorkspaceStore.setState({ whiteboardObjects: [f, a, b] });
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => useCanvasStore.setState({ selection: ["f"] }));
    altDrag("f", [60, 60], [60, 260]);
    expect(made()).toEqual([]);
    expect(find("f")).toMatchObject({ y: 250 });
    expect(find("a")).toMatchObject({ y: 100 });
  });

  it("moves the original without Alt, as ever", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    fireEvent(objectEl("a"), pointerAt("pointerdown", "mouse", 150, 150));
    fireEvent(board(), pointerAt("pointermove", "mouse", 250, 150));
    fireEvent(board(), pointerAt("pointerup", "mouse", 250, 150));
    expect(made()).toEqual([]);
    expect(find("a")).toMatchObject({ x: 200, y: 100 });
  });
});

describe("what a copy belongs to", () => {
  it("makes copies of a group a group of their own", () => {
    const [x, y, z] = duplicateObjects(
      [{ ...a, groupId: "g" }, { ...b, groupId: "g" }, stickyFixture({ id: "c" })],
      BOARD
    );
    expect(x.groupId).toBeTruthy();
    expect(x.groupId).not.toBe("g");
    expect(y.groupId).toBe(x.groupId);
    expect(z.groupId).toBeUndefined();
  });

  it("makes a mind map copied with its root a map of its own, but not a branch", () => {
    const root = {
      ...makeMindMapNode({ boardId: BOARD, z: 1 }, { x: 0, y: 0 }),
      id: "r",
      mindMapId: "m",
    };
    const child = { ...root, id: "k", parentNodeId: "r" };
    const [r2, k2] = duplicateObjects([root, child], BOARD) as (typeof root)[];
    expect(r2.mindMapId).not.toBe("m");
    expect(k2).toMatchObject({ mindMapId: r2.mindMapId, parentNodeId: r2.id });
    const [k3] = duplicateObjects([child], BOARD) as (typeof root)[];
    expect(k3).toMatchObject({ mindMapId: "m", parentNodeId: "r" });
  });
});
