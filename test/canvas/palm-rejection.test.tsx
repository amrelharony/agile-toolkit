/**
 * Palm rejection (mobile-first Canvas PR 12, lib/palm-rejection). The hand
 * that holds a pen rests on the screen:
 *
 *  1. while a pen is down, and for 500 ms after it lifts, a touch on the
 *     board does nothing at all, not even pan or pinch;
 *  2. once a pen has pressed on the board, a finger works no object: on
 *     an object, a connector or a selection handle it pans, its tap
 *     selects nothing, and the long-press and double-tap never start from
 *     it. Bare board stays a finger's, and two fingers still pinch. The
 *     pen does the rest.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { stickyFixture } from "./object-fixtures";
import {
  GestureHarness,
  pointerAt,
  stubBoardLayout,
  stubFrames,
  touchPointer,
} from "./touch-harness";

type GestureState = Record<string, unknown>;
const gesture = vi.hoisted(() => ({
  handlers: null as null | Record<string, (state: GestureState) => unknown>,
}));
vi.mock("@use-gesture/react", () => ({
  useGesture: (handlers: Record<string, (state: GestureState) => unknown>) => {
    gesture.handlers = handlers;
  },
}));
vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import {
  fingerOnlyPans,
  forgetPen,
  ignoresTouch,
  inPalmWindow,
  notePenDown,
  notePenOnBoard,
  notePenUp,
  PALM_AFTER_PEN_MS,
  penHasBeenSeen,
} from "@/app/(tools)/canvas/lib/palm-rejection";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { SHAPE_DEFAULT } from "@/app/(tools)/canvas/constants";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";

/** A pen that pressed on the board and lifted long ago: seen, its palm window over. */
function penLongAgo() {
  notePenDown(9);
  notePenOnBoard();
  notePenUp(9, performance.now() - 10 * PALM_AFTER_PEN_MS);
}

describe("the rule", () => {
  it("leaves fingers alone until a pen has been seen", () => {
    expect(penHasBeenSeen()).toBe(false);
    expect(fingerOnlyPans("touch")).toBe(false);
    expect(ignoresTouch("touch")).toBe(false);
  });

  it("ignores a touch while a pen is down and for 500 ms after it lifts", () => {
    expect(PALM_AFTER_PEN_MS).toBe(500);
    notePenDown(3);
    expect(inPalmWindow(1_000_000)).toBe(true);
    expect(ignoresTouch("touch", 1_000_000)).toBe(true);
    notePenUp(3, 1000);
    expect(ignoresTouch("touch", 1499)).toBe(true);
    expect(ignoresTouch("touch", 1500)).toBe(false);
    // Never a mouse or the pen itself.
    expect(ignoresTouch("mouse", 1200)).toBe(false);
    expect(ignoresTouch("pen", 1200)).toBe(false);
  });

  it("keeps a finger to moving the board once a pen has been seen, until a reload", () => {
    penLongAgo();
    expect(penHasBeenSeen()).toBe(true);
    expect(fingerOnlyPans("touch")).toBe(true);
    expect(fingerOnlyPans("mouse")).toBe(false);
    expect(fingerOnlyPans("pen")).toBe(false);
    forgetPen();
    expect(fingerOnlyPans("touch")).toBe(false);
  });

  it("a pen pressed off the board starts the palm's wait, but isn't seen", () => {
    notePenDown(5);
    expect(inPalmWindow()).toBe(true);
    expect(fingerOnlyPans("touch")).toBe(false);
    notePenOnBoard();
    expect(fingerOnlyPans("touch")).toBe(true);
  });

  it("a hovering pen that leaves was never down: no palm to wait for", () => {
    notePenUp(4, 1000);
    expect(inPalmWindow(1001)).toBe(false);
    expect(penHasBeenSeen()).toBe(false);
  });
});

// ─── On the board ──────────────────────────────────────────────────────

