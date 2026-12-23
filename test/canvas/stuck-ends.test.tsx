/**
 * A line's or an arrow's end sticks to the object it's dropped on, and
 * goes with it: in the same write, so in the same undo step.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { frameFixture, lineFixture, shapeFixture, stickyFixture } from "./object-fixtures";
import { pointerAt, stubBoardLayout, stubFrames } from "./touch-harness";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import { spotPoint, stickAt, stickEndAt, withStuckEnds } from "@/app/(tools)/canvas/lib/stuck-ends";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardLine, WhiteboardObject } from "@/lib/stores/workspace-types";
import { duplicateObjects } from "@/lib/whiteboard/clipboard";
import { isValidObject } from "@/lib/whiteboard/object-validator";

const BOARD = "board-stuck";
const a = stickyFixture({ id: "a", boardId: BOARD, x: 100, y: 200, w: 100, h: 100, z: 1 });
const b = stickyFixture({ id: "b", boardId: BOARD, x: 400, y: 200, w: 100, h: 100, z: 2 });
/** From the middle of a's right side to the middle of b's left one. */
const joined = lineFixture("arrow", {
  id: "ln",
  boardId: BOARD,
  x: 200,
  y: 250,
  w: 200,
  h: 0,
  z: 3,
  fromId: "a",
  fromAt: [1, 0.5],
  toId: "b",
  toAt: [0, 0.5],
}) as WhiteboardLine;
const at = (o: WhiteboardObject, x: number, y: number) =>
  ({ ...o, x, y, version: o.version + 1 }) as WhiteboardObject;
const lineIn = (list: readonly WhiteboardObject[]) =>
  list.find((o) => o.id === "ln") as WhiteboardLine;

describe("where an end sticks", () => {
  it("is the topmost object under it, a side's middle when it's near one", () => {
    const over = shapeFixture("rect", {
      id: "over",
      boardId: BOARD,
      x: 150,
      y: 200,
      w: 100,
      h: 100,
      z: 9,
    });
    expect(stickAt([a, b, over], { x: 180, y: 230 }, 10)).toMatchObject({ id: "over" });
    expect(stickAt([a, b], { x: 205, y: 246 }, 10)).toEqual({
      id: "a",
      at: [1, 0.5],
      point: { x: 200, y: 250 },
    });
    // On a side, away from its middle: onto the side. Inside: where it is.
    expect(stickAt([a], { x: 206, y: 220 }, 10)!.at).toEqual([1, 0.2]);
    expect(stickAt([a], { x: 130, y: 270 }, 10)!.at).toEqual([0.3, 0.7]);
  });

  it("is nothing on bare board, a frame or another line", () => {
    const frame = frameFixture({ id: "f", boardId: BOARD, x: 0, y: 0, w: 900, h: 600, z: 0 });
    expect(stickAt([frame, a, joined], { x: 300, y: 250 }, 10)).toBeNull();
    expect(stickAt([a], { x: 215, y: 250 }, 10)).toBeNull();
  });

  it("doesn't cling to the side of the object the line comes out of", () => {
    const out = { id: "a", at: [0.5, 0.5] as [number, number] };
    expect(stickEndAt([a], { x: 205, y: 250 }, 10, out)).toBeNull();
    expect(stickEndAt([a], { x: 192, y: 250 }, 10, out)!.point).toEqual({ x: 192, y: 250 });
  });

  it("turns with a turned object", () => {
    const p = spotPoint({ ...a, rotation: 90 }, [1, 0.5]);
    expect(p.x).toBeCloseTo(150);
    expect(p.y).toBeCloseTo(300);
    expect(stickAt([{ ...a, rotation: 90 }], { x: 151, y: 301 }, 10)!.at).toEqual([1, 0.5]);
  });
});

describe("withStuckEnds", () => {
  it("takes a line's end along with what it's stuck to", () => {
    const out = withStuckEnds([at(b, 500, 300)], [a, b, joined]);
    expect(lineIn(out)).toMatchObject({ x: 200, y: 250, w: 300, h: 100, version: 2 });
    expect(lineIn(out)).toMatchObject({ fromId: "a", toId: "b" });
  });

  it("adds nothing for a change that moves nothing, or a board without them", () => {
    const words = [{ ...b, content: "new", version: 2 }];
    expect(withStuckEnds(words, [a, b, joined])).toEqual(words);
    const free = lineFixture("line", { id: "free", boardId: BOARD });
    expect(withStuckEnds(words, [a, b, free])).toBe(words);
  });

  it("lets go of what a line is moved away from by itself", () => {
    const out = withStuckEnds([at(joined, 220, 300)], [a, b, joined]);
    expect(out).toHaveLength(1);
    expect(lineIn(out)).toMatchObject({ x: 220, y: 300, w: 200, h: 0 });
    expect(lineIn(out).fromId).toBeUndefined();
    expect(lineIn(out).toId).toBeUndefined();
    // A new colour isn't a move.
    const red = withStuckEnds([{ ...joined, stroke: "#ff0000" }], [a, b, joined]);
    expect(lineIn(red)).toMatchObject({ fromId: "a", toId: "b" });
  });

  it("keeps both ends when it moves with one of them", () => {
    const out = withStuckEnds([at(a, 100, 100), at(joined, 200, 150)], [a, b, joined]);
    expect(lineIn(out)).toMatchObject({ x: 200, y: 150, w: 200, h: 100, fromId: "a", toId: "b" });
  });

  it("leaves a line where it is when what it was stuck to is gone", () => {
    const out = withStuckEnds([at(b, 500, 200)], [b, joined]);
    expect(lineIn(out)).toMatchObject({ x: 200, y: 250, w: 300, h: 0 });
  });
});

