/**
 * Mind maps on the board: the + buttons, the run of Enters, the bar's
 * layout and colours, folding a branch away, and what Delete takes.
 */
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mindMapNodeFixture } from "./object-fixtures";
import { pointerAt, stubBoardLayout } from "./touch-harness";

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
import type { WhiteboardMindMapNode, WhiteboardObject } from "@/lib/stores/workspace-types";

const BOARD = "board-topics";
let restore: () => void = () => {};

const topics = () =>
  (useWorkspaceStore.getState().whiteboardObjects ?? []).filter(
    (o): o is WhiteboardMindMapNode => o.type === "mindMapNode"
  );
const board = () => screen.getByRole("application");
const topic = (id: string) => topics().find((o) => o.id === id)!;
const node = (id: string) =>
  document.querySelector<HTMLElement>(`[data-canvas-object-id="${id}"]`) as HTMLElement;

const at = (id: string, parentNodeId: string | undefined, x: number, y: number) =>
  mindMapNodeFixture({
    id,
    boardId: BOARD,
    text: id,
    x,
    y,
    w: 180,
    h: 56,
    z: 1,
    ...(parentNodeId ? { parentNodeId } : {}),
  });

function open(objects: WhiteboardObject[], selection: string[] = []) {
  useWorkspaceStore.setState({ whiteboardObjects: objects } as never);
  useCanvasStore.setState({ selection });
  render(<WhiteboardCanvas boardId={BOARD} />);
}
const map = () => [
  at("root", undefined, 300, 300),
  at("a", "root", 544, 258),
  at("b", "root", 544, 342),
  at("b1", "b", 788, 342),
];

beforeEach(() => {
  restore = stubBoardLayout();
  useCanvasStore.setState({
    tool: "select",
    selection: [],
    editingObjectId: null,
    camera: { x: 0, y: 0, zoom: 1 },
    snapToGrid: false,
    snapToObjects: false,
    drag: null,
  });
});
afterEach(() => restore());

describe("adding topics", () => {
  it("the root's + buttons add a topic on that side, open for its words", () => {
    open(map(), ["root"]);
    fireEvent.click(screen.getByRole("button", { name: "Add a topic on the left" }));
    const made = topics().find((o) => !["root", "a", "b", "b1"].includes(o.id))!;
    expect(made).toMatchObject({ parentNodeId: "root", side: "left" });
    expect(topic("root").layout).toBe("both");
    expect(made.x).toBeLessThan(topic("root").x);
    expect(useCanvasStore.getState().editingObjectId).toBe(made.id);
  });

  it("Enter on a topic still blank ends the run, and leaves nothing behind", () => {
    open(map(), ["a"]);
    fireEvent.click(screen.getByRole("button", { name: "Add a topic after this one" }));
    expect(topics()).toHaveLength(5);
    const between = topics().find((o) => !["root", "a", "b", "b1"].includes(o.id))!;
    expect(between.y).toBeGreaterThan(topic("a").y);
    expect(between.y).toBeLessThan(topic("b").y);
    fireEvent.keyDown(screen.getByRole("textbox", { name: "Mind-map node text" }), {
      key: "Enter",
    });
    expect(topics().map((o) => o.id)).toEqual(["root", "a", "b", "b1"]);
    expect(useCanvasStore.getState().selection).toEqual(["a"]);
    expect(useCanvasStore.getState().editingObjectId).toBeNull();
  });

  it("one closed blank goes too; one with words stays", () => {
    open(map(), ["b1"]);
    const plus = () => screen.getByRole("button", { name: "Add a topic under this one" });
    fireEvent.click(plus());
    fireEvent.keyDown(screen.getByRole("textbox", { name: "Mind-map node text" }), {
      key: "Escape",
    });
    expect(topics()).toHaveLength(4);
    fireEvent.click(plus());
    const box = screen.getByRole("textbox", { name: "Mind-map node text" });
    fireEvent.change(box, { target: { value: "Price" } });
    fireEvent.keyDown(box, { key: "Escape" });
    expect(topics().map((o) => o.text)).toContain("Price");
  });
});

describe("Tab on a topic still blank", () => {
  it("indents it, under the topic it came after", () => {
    open(map(), ["a"]);
    fireEvent.click(screen.getByRole("button", { name: "Add a topic after this one" }));
    const id = useCanvasStore.getState().editingObjectId!;
    fireEvent.keyDown(screen.getByRole("textbox", { name: "Mind-map node text" }), { key: "Tab" });
    expect(topic(id)).toMatchObject({ parentNodeId: "a", text: "" });
    expect(topics()).toHaveLength(5);
    expect(useCanvasStore.getState().editingObjectId).toBe(id);
  });
});

describe("the bar", () => {
  it("lays the whole map out another way in one step", () => {
    open(map(), ["b1"]);
    fireEvent.click(screen.getByRole("radio", { name: "Down" }));
    expect(topic("root").layout).toBe("down");
    expect(topic("a").y).toBeGreaterThan(topic("root").y + 56);
    act(() => {
      fireEvent.keyDown(board(), { key: "z", ctrlKey: true });
    });
    expect(topics().map((o) => [o.x, o.y])).toEqual([
      [300, 300],
      [544, 258],
      [544, 342],
      [788, 342],
    ]);
  });

  it("colours a branch, lines and all", () => {
    open(map(), ["b"]);
    fireEvent.click(screen.getByRole("button", { name: "Topic colour Purple" }));
    expect(topic("b").color).toBe("#a78bfa");
    for (const id of ["b", "b1"]) {
      expect(document.querySelector(`[data-mind-map-edge="${id}"]`)).toHaveAttribute(
        "stroke",
        "#a78bfa"
      );
    }
    expect(document.querySelector('[data-mind-map-edge="a"]')).not.toHaveAttribute(
      "stroke",
      "#a78bfa"
    );
  });
});

describe("a branch", () => {
  it("folds away, says how many it hides, and opens again", () => {
    open(map(), ["b"]);
    fireEvent.click(screen.getByRole("button", { name: "Collapse children" }));
    expect(node("b1")).toBeNull();
    act(() => useCanvasStore.setState({ selection: [] }));
    const toggle = screen.getByRole("button", { name: "Expand children" });
    expect(toggle).toHaveTextContent("1");
    fireEvent.click(toggle);
    expect(node("b1")).not.toBeNull();
  });

  it("goes with its topic: Delete takes both", () => {
    open(map(), ["b"]);
    fireEvent.keyDown(board(), { key: "Delete" });
    expect(topics().map((o) => o.id)).toEqual(["root", "a"]);
  });

  it("moves with its topic", () => {
    open(map());
    const from = { x: 634, y: 370 };
    fireEvent(node("b"), pointerAt("pointerdown", "mouse", from.x, from.y));
    fireEvent(board(), pointerAt("pointermove", "mouse", from.x + 40, from.y + 120));
    fireEvent(board(), pointerAt("pointermove", "mouse", from.x + 60, from.y + 200));
    fireEvent(board(), pointerAt("pointerup", "mouse", from.x + 60, from.y + 200));
    const moved = { x: topic("b").x - 544, y: topic("b").y - 342 };
    expect(moved.y).toBeGreaterThan(100);
    expect([topic("b1").x - 788, topic("b1").y - 342]).toEqual([moved.x, moved.y]);
    expect(topic("a").y).toBe(258);
  });
});
