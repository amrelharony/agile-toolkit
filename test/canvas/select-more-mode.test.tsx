/**
 * Select more (PR 5 of the mobile-first Canvas plan): Shift for a finger.
 * A phone has no Shift key, so a finger could only ever select one thing
 * at a time. The board's long-press menu turns Select more on: a press
 * then adds the object to the selection, a tap on a selected one takes
 * it out, and a drag moves the lot. A pill on the stage says so, with a
 * 44 px Done. It's no setting: it isn't stored, and it ends with the
 * board or the Select tool. Also here, a second tap on the only selected
 * object edits it, as a double-click does (not in Select more).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { stickyFixture } from "./object-fixtures";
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
import { SELECT_MORE_ANNOUNCEMENT } from "@/app/(tools)/canvas/components/select-more-pill";
import { TOUCH_NAV_HINT } from "@/app/(tools)/canvas/components/canvas-overlays";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { LONG_PRESS_MS } from "@/app/(tools)/canvas/lib/gesture-constants";

const BOARD = "board-1";
const a = stickyFixture({ id: "a", boardId: BOARD, x: 100, y: 100, w: 100, h: 100, z: 1 });
const b = stickyFixture({ id: "b", boardId: BOARD, x: 300, y: 100, w: 100, h: 100, z: 2 });
const c = stickyFixture({ id: "c", boardId: BOARD, x: 500, y: 100, w: 100, h: 100, z: 3 });

let restoreLayout: () => void;

beforeEach(() => {
  restoreLayout = stubBoardLayout();
  localStorage.clear();
  useBoardChromeStore.setState({ selectMore: false });
  useWorkspaceStore.setState({ whiteboardObjects: [a, b, c] });
  useCanvasStore.setState({
    selection: [],
    tool: "select",
    editingObjectId: null,
    camera: { x: 0, y: 0, zoom: 1 },
    snapToGrid: false,
    snapToObjects: false,
    drag: null,
    marquee: null,
  });
  render(<WhiteboardCanvas boardId={BOARD} />);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  restoreLayout();
});

const board = () => screen.getByRole("application");
const stickyEl = (i: number) =>
  document.querySelectorAll('[data-canvas-object-kind="sticky"]')[i] as HTMLElement;
const state = () => useCanvasStore.getState();
const find = (id: string) =>
  (useWorkspaceStore.getState().whiteboardObjects ?? []).find((o) => o.id === id);
function tap(el: Element, x: number, y: number) {
  fireEvent(el, pointerAt("pointerdown", "touch", x, y));
  fireEvent(board(), pointerAt("pointerup", "touch", x, y));
}
const turnOn = () => act(() => useBoardChromeStore.getState().setSelectMore(true));

describe("Select more", () => {
  it("is off, and isn't stored anywhere", () => {
    expect(useBoardChromeStore.getState().selectMore).toBe(false);
    turnOn();
    // The canvas store's prefs are stored; this mode isn't among them.
    expect(JSON.stringify({ ...localStorage })).not.toMatch(/selectMore/);
  });

  it("turns on from the board's long-press menu", () => {
    vi.useFakeTimers();
    fireEvent(board(), pointerAt("pointerdown", "touch", 700, 500));
    act(() => {
      vi.advanceTimersByTime(LONG_PRESS_MS);
    });
    fireEvent(board(), pointerAt("pointerup", "touch", 700, 500));
    const menu = screen.getByRole("menu", { name: "Board actions" });
    const item = within(menu).getByRole("menuitemcheckbox", { name: "Select more" });
    expect(item).toHaveAttribute("aria-checked", "false");
    fireEvent.click(item);
    expect(useBoardChromeStore.getState().selectMore).toBe(true);
  });

  it("adds each pressed object, and a tap takes a selected one out", () => {
    turnOn();
    tap(stickyEl(0), 150, 150);
    tap(stickyEl(1), 350, 150);
    expect(state().selection).toEqual(["a", "b"]);
    // Pressing a selected one keeps it until the finger lifts without a drag.
    fireEvent(stickyEl(0), pointerAt("pointerdown", "touch", 150, 150));
    expect(state().selection).toEqual(["a", "b"]);
    fireEvent(board(), pointerAt("pointerup", "touch", 150, 150));
    expect(state().selection).toEqual(["b"]);
    // A tap on bare board leaves the collection be.
    tap(board(), 700, 500);
    expect(state().selection).toEqual(["b"]);
  });

  it("drags the whole selection from any selected object", () => {
    turnOn();
    tap(stickyEl(0), 150, 150);
    tap(stickyEl(1), 350, 150);
    fireEvent(stickyEl(1), pointerAt("pointerdown", "touch", 350, 150));
    fireEvent(board(), pointerAt("pointermove", "touch", 390, 170));
    fireEvent(board(), pointerAt("pointerup", "touch", 390, 170));
    expect(find("a")).toMatchObject({ x: 140, y: 120 });
    expect(find("b")).toMatchObject({ x: 340, y: 120 });
    expect(find("c")).toMatchObject({ x: 500, y: 100 });
    expect(state().selection).toEqual(["a", "b"]);
  });

  it("shows a pill with a 44 px Done, says so once, and Done ends it", () => {
    expect(screen.queryByTestId("select-more-pill")).not.toBeInTheDocument();
    turnOn();
    const pill = screen.getByTestId("select-more-pill");
    expect(pill).toHaveTextContent("Selecting more");
    expect(screen.getByRole("status")).toHaveTextContent(SELECT_MORE_ANNOUNCEMENT);
    const done = within(pill).getByRole("button", { name: "Done" });
    expect(done).toHaveClass("min-h-11", "min-w-11");
    fireEvent.click(done);
    expect(useBoardChromeStore.getState().selectMore).toBe(false);
    expect(screen.queryByTestId("select-more-pill")).not.toBeInTheDocument();
  });

  it("leaves focus on the board when Done goes", () => {
    turnOn();
    const done = within(screen.getByTestId("select-more-pill")).getByRole("button", {
      name: "Done",
    });
    // A click or tap doesn't take focus off the board.
    act(() => board().focus());
    expect(fireEvent.mouseDown(done)).toBe(false);
    // Pressed from the keyboard, focus goes back to the board, not <body>.
    act(() => done.focus());
    fireEvent.click(done);
    expect(screen.queryByTestId("select-more-pill")).not.toBeInTheDocument();
    expect(document.activeElement).toBe(board());
  });

  it("takes the empty-board hint's place while it's on", () => {
    // Same spot on touch (EMPTY_HINT_TOUCH_PLACE): the hint stands aside.
    cleanup();
    useWorkspaceStore.setState({ whiteboardObjects: [] });
    render(<WhiteboardCanvas boardId={BOARD} />);
    expect(screen.getByText(TOUCH_NAV_HINT)).toBeInTheDocument();
    turnOn();
    expect(screen.getByTestId("select-more-pill")).toBeInTheDocument();
    expect(screen.queryByText(TOUCH_NAV_HINT)).not.toBeInTheDocument();
    act(() => useBoardChromeStore.getState().setSelectMore(false));
    expect(screen.getByText(TOUCH_NAV_HINT)).toBeInTheDocument();
  });

  it("ends when the tool leaves Select", () => {
    turnOn();
    act(() => state().setTool("sticky"));
    expect(useBoardChromeStore.getState().selectMore).toBe(false);
  });

  it("ends with the board", () => {
    turnOn();
    cleanup();
    expect(useBoardChromeStore.getState().selectMore).toBe(false);
  });

  it("makes a hold-and-drag marquee add to the selection", () => {
    turnOn();
    tap(stickyEl(2), 550, 150);
    vi.useFakeTimers();
    fireEvent(board(), pointerAt("pointerdown", "touch", 90, 90));
    act(() => {
      vi.advanceTimersByTime(LONG_PRESS_MS);
    });
    fireEvent(board(), pointerAt("pointermove", "touch", 250, 250));
    fireEvent(board(), pointerAt("pointermove", "touch", 260, 260));
    expect(state().selection).toEqual(["c", "a"]);
    fireEvent(board(), pointerAt("pointerup", "touch", 260, 260));
  });
});

describe("a second tap on the only selected object", () => {
  // The taps land far enough apart that they're no double-tap, which
  // edits too (touch-double-tap).
  it("edits it", () => {
    tap(stickyEl(0), 110, 110);
    expect(state().editingObjectId).toBeNull();
    tap(stickyEl(0), 180, 180);
    expect(state().editingObjectId).toBe("a");
  });

  it("not when the finger drags it instead", () => {
    tap(stickyEl(0), 110, 110);
    fireEvent(stickyEl(0), pointerAt("pointerdown", "touch", 150, 150));
    fireEvent(board(), pointerAt("pointermove", "touch", 180, 150));
    fireEvent(board(), pointerAt("pointerup", "touch", 180, 150));
    expect(state().editingObjectId).toBeNull();
  });

  it("not in Select more (a double-tap there edits nothing either)", () => {
    turnOn();
    tap(stickyEl(0), 110, 110);
    tap(stickyEl(0), 180, 180);
    expect(state().editingObjectId).toBeNull();
    expect(state().selection).toEqual([]);
    tap(stickyEl(1), 350, 150);
    tap(stickyEl(1), 350, 150);
    expect(state().editingObjectId).toBeNull();
  });

  it("not for a group's member", () => {
    act(() =>
      useWorkspaceStore.setState({
        whiteboardObjects: [{ ...a, groupId: "g" }, b, c],
      })
    );
    act(() => state().setSelection(["a"]));
    tap(stickyEl(0), 180, 180);
    expect(state().editingObjectId).toBeNull();
  });

  it("not with a mouse: a click on the selection keeps desktop's behaviour", () => {
    tap(stickyEl(0), 110, 110);
    fireEvent(stickyEl(0), pointerAt("pointerdown", "mouse", 180, 180));
    fireEvent(board(), pointerAt("pointerup", "mouse", 180, 180));
    expect(state().editingObjectId).toBeNull();
  });
});