const BOARD = "board-palm";
const s1 = stickyFixture({ id: "s1", boardId: BOARD, x: 100, y: 100, w: 200, h: 160, z: 1 });
const s2 = stickyFixture({ id: "s2", boardId: BOARD, x: 400, y: 100, w: 100, h: 100, z: 2 });
let restoreLayout: () => void;
let frames: ReturnType<typeof stubFrames>;

beforeEach(() => {
  restoreLayout = stubBoardLayout();
  frames = stubFrames();
  useWorkspaceStore.setState({ whiteboardObjects: [s1, s2] });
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
    pendingConnectorFromId: null,
    reconnecting: null,
  });
});

afterEach(() => {
  cleanup();
  frames.restore();
  restoreLayout();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const board = () => screen.getByRole("application");
const objectEl = (id: string) =>
  document.querySelector(`[data-canvas-object-id="${id}"]`) as HTMLElement;
const find = (id: string) =>
  (useWorkspaceStore.getState().whiteboardObjects ?? []).find((o) => o.id === id) as
    | WhiteboardObject
    | undefined;
const state = () => useCanvasStore.getState();

/** A press on `el` at (x, y), a move by (dx, dy) (its frame run), and the lift. */
function swipe(el: Element, type: string, x: number, y: number, dx: number, dy: number) {
  fireEvent(el, pointerAt("pointerdown", type, x, y));
  fireEvent(board(), pointerAt("pointermove", type, x + dx, y + dy));
  act(() => frames.run());
  fireEvent(board(), pointerAt("pointerup", type, x + dx, y + dy));
}
const tap = (el: Element, type: string, x: number, y: number) => swipe(el, type, x, y, 0, 0);
/** The heel of the hand lands beside a pen that's down: two contacts. */
function palmLands() {
  fireEvent(board(), pointerAt("pointerdown", "touch", 700, 500, { pointerId: 31 }));
  fireEvent(
    board(),
    pointerAt("pointerdown", "touch", 720, 520, { pointerId: 32, isPrimary: false })
  );
}

describe("once a pen has been seen on the board, a finger works no object", () => {
  it("on an object: it pans, and selects and drags nothing", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    penLongAgo();
    swipe(objectEl("s1"), "touch", 150, 150, 50, 30);
    expect(state().selection).toEqual([]);
    expect(state().drag).toBeNull();
    expect(find("s1")).toMatchObject({ x: 100, y: 100 });
    expect(state().camera).toEqual({ x: -50, y: -30, zoom: 1 });
  });

  it("its tap on an object selects nothing; on bare board it's bare board's", () => {
    useCanvasStore.setState({ selection: ["s1"] });
    render(<WhiteboardCanvas boardId={BOARD} />);
    penLongAgo();
    tap(objectEl("s2"), "touch", 450, 150);
    expect(state().selection).toEqual(["s1"]);
    // Bare board isn't an object: its tap clears the selection, as ever.
    tap(board(), "touch", 600, 500);
    expect(state().selection).toEqual([]);
  });

  it("on a selection handle: it pans, and resizes nothing", () => {
    useCanvasStore.setState({ selection: ["s1"] });
    render(<WhiteboardCanvas boardId={BOARD} />);
    penLongAgo();
    const se = document.querySelector('[data-resize-handle="se"]')!;
    expect(se).not.toBeNull();
    swipe(se, "touch", 300, 260, 40, 20);
    expect(state().resize).toBeNull();
    expect(find("s1")).toMatchObject({ w: 200, h: 160 });
    expect(state().camera).toEqual({ x: -40, y: -20, zoom: 1 });
  });

  it("bare board stays a finger's: with the Pen armed, it draws", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => useCanvasStore.getState().setTool("freehand"));
    penLongAgo();
    fireEvent(board(), pointerAt("pointerdown", "touch", 600, 400));
    fireEvent(board(), pointerAt("pointermove", "touch", 630, 410));
    fireEvent(board(), pointerAt("pointermove", "touch", 660, 420));
    fireEvent(board(), pointerAt("pointerup", "touch", 660, 420));
    const ink = (useWorkspaceStore.getState().whiteboardObjects ?? []).filter(
      (o) => o.type === "freehand"
    );
    expect(ink).toHaveLength(1);
    expect(state().camera).toEqual({ x: 0, y: 0, zoom: 1 });
  });

  it("the pen itself still selects and drags", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    penLongAgo();
    swipe(objectEl("s1"), "pen", 150, 150, 40, 0);
    expect(state().selection).toEqual(["s1"]);
    expect(find("s1")).toMatchObject({ x: 140, y: 100 });
  });

  it("the board learns of a pen from its press on the board, not elsewhere on the page", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    expect(penHasBeenSeen()).toBe(false);
    // A link, the dock, a sheet: the palm's wait starts, fingers keep objects.
    fireEvent(document.body, pointerAt("pointerdown", "pen", 5, 5, { pointerId: 21 }));
    expect(penHasBeenSeen()).toBe(false);
    expect(inPalmWindow()).toBe(true);
    fireEvent(document.body, pointerAt("pointerup", "pen", 5, 5, { pointerId: 21 }));
    // Lifted: the palm window runs on for its 500 ms.
    expect(inPalmWindow()).toBe(true);
    expect(inPalmWindow(performance.now() + PALM_AFTER_PEN_MS)).toBe(false);
    fireEvent(board(), pointerAt("pointerdown", "pen", 700, 500, { pointerId: 22 }));
    expect(penHasBeenSeen()).toBe(true);
    fireEvent(board(), pointerAt("pointerup", "pen", 700, 500, { pointerId: 22 }));
  });
});

