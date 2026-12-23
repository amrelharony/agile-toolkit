/**
 * Read-only boards on touch (PR 5 of the mobile-first Canvas plan). A
 * viewer's or commenter's finger had nothing to do on the board but a
 * pinch: one finger now pans it, from bare board or an object, and a tap
 * on an object selects it (to point at in chat). A commenter's tap on
 * bare board used to drop a comment thread, so every pan left a pin; on
 * touch they drop one with the Comment tool, whose toggle sits by the
 * zoom buttons (canvas-zoom-controls). A viewer's left-mouse drag pans
 * too; a commenter's click still comments.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { stickyFixture } from "./object-fixtures";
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
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { LONG_PRESS_MS } from "@/app/(tools)/canvas/lib/gesture-constants";

const BOARD = "board-1";
const s1 = stickyFixture({ id: "s1", boardId: BOARD, x: 100, y: 100, w: 100, h: 100, z: 1 });

let restoreLayout: () => void;
let frames: ReturnType<typeof stubFrames>;

beforeEach(() => {
  restoreLayout = stubBoardLayout();
  frames = stubFrames();
  useWorkspaceStore.setState({ whiteboardObjects: [s1], whiteboardCommentThreads: [] });
  useCanvasStore.setState({
    selection: [],
    tool: "select",
    editingObjectId: null,
    camera: { x: 0, y: 0, zoom: 1 },
    drag: null,
    marquee: null,
    presentationFrameIndex: null,
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  frames.restore();
  restoreLayout();
});

const board = () => screen.getByRole("application");
const sticky = () => document.querySelector('[data-canvas-object-kind="sticky"]') as HTMLElement;
const state = () => useCanvasStore.getState();
const threads = () => useWorkspaceStore.getState().whiteboardCommentThreads ?? [];
const fire = (el: Element, type: string, x: number, y: number, pointerType = "touch") =>
  fireEvent(el, pointerAt(type, pointerType, x, y));

describe.each([
  ["viewer", false],
  ["commenter", true],
] as const)("a %s's finger", (_role, canComment) => {
  beforeEach(() => {
    render(<WhiteboardCanvas boardId={BOARD} readOnly canComment={canComment} />);
  });

  it("pans from bare board and drops nothing", () => {
    fire(board(), "pointerdown", 600, 500);
    fire(board(), "pointermove", 640, 520);
    act(() => frames.run());
    fire(board(), "pointerup", 640, 520);
    expect(state().camera).toEqual({ x: -40, y: -20, zoom: 1 });
    expect(threads()).toEqual([]);
  });

  it("pans from an object, which it doesn't move or select", () => {
    fire(sticky(), "pointerdown", 150, 150);
    expect(state().selection).toEqual([]);
    fire(board(), "pointermove", 190, 150);
    act(() => frames.run());
    fire(board(), "pointerup", 190, 150);
    expect(state().camera).toEqual({ x: -40, y: 0, zoom: 1 });
    expect(state().selection).toEqual([]);
    expect(useWorkspaceStore.getState().whiteboardObjects).toEqual([s1]);
  });

  it("selects an object with a tap, and clears it with a tap on bare board", () => {
    fire(sticky(), "pointerdown", 150, 150);
    fire(board(), "pointerup", 150, 150);
    expect(state().selection).toEqual(["s1"]);
    fire(board(), "pointerdown", 600, 500);
    fire(board(), "pointerup", 600, 500);
    expect(state().selection).toEqual([]);
    expect(threads()).toEqual([]);
  });

  it("opens the board menu with a hold, with only what this role can do", () => {
    vi.useFakeTimers();
    fire(board(), "pointerdown", 600, 500);
    act(() => {
      vi.advanceTimersByTime(LONG_PRESS_MS);
    });
    fire(board(), "pointerup", 600, 500);
    const menu = screen.getByRole("menu", { name: "Board actions" });
    const names = within(menu)
      .getAllByRole("menuitem")
      .map((el) => el.textContent);
    expect(names).toEqual(canComment ? ["Comment here", "Fit"] : ["Fit"]);
  });
});

describe("a commenter on touch", () => {
  it("drops a comment with the Comment tool, which then goes back to Select", () => {
    render(<WhiteboardCanvas boardId={BOARD} readOnly canComment />);
    act(() => state().setTool("comment"));
    fire(board(), "pointerdown", 600, 500);
    expect(threads()).toHaveLength(1);
    expect(threads()[0]).toMatchObject({ x: 600, y: 500 });
    expect(state().tool).toBe("select");
    // Its thread opens as the board's sheet, ready for the first reply.
    expect(useBoardChromeStore.getState()).toMatchObject({
      sheet: "comments",
      commentThreadId: threads()[0].id,
    });
    const sheet = screen.getByRole("dialog", { name: "Comment thread" });
    const field = within(sheet).getByRole("textbox", { name: "Comment" });
    fireEvent.change(field, { target: { value: "Why this?" } });
    fireEvent.click(within(sheet).getByRole("button", { name: "Comment" }));
    // Closing it leaves the comment on the board.
    fireEvent.click(within(sheet).getByRole("button", { name: "Close thread" }));
    expect(screen.queryByRole("dialog", { name: "Comment thread" })).toBeNull();
    expect(useBoardChromeStore.getState().commentThreadId).toBeNull();
    expect(threads()).toHaveLength(1);
  });
});

describe("a mouse on a read-only board", () => {
  it("pans a viewer's board with a left-button drag", () => {
    render(<WhiteboardCanvas boardId={BOARD} readOnly />);
    expect(board()).toHaveStyle({ cursor: "grab" });
    fire(board(), "pointerdown", 600, 500, "mouse");
    fire(board(), "pointermove", 630, 500, "mouse");
    act(() => frames.run());
    fire(board(), "pointerup", 630, 500, "mouse");
    expect(state().camera).toEqual({ x: -30, y: 0, zoom: 1 });
  });

  it("leaves a viewer's camera on the frame while presenting", () => {
    useCanvasStore.setState({ presentationFrameIndex: 0 });
    render(<WhiteboardCanvas boardId={BOARD} readOnly />);
    fire(board(), "pointerdown", 600, 500, "mouse");
    fire(board(), "pointermove", 630, 500, "mouse");
    act(() => frames.run());
    fire(board(), "pointerup", 630, 500, "mouse");
    expect(state().camera).toEqual({ x: 0, y: 0, zoom: 1 });
  });

  it("still drops a commenter's comment on a click", () => {
    render(<WhiteboardCanvas boardId={BOARD} readOnly canComment />);
    fire(board(), "pointerdown", 600, 500, "mouse");
    expect(threads()).toHaveLength(1);
    expect(state().camera).toEqual({ x: 0, y: 0, zoom: 1 });
  });
});