describe("a stuck line's copy", () => {
  it("is stuck to the copy of what the line was, or to nothing", () => {
    const both = duplicateObjects([a, b, joined], BOARD, null, 20);
    const line = both.find((o) => o.type === "arrow") as WhiteboardLine;
    expect([line.fromId, line.toId]).toEqual([both[0].id, both[1].id]);
    const alone = duplicateObjects([joined], BOARD, null, 20)[0] as WhiteboardLine;
    expect(alone.fromId).toBeUndefined();
    expect(alone.toAt).toBeUndefined();
  });

  it("is checked as it comes in", () => {
    expect(isValidObject(joined)).toBe(true);
    expect(isValidObject({ ...joined, toAt: [0, 2] })).toBe(false);
    expect(isValidObject({ ...joined, fromAt: ["0", 1] })).toBe(false);
    expect(isValidObject({ ...joined, fromId: "x".repeat(5000) })).toBe(false);
  });
});

describe("on the board", () => {
  let restoreLayout: () => void;
  let frames: ReturnType<typeof stubFrames>;
  beforeEach(() => {
    restoreLayout = stubBoardLayout();
    frames = stubFrames();
    localStorage.clear();
    useBoardChromeStore.setState({ selectMore: false, keepToolLocked: false, sheet: null });
    useCanvasStore.setState({
      activeBoardId: BOARD,
      selection: [],
      tool: "select",
      editingObjectId: null,
      camera: { x: 0, y: 0, zoom: 1 },
      snapToGrid: false,
      snapToObjects: false,
      drag: null,
      resize: null,
      rotation: null,
      drawing: null,
      marquee: null,
    });
  });
  afterEach(() => {
    cleanup();
    frames.restore();
    restoreLayout();
  });

  const renderBoard = (objects: WhiteboardObject[], selection: string[] = []) => {
    useWorkspaceStore.setState({ whiteboardObjects: objects });
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => useCanvasStore.setState({ selection }));
  };
  const board = () => screen.getByRole("application");
  const all = () => useWorkspaceStore.getState().whiteboardObjects ?? [];
  const el = (id: string) => document.querySelector(`[data-canvas-object-id="${id}"]`)!;
  const ring = () => screen.queryByTestId("line-end-ring");
  const go = (type: string, x: number, y: number, init: PointerEventInit = {}) =>
    fireEvent(board(), pointerAt(type, "mouse", x, y, init));
  const undo = () => {
    act(() => board().focus());
    fireEvent.keyDown(board(), { key: "z", ctrlKey: true });
  };

  it("an arrow drawn from one note to another joins them, over the notes", () => {
    renderBoard([a, b]);
    act(() => useCanvasStore.getState().setTool("arrow"));
    fireEvent(el("a"), pointerAt("pointerdown", "mouse", 197, 252));
    go("pointermove", 300, 260);
    expect(ring()).toBeNull();
    go("pointermove", 402, 247);
    expect(ring()).toBeInTheDocument();
    go("pointerup", 402, 247);
    const arrow = all().find((o) => o.type === "arrow") as WhiteboardLine;
    expect(arrow).toMatchObject({ x: 200, y: 250, w: 200, h: 0 });
    expect(arrow).toMatchObject({ fromId: "a", fromAt: [1, 0.5], toId: "b", toAt: [0, 0.5] });
    expect(ring()).toBeNull();
  });

  it("sticks to nothing with Ctrl held", () => {
    renderBoard([a, b]);
    act(() => useCanvasStore.getState().setTool("line"));
    go("pointerdown", 300, 400);
    go("pointermove", 402, 247, { ctrlKey: true });
    go("pointerup", 402, 247, { ctrlKey: true });
    const line = all().find((o) => o.type === "line") as WhiteboardLine;
    expect(line).toMatchObject({ x: 300, y: 400, w: 102, h: -153 });
    expect(line.toId).toBeUndefined();
  });

  it("goes along as a note is dragged, and back with it in one undo", () => {
    renderBoard([a, b, joined]);
    fireEvent(el("b"), pointerAt("pointerdown", "mouse", 450, 280));
    go("pointermove", 480, 320);
    go("pointermove", 550, 380);
    act(() => frames.run());
    go("pointerup", 550, 380);
    expect(all().find((o) => o.id === "b")).toMatchObject({ x: 500, y: 300 });
    expect(lineIn(all())).toMatchObject({ x: 200, y: 250, w: 300, h: 100 });
    undo();
    expect(lineIn(all())).toMatchObject({ x: 200, y: 250, w: 200, h: 0 });
  });

  it("comes loose when its end is pulled off, sticks where it's put, and Esc undoes both", () => {
    renderBoard([a, b, joined], ["ln"]);
    const end = () => screen.getByRole("button", { name: "End of the arrow" });
    fireEvent(end(), pointerAt("pointerdown", "mouse", 400, 250));
    go("pointermove", 380, 400);
    expect(lineIn(all()).toId).toBeUndefined();
    expect(lineIn(all())).toMatchObject({ fromId: "a", w: 180, h: 150 });
    go("pointermove", 452, 296);
    expect(ring()).toBeInTheDocument();
    expect(lineIn(all())).toMatchObject({ toId: "b", toAt: [0.5, 1], w: 250, h: 50 });
    fireEvent.keyDown(board(), { key: "Escape" });
    expect(lineIn(all())).toMatchObject({ toId: "b", toAt: [0, 0.5], w: 200, h: 0 });
  });
});