describe("a pen's hold is the long-press, as a finger's can't be once a pen is seen", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  });
  const pen = { pointerId: 40 };

  it("on bare board: the board menu opens as it lifts, where it was held", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    fireEvent(board(), pointerAt("pointerdown", "pen", 650, 450, pen));
    act(() => vi.advanceTimersByTime(600));
    // Its marquee, not begun, gave way to the hold.
    expect(state().marquee).toBeNull();
    expect(screen.queryByRole("menu", { name: "Board actions" })).toBeNull();
    fireEvent(board(), pointerAt("pointerup", "pen", 650, 450, pen));
    expect(screen.getByRole("menu", { name: "Board actions" })).toBeTruthy();
  });

  it("held, then moved: the marquee from where it was held", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    fireEvent(board(), pointerAt("pointerdown", "pen", 380, 80, pen));
    act(() => vi.advanceTimersByTime(600));
    fireEvent(board(), pointerAt("pointermove", "pen", 450, 150, pen));
    fireEvent(board(), pointerAt("pointermove", "pen", 520, 220, pen));
    act(() => frames.run());
    fireEvent(board(), pointerAt("pointerup", "pen", 520, 220, pen));
    expect(state().selection).toEqual(["s2"]);
    expect(screen.queryByRole("menu", { name: "Board actions" })).toBeNull();
  });

  it("on an object: its menu opens, and the object stays put", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    fireEvent(objectEl("s1"), pointerAt("pointerdown", "pen", 150, 150, pen));
    act(() => vi.advanceTimersByTime(600));
    expect(state().selection).toEqual(["s1"]);
    expect(screen.getByRole("menu", { name: "Object actions" })).toBeTruthy();
    fireEvent(board(), pointerAt("pointerup", "pen", 150, 150, pen));
    expect(find("s1")).toMatchObject({ x: 100, y: 100 });
  });

  it("the palm landing under it doesn't cancel it", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    fireEvent(objectEl("s1"), pointerAt("pointerdown", "pen", 150, 150, pen));
    palmLands();
    act(() => vi.advanceTimersByTime(600));
    expect(screen.getByRole("menu", { name: "Object actions" })).toBeTruthy();
  });

  it("nor the palm shifting, landing again or lifting once it's held: the board menu opens", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    fireEvent(board(), pointerAt("pointerdown", "pen", 650, 450, pen));
    act(() => vi.advanceTimersByTime(600));
    expect(screen.getByTestId("board-hold-ring")).toBeTruthy();
    const palm = { pointerId: 31 };
    // One contact that shifts a little...
    fireEvent(board(), pointerAt("pointerdown", "touch", 700, 500, palm));
    fireEvent(board(), pointerAt("pointermove", "touch", 703, 502, palm));
    expect(screen.getByTestId("board-hold-ring")).toBeTruthy();
    // ...a second beside it, then the first lifts.
    fireEvent(
      board(),
      pointerAt("pointerdown", "touch", 720, 520, { pointerId: 32, isPrimary: false })
    );
    fireEvent(board(), pointerAt("pointermove", "touch", 705, 503, palm));
    fireEvent(board(), pointerAt("pointerup", "touch", 705, 503, palm));
    expect(screen.getByTestId("board-hold-ring")).toBeTruthy();
    fireEvent(board(), pointerAt("pointerup", "pen", 650, 450, pen));
    expect(screen.getByRole("menu", { name: "Board actions" })).toBeTruthy();
  });

  it("not once it moves past its 4 px, nor while it draws", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    fireEvent(board(), pointerAt("pointerdown", "pen", 650, 450, pen));
    fireEvent(board(), pointerAt("pointermove", "pen", 655, 450, pen));
    act(() => vi.advanceTimersByTime(600));
    fireEvent(board(), pointerAt("pointerup", "pen", 655, 450, pen));
    expect(screen.queryByRole("menu", { name: "Board actions" })).toBeNull();
    act(() => useCanvasStore.getState().setTool("freehand"));
    fireEvent(board(), pointerAt("pointerdown", "pen", 650, 450, pen));
    act(() => vi.advanceTimersByTime(600));
    expect(state().drawing).not.toBeNull();
    fireEvent(board(), pointerAt("pointerup", "pen", 650, 450, pen));
    expect(screen.queryByRole("menu")).toBeNull();
  });
});

describe("the palm under a pen: a touch does nothing at all", () => {
  let clock = 50_000;
  beforeEach(() => {
    clock = 50_000;
    vi.spyOn(performance, "now").mockImplementation(() => clock);
  });

  it("while the pen is down, and until 500 ms after it lifts", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    notePenDown(9);
    swipe(board(), "touch", 600, 400, 60, 20);
    expect(state().camera).toEqual({ x: 0, y: 0, zoom: 1 });
    notePenUp(9);
    clock += PALM_AFTER_PEN_MS - 1;
    swipe(objectEl("s1"), "touch", 150, 150, 60, 20);
    expect(state().camera).toEqual({ x: 0, y: 0, zoom: 1 });
    // From 500 ms on, a finger moves the board again (and only that).
    clock += 1;
    swipe(board(), "touch", 600, 400, 60, 20);
    expect(state().camera).toEqual({ x: -60, y: -20, zoom: 1 });
  });
});

describe("a palm under a pen ends nothing of the pen's", () => {
  it("a palm's two touches during a pen's stroke: the stroke draws on, and is kept", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => useCanvasStore.getState().setTool("freehand"));
    const pen = { pointerId: 30 };
    fireEvent(board(), pointerAt("pointerdown", "pen", 600, 400, pen));
    fireEvent(board(), pointerAt("pointermove", "pen", 620, 400, pen));
    palmLands();
    fireEvent(board(), pointerAt("pointermove", "pen", 640, 410, pen));
    fireEvent(board(), pointerAt("pointerup", "pen", 640, 410, pen));
    const ink = (useWorkspaceStore.getState().whiteboardObjects ?? []).filter(
      (o) => o.type === "freehand"
    );
    expect(ink).toHaveLength(1);
    expect(ink[0]).toMatchObject({ points: [600, 400, 620, 400, 640, 410] });
    expect(state().camera).toEqual({ x: 0, y: 0, zoom: 1 });
  });

  it("a palm's two touches during a pen's shape: a tap still makes the default size", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => useCanvasStore.getState().setTool("rect"));
    const pen = { pointerId: 30 };
    fireEvent(board(), pointerAt("pointerdown", "pen", 700, 400, pen));
    palmLands();
    fireEvent(board(), pointerAt("pointerup", "pen", 700, 400, pen));
    const made = (useWorkspaceStore.getState().whiteboardObjects ?? []).filter(
      (o) => o.type === "rect"
    );
    expect(made).toHaveLength(1);
    expect(made[0]).toMatchObject({
      x: 700 - SHAPE_DEFAULT.w / 2,
      y: 400 - SHAPE_DEFAULT.h / 2,
      w: SHAPE_DEFAULT.w,
      h: SHAPE_DEFAULT.h,
    });
    expect(state().drawing).toBeNull();
  });

  it("and a drag still sizes it, never below its minimum", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => useCanvasStore.getState().setTool("rect"));
    const pen = { pointerId: 30 };
    fireEvent(board(), pointerAt("pointerdown", "pen", 600, 400, pen));
    fireEvent(board(), pointerAt("pointermove", "pen", 610, 410, pen));
    palmLands();
    fireEvent(board(), pointerAt("pointermove", "pen", 620, 405, pen));
    fireEvent(board(), pointerAt("pointerup", "pen", 620, 405, pen));
    const made = (useWorkspaceStore.getState().whiteboardObjects ?? []).filter(
      (o) => o.type === "rect"
    );
    expect(made).toHaveLength(1);
    expect(made[0]).toMatchObject({ x: 600, y: 400, w: 40, h: 30 });
  });

  it("a palm's two touches during a pen's connector pull: it goes on, onto its target", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => useCanvasStore.getState().setTool("connector"));
    const pen = { pointerId: 30 };
    fireEvent(objectEl("s1"), pointerAt("pointerdown", "pen", 150, 150, pen));
    fireEvent(board(), pointerAt("pointermove", "pen", 300, 150, pen));
    expect(state().pendingConnectorFromId).toBe("s1");
    palmLands();
    expect(state().pendingConnectorFromId).toBe("s1");
    fireEvent(board(), pointerAt("pointermove", "pen", 450, 150, pen));
    fireEvent(board(), pointerAt("pointerup", "pen", 450, 150, pen));
    const wires = (useWorkspaceStore.getState().whiteboardObjects ?? []).filter(
      (o) => o.type === "connector"
    );
    expect(wires).toEqual([expect.objectContaining({ fromId: "s1", toId: "s2" })]);
  });

  it("a palm's two touches during a pen's marquee: it goes on, and selects", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    const pen = { pointerId: 30 };
    fireEvent(board(), pointerAt("pointerdown", "pen", 380, 80, pen));
    fireEvent(board(), pointerAt("pointermove", "pen", 450, 150, pen));
    palmLands();
    expect(state().marquee).not.toBeNull();
    fireEvent(board(), pointerAt("pointermove", "pen", 520, 220, pen));
    act(() => frames.run());
    fireEvent(board(), pointerAt("pointerup", "pen", 520, 220, pen));
    expect(state().selection).toEqual(["s2"]);
  });

  it("a palm lifting under a pen's stroke commits nothing: the stroke goes on", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => useCanvasStore.getState().setTool("freehand"));
    const pen = { pointerId: 30 };
    const palm = { pointerId: 31 };
    fireEvent(board(), pointerAt("pointerdown", "pen", 600, 400, pen));
    fireEvent(board(), pointerAt("pointermove", "pen", 620, 400, pen));
    fireEvent(board(), pointerAt("pointerdown", "touch", 700, 500, palm));
    fireEvent(board(), pointerAt("pointermove", "touch", 730, 540, palm));
    fireEvent(board(), pointerAt("pointerup", "touch", 730, 540, palm));
    expect(state().drawing).not.toBeNull();
    fireEvent(board(), pointerAt("pointermove", "pen", 640, 410, pen));
    fireEvent(board(), pointerAt("pointerup", "pen", 640, 410, pen));
    const ink = (useWorkspaceStore.getState().whiteboardObjects ?? []).filter(
      (o) => o.type === "freehand"
    );
    expect(ink).toHaveLength(1);
    expect(ink[0]).toMatchObject({ points: [600, 400, 620, 400, 640, 410] });
    expect(state().camera).toEqual({ x: 0, y: 0, zoom: 1 });
  });
});

describe("a palm still resting once the pen's 500 ms are up puts no selection back", () => {
  let clock = 80_000;
  beforeEach(() => {
    clock = 80_000;
    vi.spyOn(performance, "now").mockImplementation(() => clock);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  });
  const pen = { pointerId: 30 };
  const palm = { pointerId: 31 };
  const secondContact = { pointerId: 32, isPrimary: false };
  /** The pen, already down at (380, 80), marquee-selects s2 and lifts. */
  function penMarqueesS2() {
    fireEvent(board(), pointerAt("pointermove", "pen", 450, 150, pen));
    fireEvent(board(), pointerAt("pointermove", "pen", 520, 220, pen));
    act(() => frames.run());
    fireEvent(board(), pointerAt("pointerup", "pen", 520, 220, pen));
    expect(state().selection).toEqual(["s2"]);
  }

  it("landing under the pen: the pen's selection stays as the palm moves on and lifts", () => {
    useCanvasStore.setState({ selection: ["s1"] });
    render(<WhiteboardCanvas boardId={BOARD} />);
    fireEvent(board(), pointerAt("pointerdown", "pen", 380, 80, pen));
    palmLands();
    penMarqueesS2();
    clock += PALM_AFTER_PEN_MS + 100;
    fireEvent(board(), pointerAt("pointermove", "touch", 705, 503, palm));
    fireEvent(board(), pointerAt("pointerup", "touch", 705, 503, palm));
    expect(state().selection).toEqual(["s2"]);
  });

  it("landing just before the pen, as a finger would: the same", () => {
    useCanvasStore.setState({ selection: ["s1"] });
    render(<WhiteboardCanvas boardId={BOARD} />);
    fireEvent(board(), pointerAt("pointerdown", "touch", 700, 500, palm));
    fireEvent(board(), pointerAt("pointerdown", "pen", 380, 80, pen));
    fireEvent(board(), pointerAt("pointerdown", "touch", 720, 520, secondContact));
    penMarqueesS2();
    clock += PALM_AFTER_PEN_MS + 100;
    fireEvent(board(), pointerAt("pointermove", "touch", 705, 503, palm));
    fireEvent(board(), pointerAt("pointerup", "touch", 705, 503, palm));
    expect(state().selection).toEqual(["s2"]);
  });

  it("both its contacts down before the pen, still until the 500 ms are up: the same", () => {
    useCanvasStore.setState({ selection: ["s1"] });
    render(<WhiteboardCanvas boardId={BOARD} />);
    fireEvent(board(), pointerAt("pointerdown", "touch", 700, 500, palm));
    fireEvent(board(), pointerAt("pointerdown", "touch", 720, 520, secondContact));
    fireEvent(board(), pointerAt("pointerdown", "pen", 380, 80, pen));
    penMarqueesS2();
    clock += PALM_AFTER_PEN_MS + 100;
    fireEvent(board(), pointerAt("pointermove", "touch", 705, 503, palm));
    fireEvent(board(), pointerAt("pointerup", "touch", 705, 503, palm));
    fireEvent(board(), pointerAt("pointerup", "touch", 720, 520, secondContact));
    expect(state().selection).toEqual(["s2"]);
  });

  it("its second contact landing only after the 500 ms: the same", () => {
    useCanvasStore.setState({ selection: ["s1"] });
    render(<WhiteboardCanvas boardId={BOARD} />);
    fireEvent(board(), pointerAt("pointerdown", "pen", 380, 80, pen));
    fireEvent(board(), pointerAt("pointerdown", "touch", 700, 500, palm));
    penMarqueesS2();
    clock += PALM_AFTER_PEN_MS + 100;
    fireEvent(board(), pointerAt("pointerdown", "touch", 720, 520, secondContact));
    expect(state().selection).toEqual(["s2"]);
    fireEvent(board(), pointerAt("pointerup", "touch", 720, 520, secondContact));
    fireEvent(board(), pointerAt("pointerup", "touch", 700, 500, palm));
    expect(state().selection).toEqual(["s2"]);
  });
});

describe("the timers and the pinch", () => {
  /** Holds a finger on the harness's item for `ms`. */
  function hold(ms: number) {
    const item = screen.getByTestId("item");
    item.dispatchEvent(touchPointer("pointerdown"));
    vi.advanceTimersByTime(ms);
    item.dispatchEvent(touchPointer("pointerup"));
  }
  function doubleTap() {
    const item = screen.getByTestId("item");
    for (let i = 0; i < 2; i++) {
      item.dispatchEvent(touchPointer("pointerdown"));
      item.dispatchEvent(touchPointer("pointerup"));
    }
  }

  it("a finger starts no long-press once a pen has been seen", () => {
    vi.useFakeTimers();
    const onLongPress = vi.fn(() => true);
    render(<GestureHarness onLongPress={onLongPress} />);
    hold(600);
    expect(onLongPress).toHaveBeenCalledTimes(1);
    penLongAgo();
    hold(600);
    expect(onLongPress).toHaveBeenCalledTimes(1);
  });

  it("nor a double-tap: no edit, no fit", () => {
    const setCamera = vi.fn();
    const onObjectDoubleTap = vi.fn();
    render(<GestureHarness setCamera={setCamera} onObjectDoubleTap={onObjectDoubleTap} />);
    doubleTap();
    expect(setCamera).toHaveBeenCalledTimes(1);
    penLongAgo();
    doubleTap();
    doubleTap();
    expect(setCamera).toHaveBeenCalledTimes(1);
    expect(onObjectDoubleTap).not.toHaveBeenCalled();
  });

  it("a pen's hold calls it, marked; a pen that wanders past 4 px doesn't", () => {
    vi.useFakeTimers();
    const onLongPress = vi.fn(() => true);
    render(<GestureHarness onLongPress={onLongPress} />);
    const item = screen.getByTestId("item");
    const pen = { pointerType: "pen", pointerId: 7 };
    item.dispatchEvent(touchPointer("pointerdown", pen));
    vi.advanceTimersByTime(600);
    expect(onLongPress).toHaveBeenCalledWith({ pointerId: 7, clientX: 50, clientY: 60, pen: true });
    item.dispatchEvent(touchPointer("pointerup", pen));
    item.dispatchEvent(touchPointer("pointerdown", pen));
    item.dispatchEvent(touchPointer("pointermove", { ...pen, clientX: 55 }));
    vi.advanceTimersByTime(600);
    expect(onLongPress).toHaveBeenCalledTimes(1);
  });

  it("two fingers still pinch, but not in a palm's window", () => {
    const throttledSetCamera = vi.fn();
    render(<GestureHarness throttledSetCamera={throttledSetCamera} />);
    const pinch = () =>
      gesture.handlers!.onPinch({
        origin: [110, 120],
        offset: [2, 0],
        event: { pointerType: "touch" },
        first: true,
      });
    penLongAgo();
    pinch();
    expect(throttledSetCamera).toHaveBeenCalledTimes(1);
    notePenDown(9);
    pinch();
    expect(throttledSetCamera).toHaveBeenCalledTimes(1);
    notePenUp(9);
    pinch();
    expect(throttledSetCamera).toHaveBeenCalledTimes(1);
  });
});

describe("a palm still resting once the pen's 500 ms are up pinches nothing", () => {
  let clock = 90_000;
  beforeEach(() => {
    clock = 90_000;
    vi.spyOn(performance, "now").mockImplementation(() => clock);
  });
  const item = () => screen.getByTestId("item");
  const contact = (type: string, pointerId: number, isPrimary = false) =>
    item().dispatchEvent(touchPointer(type, { pointerId, isPrimary }));
  /** One frame of the pinch, the memo the last frame returned passed on. */
  function pinchFrame(memo: unknown, first = false) {
    return gesture.handlers!.onPinch({
      origin: [110, 120],
      offset: [1.5, 0],
      event: { pointerType: "touch" },
      first,
      memo,
    });
  }
  /** The pen down on the board and lifted now: its window has begun. */
  function penJustLifted() {
    notePenDown(9);
    notePenOnBoard();
    notePenUp(9);
  }

  it("a pinch begun in the window stays off once the window ends, until its fingers lift", () => {
    const throttledSetCamera = vi.fn();
    render(<GestureHarness throttledSetCamera={throttledSetCamera} />);
    penJustLifted();
    contact("pointerdown", 41, true);
    contact("pointerdown", 42);
    let memo = pinchFrame(undefined, true);
    clock += PALM_AFTER_PEN_MS + 100;
    expect(inPalmWindow()).toBe(false);
    // The palm shifts: the same gesture, still the palm's.
    memo = pinchFrame(memo);
    pinchFrame(memo);
    expect(throttledSetCamera).not.toHaveBeenCalled();
    // Lifted, the next two fingers are a hand's: they pinch.
    contact("pointerup", 41);
    contact("pointerup", 42);
    contact("pointerdown", 43, true);
    contact("pointerdown", 44);
    pinchFrame(undefined, true);
    expect(throttledSetCamera).toHaveBeenCalledTimes(1);
  });

  it("its first contact in the window, its second after: the pinch they make is the palm's", () => {
    const throttledSetCamera = vi.fn();
    render(<GestureHarness throttledSetCamera={throttledSetCamera} />);
    penJustLifted();
    contact("pointerdown", 41, true);
    clock += PALM_AFTER_PEN_MS + 100;
    contact("pointerdown", 42);
    pinchFrame(pinchFrame(undefined, true));
    expect(throttledSetCamera).not.toHaveBeenCalled();
  });

  it("a pen landing beside two resting fingers ends their pinch for good", () => {
    const throttledSetCamera = vi.fn();
    render(<GestureHarness throttledSetCamera={throttledSetCamera} />);
    contact("pointerdown", 41, true);
    contact("pointerdown", 42);
    let memo = pinchFrame(undefined, true);
    expect(throttledSetCamera).toHaveBeenCalledTimes(1);
    notePenDown(9);
    item().dispatchEvent(touchPointer("pointerdown", { pointerType: "pen", pointerId: 9 }));
    memo = pinchFrame(memo);
    notePenUp(9);
    clock += PALM_AFTER_PEN_MS + 100;
    pinchFrame(memo);
    expect(throttledSetCamera).toHaveBeenCalledTimes(1);
  });

  it("nor does the two-finger drag fallback", () => {
    const throttledSetCamera = vi.fn();
    render(<GestureHarness throttledSetCamera={throttledSetCamera} />);
    penJustLifted();
    contact("pointerdown", 41, true);
    contact("pointerdown", 42);
    const drag = (memo: unknown) =>
      gesture.handlers!.onDrag({
        delta: [10, 0],
        touches: 2,
        event: { pointerType: "touch" },
        pinching: false,
        memo,
      });
    const memo = drag(undefined);
    clock += PALM_AFTER_PEN_MS + 100;
    drag(memo);
    expect(throttledSetCamera).not.toHaveBeenCalled();
  });

  it("a trackpad pinch only waits the window out: fingers never marked it", () => {
    const throttledSetCamera = vi.fn();
    render(<GestureHarness throttledSetCamera={throttledSetCamera} />);
    penJustLifted();
    const wheel = (memo: unknown, first: boolean) =>
      gesture.handlers!.onPinch({
        origin: [110, 120],
        offset: [1.2, 0],
        event: { type: "gesturechange" },
        first,
        memo,
      });
    // One continuous pinch (Safari's own events), begun in the window:
    // each frame gets the memo the last one returned.
    let memo = wheel(undefined, true);
    expect(throttledSetCamera).not.toHaveBeenCalled();
    clock += PALM_AFTER_PEN_MS + 100;
    memo = wheel(memo, false);
    expect(throttledSetCamera).toHaveBeenCalledTimes(1);
    wheel(memo, false);
    expect(throttledSetCamera).toHaveBeenCalledTimes(2);
  });
});
