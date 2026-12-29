/**
 * The selection's handles and transforms (PR 10 of the mobile-first Canvas
 * plan). On a touch screen each resize handle is a 12 px dot in a 44 px
 * target and the rotation knob sits 36 px out (under the selection, on a
 * compact board, where the top bar would cover it over it: a tap's reveal
 * leaves what is in view where it is); a mouse keeps its 8 px squares.
 * The targets stay inside the board's isolated viewport, under
 * the bottom row and the status slot. For every pointer, a selection small
 * on screen gets fewer handles: one corner (the one farthest from the
 * board's chrome) under 64 px, the four corners under 120 px, all eight
 * from there; a finger's targets also need room across its shorter side,
 * so they never cover each other's dots or the middle it's dragged by. A
 * finger keeps a photo's or an embed's shape as it resizes it, and a
 * finger or a pen is drawn onto the rotation steps, with a tick as it
 * lands on one.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import {
  embedFixture,
  freehandFixture,
  imageFixture,
  lineFixture,
  stickyFixture,
  textFixture,
  timerFixture,
} from "./object-fixtures";
import { pointerAt, stubBoardLayout, stubFrames } from "./touch-harness";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
// The pinch recognisers aren't under test here.
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));
vi.mock("@/lib/haptics/engine", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/haptics/engine")>()),
  fire: vi.fn(() => true),
}));

import { fire } from "@/lib/haptics/engine";
import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { SelectionHandles } from "@/app/(tools)/canvas/components/selection-handles";
import { BoardPortalHost } from "@/app/(tools)/canvas/components/board-portal-host";
import { BoardBottomRow } from "@/app/(tools)/canvas/components/thumb-dock";
import { BottomRowBar } from "@/app/(tools)/canvas/components/selection-action-bar";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import { useCanvasStore, type ResizeHandle } from "@/app/(tools)/canvas/use-canvas-store";
import { useUndoAvailability } from "@/app/(tools)/canvas/use-undo-stack";
import { BOARD_Z, IN_VIEWPORT_LAYERS } from "@/app/(tools)/canvas/lib/layers";
import {
  ALL_HANDLES,
  CORNER_HANDLES,
  HANDLE_DOT_COARSE,
  HANDLE_HIT_COARSE,
  HANDLE_REACH_COARSE,
  ROTATE_OFFSET_COARSE,
  farthestCorner,
  handlePoint,
  handleSubset,
  handlesOver,
  handleTier,
  knobGoesUnder,
} from "@/app/(tools)/canvas/lib/handle-subset";
import {
  keepProportionsShown,
  keepsProportions,
} from "@/app/(tools)/canvas/lib/resize-proportions";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardFreehand, WhiteboardObject } from "@/lib/stores/workspace-types";
import { FORCE_COMPACT_ATTR, FORCE_COMPACT_STORAGE_KEY } from "@/lib/layout/breakpoints";
import {
  QUICK_ADD_COARSE,
  QUICK_ADD_FINE,
  quickAddButtons,
} from "@/app/(tools)/canvas/components/sticky-quick-add";

const BOARD = "board-handles";
const realMatchMedia = window.matchMedia;

/** A touch screen (pointer: coarse) or not; never a compact board by size. */
function stubPointer(coarse: boolean) {
  window.matchMedia = ((query: string) => ({
    matches: coarse && query === "(pointer: coarse)",
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
}

const handleEls = () => Array.from(document.querySelectorAll<HTMLElement>("[data-resize-handle]"));
const handleIds = () => handleEls().map((el) => el.getAttribute("data-resize-handle"));
const knob = () => screen.getByRole("slider", { name: "Rotate selection" });
const px = (v: string) => parseFloat(v);

describe("which handles a selection gets", () => {
  it.each([
    [63, 10, "one"],
    [10, 63, "one"],
    [64, 10, "corners"],
    [119, 119, "corners"],
    [120, 10, "all"],
    [10, 120, "all"],
  ] as const)("%i x %i px on screen: %s", (w, h, tier) => {
    expect(handleTier(w, h)).toBe(tier);
  });

  it("one corner under 64 px, the four under 120, all eight from there", () => {
    expect(handleSubset({ x: 300, y: 300, w: 63, h: 20 }, null)).toEqual(["se"]);
    expect(handleSubset({ x: 300, y: 300, w: 64, h: 20 }, null)).toEqual(CORNER_HANDLES);
    expect(handleSubset({ x: 300, y: 300, w: 20, h: 119 }, null)).toEqual(CORNER_HANDLES);
    expect(handleSubset({ x: 300, y: 300, w: 20, h: 120 }, null)).toEqual(ALL_HANDLES);
  });

  it.each([
    [63, 30, "one"],
    // Too short for an edge's target: a 240 x 40 text gets its corners.
    [240, 40, "corners"],
    [120, 87, "corners"],
    [120, 88, "all"],
    [88, 120, "all"],
    [119, 119, "corners"],
    // So thin the corners reach each other's dots: the longer side's ends.
    [240, 23, "corners"],
    [240, 22, "ends"],
    [22, 240, "ends"],
    [64, 10, "ends"],
  ] as const)("with a finger, %i x %i px on screen: %s", (w, h, tier) => {
    expect(handleTier(w, h, true)).toBe(tier);
  });

  it("gives a thin selection the ends of its longer side, with a finger", () => {
    expect(handleSubset({ x: 0, y: 0, w: 240, h: 20 }, null, null, true)).toEqual(["e", "w"]);
    expect(handleSubset({ x: 0, y: 0, w: 20, h: 240 }, null, null, true)).toEqual(["n", "s"]);
    expect(handleSubset({ x: 0, y: 0, w: 240, h: 40 }, null, null, true)).toEqual(CORNER_HANDLES);
    // The handle being pulled stays.
    expect(handleSubset({ x: 0, y: 0, w: 240, h: 20 }, null, "se", true)).toEqual(["e", "w", "se"]);
    // A mouse's 8 px squares fit: its tiers go by the larger side alone.
    expect(handleSubset({ x: 0, y: 0, w: 240, h: 20 }, null)).toEqual(ALL_HANDLES);
  });

  it("always shows the handle it's told to keep", () => {
    // A resize pulling an edge that the shrinking selection would lose.
    expect(handleSubset({ x: 0, y: 0, w: 100, h: 100 }, null, "e")).toEqual([
      ...CORNER_HANDLES,
      "e",
    ]);
    expect(handleSubset({ x: 0, y: 0, w: 40, h: 40 }, null, "nw")).toEqual(["nw"]);
    expect(handleSubset({ x: 0, y: 0, w: 400, h: 40 }, null, "nw")).toEqual(ALL_HANDLES);
  });
});

describe("the one corner, farthest from the chrome", () => {
  // An 800 x 600 board less a 44 px top bar and an 80 px bottom row.
  const safe = { x: 0, y: 44, w: 800, h: 476 };

  it("is the bottom-right with nothing to measure, and on a tie", () => {
    expect(farthestCorner({ x: 10, y: 10, w: 40, h: 40 }, null)).toBe("se");
    // In the middle of the safe rect, every corner is as deep as the next.
    expect(farthestCorner({ x: 380, y: 262, w: 40, h: 20 }, safe)).toBe("se");
  });

  it("keeps off the bottom row: a top corner for a selection just over it", () => {
    expect(farthestCorner({ x: 100, y: 470, w: 40, h: 40 }, safe)).toBe("ne");
  });

  it("keeps off the board's edge: a left corner by the right edge", () => {
    expect(farthestCorner({ x: 740, y: 280, w: 40, h: 40 }, safe)).toBe("sw");
  });

  it("keeps off the top bar: a bottom corner under it", () => {
    expect(farthestCorner({ x: 200, y: 50, w: 30, h: 30 }, safe)).toBe("se");
    expect(farthestCorner({ x: 10, y: 50, w: 30, h: 30 }, safe)).toBe("se");
    expect(farthestCorner({ x: 760, y: 50, w: 30, h: 30 }, safe)).toBe("sw");
  });

  it("picks a corner still in the safe rect for a selection half under the chrome", () => {
    expect(farthestCorner({ x: 400, y: 500, w: 40, h: 40 }, safe)).toBe("ne");
  });

  it("is never a corner it's told to avoid, unless it's told to avoid them all", () => {
    expect(farthestCorner({ x: 10, y: 10, w: 40, h: 40 }, null, ["se"])).toBe("sw");
    expect(farthestCorner({ x: 100, y: 470, w: 40, h: 40 }, safe, ["ne"])).toBe("nw");
    expect(farthestCorner({ x: 100, y: 470, w: 40, h: 40 }, safe, CORNER_HANDLES)).toBe("ne");
  });
});

describe("the handles that give way to a control on the selection", () => {
  // A 22 px toggle hanging over a box's top-right corner, and a 24 px pin
  // 4 px inside its bottom-right one.
  const toggleOn = (b: { x: number; y: number; w: number }) => ({
    x: b.x + b.w - 14,
    y: b.y - 8,
    w: 22,
    h: 22,
  });
  const pinOn = (b: { x: number; y: number; w: number; h: number }) => ({
    x: b.x + b.w - 16,
    y: b.y + b.h - 16,
    w: 24,
    h: 24,
  });

  it("puts each handle on its corner or its edge's middle", () => {
    const b = { x: 10, y: 20, w: 100, h: 60 };
    expect(ALL_HANDLES.map((h) => handlePoint(b, h))).toEqual([
      { x: 10, y: 20 },
      { x: 60, y: 20 },
      { x: 110, y: 20 },
      { x: 110, y: 50 },
      { x: 110, y: 80 },
      { x: 60, y: 80 },
      { x: 10, y: 80 },
      { x: 10, y: 50 },
    ]);
  });

  it("are the ones whose 44 px targets would lie over it", () => {
    const big = { x: 100, y: 100, w: 360, h: 120 };
    expect(handlesOver(big, [toggleOn(big)])).toEqual(["ne"]);
    expect(handlesOver(big, [pinOn(big)])).toEqual(["se"]);
    // On a short, narrow one, the other corner on that side reaches it
    // too, and the edges' middles.
    const short = { x: 100, y: 100, w: 60, h: 20 };
    expect(handlesOver(short, [toggleOn(short)])).toEqual(["n", "ne", "e", "se", "s"]);
    expect(handlesOver(big, [])).toEqual([]);
  });

  it("don't show, in any tier, and a small selection's one corner is another", () => {
    const corners = { x: 100, y: 100, w: 120, h: 40 };
    expect(handleSubset(corners, null, null, true, ["ne"])).toEqual(["nw", "se", "sw"]);
    const all = { x: 100, y: 100, w: 360, h: 120 };
    expect(handleSubset(all, null, null, true, ["ne", "se"])).toEqual([
      "nw",
      "n",
      "e",
      "s",
      "sw",
      "w",
    ]);
    const short = { x: 100, y: 100, w: 60, h: 20 };
    const one = handleSubset(short, null, null, true, handlesOver(short, [toggleOn(short)]));
    expect(one).toEqual(["sw"]);
    // A handle being pulled still shows.
    expect(handleSubset(corners, null, "ne", true, ["ne"])).toEqual(["nw", "se", "sw", "ne"]);
  });

  it("where giving way to the hit areas would leave none, give way to the drawn controls only", () => {
    const corners = ["nw", "ne", "se", "sw"] as const;
    // A small one: every corner's target is over a hit area, the bottom
    // two over the drawn buttons too. Its one corner is a top one.
    const tiny = { x: 120, y: 72, w: 42, h: 30 };
    expect(handleSubset(tiny, null, null, true, corners, ["se", "sw"])).toEqual(["ne"]);
    expect(farthestCorner(tiny, null, corners, ["se", "sw", "ne"])).toBe("nw");
    // Nothing clear even of the drawn controls: the tie order, as before.
    expect(farthestCorner(tiny, null, corners, corners)).toBe("se");
    // In the corners tier, the corners off the drawn controls show.
    const mid = { x: 100, y: 100, w: 84, h: 60 };
    expect(handleSubset(mid, null, null, true, corners, ["sw"])).toEqual(["nw", "ne", "se"]);
    // With some handle clear of the hit areas, `over` changes nothing.
    expect(handleSubset(mid, null, null, true, ["se", "sw"], ["sw"])).toEqual(["nw", "ne"]);
  });
});

describe("a finger's rotation knob, over the selection or under it", () => {
  // The same room: 44 to 520. The knob's target is 58 to 14 px over the
  // top edge, or 14 to 58 px under the bottom one.
  const safe = { x: 0, y: 44, w: 800, h: 476 };

  it("stays over it with nothing to measure, and where both fit", () => {
    expect(knobGoesUnder({ x: 100, y: 60, w: 200, h: 160 }, null)).toBe(false);
    expect(knobGoesUnder({ x: 100, y: 200, w: 200, h: 160 }, safe)).toBe(false);
    // Its target just fits under the top bar.
    expect(knobGoesUnder({ x: 100, y: 102, w: 200, h: 160 }, safe)).toBe(false);
  });

  it("goes under one just under the top bar, or half under it", () => {
    expect(knobGoesUnder({ x: 100, y: 101, w: 200, h: 160 }, safe)).toBe(true);
    expect(knobGoesUnder({ x: 100, y: 64, w: 240, h: 40 }, safe)).toBe(true);
    expect(knobGoesUnder({ x: 100, y: 20, w: 200, h: 160 }, safe)).toBe(true);
  });

  it("stays over it when less of it would show under it, over the bottom row", () => {
    // Over: 32 of its 44 px show; under (504 to 548): 16.
    expect(knobGoesUnder({ x: 100, y: 90, w: 200, h: 400 }, safe)).toBe(false);
    // Over: 32; under: all 44 (446 to 490).
    expect(knobGoesUnder({ x: 100, y: 90, w: 200, h: 342 }, safe)).toBe(true);
  });
});

describe("the handles' size", () => {
  const bbox = { x: 100, y: 100, w: 200, h: 160 };
  const camera = { x: 0, y: 0, zoom: 1 };
  function renderHandles(isCoarse: boolean, handles?: readonly ResizeHandle[]) {
    render(
      <SelectionHandles
        bbox={bbox}
        camera={camera}
        showResizeHandles
        handles={handles}
        onHandlePointerDown={vi.fn()}
        onRotateStart={vi.fn()}
        onRotateByDelta={vi.fn()}
        isCoarse={isCoarse}
      />
    );
  }
  afterEach(cleanup);

  it("on touch: a 12 px dot in a 44 px target, centred on its point", () => {
    renderHandles(true);
    expect(handleIds()).toEqual(ALL_HANDLES);
    for (const el of handleEls()) {
      expect(el.style.width).toBe(`${HANDLE_HIT_COARSE}px`);
      expect(el.style.height).toBe(`${HANDLE_HIT_COARSE}px`);
      // The target itself paints nothing.
      expect(el.style.background).toBe("transparent");
      const dot = el.querySelector<HTMLElement>("[data-handle-dot]")!;
      expect(dot.style.width).toBe(`${HANDLE_DOT_COARSE}px`);
      expect(dot.style.height).toBe(`${HANDLE_DOT_COARSE}px`);
    }
    // The bottom-right corner, at (300, 260).
    const se = document.querySelector<HTMLElement>('[data-resize-handle="se"]')!;
    expect(px(se.style.left) + HANDLE_HIT_COARSE / 2).toBe(300);
    expect(px(se.style.top) + HANDLE_HIT_COARSE / 2).toBe(260);
  });

  it("on touch: the rotation knob's 44 px target sits 36 px over the top edge", () => {
    renderHandles(true);
    const k = knob();
    expect(k.style.width).toBe(`${HANDLE_HIT_COARSE}px`);
    expect(k.style.height).toBe(`${HANDLE_HIT_COARSE}px`);
    expect(px(k.style.top) + HANDLE_HIT_COARSE / 2).toBe(100 - ROTATE_OFFSET_COARSE);
    expect(px(k.style.left) + HANDLE_HIT_COARSE / 2).toBe(200);
    // Its target ends where the property bar's room begins.
    expect(100 - px(k.style.top)).toBe(HANDLE_REACH_COARSE.above);
    expect(ROTATE_OFFSET_COARSE).toBe(36);
  });

  it("on touch, under the selection: the knob's target as far out of the bottom edge", () => {
    render(
      <SelectionHandles
        bbox={bbox}
        camera={camera}
        showResizeHandles
        onHandlePointerDown={vi.fn()}
        onRotateStart={vi.fn()}
        isCoarse
        knobUnder
      />
    );
    const k = knob();
    // The bottom edge is at 260.
    expect(px(k.style.top) + HANDLE_HIT_COARSE / 2).toBe(260 + ROTATE_OFFSET_COARSE);
    expect(px(k.style.left) + HANDLE_HIT_COARSE / 2).toBe(200);
    expect(px(k.style.top) + px(k.style.height) - 260).toBe(HANDLE_REACH_COARSE.above);
    // Its tether runs down from the bottom edge to it.
    const tether = Array.from(document.querySelectorAll<HTMLElement>('[aria-hidden="true"]')).find(
      (el) => el.style.width === "1.5px"
    )!;
    expect(px(tether.style.top)).toBe(260);
    expect(px(tether.style.height)).toBe(ROTATE_OFFSET_COARSE);
  });

  it("with a mouse: the 8 px squares and the knob 24 px out, as before", () => {
    renderHandles(false);
    for (const el of handleEls()) {
      expect(el.style.width).toBe("8px");
      expect(el.style.height).toBe("8px");
      expect(el.querySelector("[data-handle-dot]")).toBeNull();
    }
    const k = knob();
    expect(k.style.width).toBe("12px");
    expect(px(k.style.top) + 6).toBe(100 - 24);
    // Its press takes no focus: it goes while it turns them, and focus with it.
    expect(fireEvent.mouseDown(k)).toBe(false);
  });

  it("renders only the handles it's given; the rest are out of reach and out of the Tab order", () => {
    renderHandles(true, CORNER_HANDLES);
    expect(handleIds()).toEqual(["nw", "ne", "se", "sw"]);
    expect(document.querySelector('[data-resize-handle="e"]')).toBeNull();
    // No resize handle is a tab stop; the knob is the one keyboard control.
    for (const el of handleEls()) {
      expect(el).not.toHaveAttribute("tabindex");
      expect(el).toHaveAttribute("aria-hidden", "true");
    }
    expect(Array.from(document.querySelectorAll("[tabindex]"))).toEqual([knob()]);
  });

  it("keeps every target on the handles' layer, inside the board viewport's 1-20", () => {
    renderHandles(true);
    for (const el of [...handleEls(), knob()]) {
      expect(el.style.zIndex).toBe(String(BOARD_Z.handles));
    }
    expect(IN_VIEWPORT_LAYERS).toContain("handles");
    expect(BOARD_Z.handles).toBeGreaterThanOrEqual(1);
    expect(BOARD_Z.handles).toBeLessThanOrEqual(20);
    // The status slot, in the same viewport, is over them.
    expect(BOARD_Z.handles).toBeLessThan(BOARD_Z.statusSlot);
  });
});

/** A board with `objects` on it, at the default camera (a client point is the board point). */
function renderBoard(objects: WhiteboardObject[], extra?: React.ReactNode) {
  useWorkspaceStore.setState({ whiteboardObjects: objects, whiteboardActivityLog: [] });
  const undo = renderHook(() => useUndoAvailability(BOARD));
  render(
    <>
      <WhiteboardCanvas boardId={BOARD} />
      {extra}
    </>
  );
  return { canUndo: () => undo.result.current.canUndo };
}

const select = (...ids: string[]) => act(() => useCanvasStore.getState().setSelection(ids));
const board = () => screen.getByRole("application");
const press = (el: Element, type: string, x: number, y: number, init?: PointerEventInit) =>
  fireEvent(el, pointerAt("pointerdown", type, x, y, init));
const move = (type: string, x: number, y: number, init?: PointerEventInit) =>
  fireEvent(board(), pointerAt("pointermove", type, x, y, init));
const lift = (type: string, x: number, y: number) =>
  fireEvent(board(), pointerAt("pointerup", type, x, y));
const find = (id: string) =>
  (useWorkspaceStore.getState().whiteboardObjects ?? []).find((o) => o.id === id)!;

let restoreLayout: () => void;

beforeEach(() => {
  restoreLayout = stubBoardLayout();
  localStorage.clear();
  vi.mocked(fire).mockClear();
  useBoardChromeStore.setState({
    selectMore: false,
    keepToolLocked: false,
    keepProportions: null,
    boardPointer: null,
    sheet: null,
  });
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
    marquee: null,
    drawing: null,
    presentationFrameIndex: null,
  });
});

afterEach(() => {
  cleanup();
  window.matchMedia = realMatchMedia;
  localStorage.clear();
  document.documentElement.removeAttribute(FORCE_COMPACT_ATTR);
  useBoardChromeStore.setState({ sheet: null, keepProportions: null });
  restoreLayout();
});

describe("on the board, the handles a selection's size on screen gives it", () => {
  it.each([
    ["a mouse", 63, 30, 1, false],
    ["a mouse", 64, 30, 4, false],
    ["a mouse", 119, 30, 4, false],
    ["a mouse", 120, 30, 8, false],
    ["a touch screen", 63, 30, 1, true],
    ["a touch screen", 64, 30, 4, true],
    ["a touch screen", 119, 30, 4, true],
    // 30 px is too short for a finger's edges: its corners.
    ["a touch screen", 120, 30, 4, true],
    ["a touch screen", 120, 88, 8, true],
  ])("with %s, %i x %i px: %i", (_name, w, h, count, coarse) => {
    stubPointer(coarse);
    renderBoard([stickyFixture({ id: "s", boardId: BOARD, x: 300, y: 300, w, h })]);
    select("s");
    expect(handleEls()).toHaveLength(count);
    // The rotation knob stays at every size.
    expect(knob()).toBeInTheDocument();
    if (count === 4) expect(handleIds()).toEqual(CORNER_HANDLES);
  });

  it("counts the zoom: a 200 px sticky at a quarter is 50 px on screen", () => {
    renderBoard([stickyFixture({ id: "s", boardId: BOARD, x: 300, y: 300, w: 200, h: 160 })]);
    select("s");
    expect(handleEls()).toHaveLength(8);
    act(() => useCanvasStore.getState().setCamera({ x: 0, y: 0, zoom: 0.25 }));
    expect(handleEls()).toHaveLength(1);
    act(() => useCanvasStore.getState().setCamera({ x: 0, y: 0, zoom: 0.5 }));
    expect(handleEls()).toHaveLength(4);
  });

  it("shows none while a tool other than Select is armed", () => {
    renderBoard([stickyFixture({ id: "s", boardId: BOARD, x: 300, y: 300 })]);
    select("s");
    expect(handleEls()).toHaveLength(8);
    for (const tool of ["sticky", "freehand", "connector"] as const) {
      act(() => useCanvasStore.setState({ tool }));
      expect(handleEls()).toHaveLength(0);
      expect(screen.queryByRole("slider", { name: "Rotate selection" })).toBeNull();
    }
    act(() => useCanvasStore.setState({ tool: "select" }));
    expect(handleEls()).toHaveLength(8);
  });
});

/** A handle's or the knob's target, from its style (screen px). */
function targetBox(el: HTMLElement) {
  const left = px(el.style.left);
  const top = px(el.style.top);
  return { left, top, right: left + px(el.style.width), bottom: top + px(el.style.height) };
}

/**
 * The handle or knob a press at (x, y) lands on, if any: they share one
 * layer, so the last in the DOM whose target holds the point (the knob
 * comes after the handles).
 */
function targetAt(x: number, y: number): HTMLElement | null {
  let hit: HTMLElement | null = null;
  for (const el of [...handleEls(), knob()]) {
    const b = targetBox(el);
    if (x >= b.left && x < b.right && y >= b.top && y < b.bottom) hit = el;
  }
  return hit;
}

describe("a finger's targets on a short selection", () => {
  const text = textFixture({ id: "t", boardId: BOARD, x: 200, y: 200, w: 240, h: 40 });

  it.each([
    ["a 240 x 40 text", text, 1, CORNER_HANDLES],
    ["the same text at half zoom, 120 x 20", text, 0.5, ["e", "w"]],
    [
      "a 30 x 200 sticky at half zoom",
      stickyFixture({ id: "s", boardId: BOARD, x: 200, y: 200, w: 30, h: 200 }),
      0.5,
      ["n", "s"],
    ],
    [
      "a 200 x 100 sticky",
      stickyFixture({ id: "s", boardId: BOARD, x: 200, y: 200, w: 200, h: 100 }),
      1,
      ALL_HANDLES,
    ],
  ] as const)(
    "%s: each dot takes its own handle's press, and its middle is the object's",
    (_name, obj, zoom, ids) => {
      stubPointer(true);
      renderBoard([obj]);
      act(() => useCanvasStore.getState().setCamera({ x: 0, y: 0, zoom }));
      select(obj.id);
      expect(handleIds()).toEqual(ids);
      for (const el of handleEls()) {
        const b = targetBox(el);
        expect(targetAt((b.left + b.right) / 2, (b.top + b.bottom) / 2)).toBe(el);
      }
      expect(targetAt((obj.x + obj.w / 2) * zoom, (obj.y + obj.h / 2) * zoom)).toBeNull();
    }
  );

  it("lets a finger drag a 240 x 40 text by its middle, not resize it", () => {
    stubPointer(true);
    renderBoard([text]);
    select("t");
    // Whatever is on top at the text's middle takes the press.
    const at = targetAt(320, 220) ?? document.querySelector('[data-canvas-object-id="t"]')!;
    press(at, "touch", 320, 220);
    move("touch", 330, 220);
    move("touch", 360, 250);
    lift("touch", 360, 250);
    expect(find("t")).toMatchObject({ x: 240, y: 230, w: 240, h: 40 });
  });

  it("leaves a mouse's eight 8 px squares on the same text", () => {
    renderBoard([text]);
    select("t");
    expect(handleIds()).toEqual(ALL_HANDLES);
  });
});

/**
 * Chrome over the board: a 44 px top bar and an 80 px bottom row, with
 * their boxes on screen; everything else fills the 800 x 600 board.
 */
function stubChrome() {
  const boxes: Record<string, [number, number, number, number]> = {
    top: [0, 0, 800, 44],
    bottom: [0, 520, 800, 600],
  };
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
    this: HTMLElement
  ) {
    const edge = this.getAttribute("data-board-chrome");
    const [left, top, right, bottom] = edge ? (boxes[edge] ?? [0, 0, 0, 0]) : [0, 0, 800, 600];
    return {
      x: left,
      y: top,
      left,
      top,
      right,
      bottom,
      width: right - left,
      height: bottom - top,
      toJSON: () => ({}),
    } as DOMRect;
  });
  return (
    <>
      <div data-board-chrome="top" />
      <div data-board-chrome="bottom" />
    </>
  );
}

describe("a tiny selection's one corner on the board", () => {
  it.each([
    ["a mouse", false],
    ["a touch screen", true],
  ])("is the one farthest from the chrome, with %s", (_name, coarse) => {
    stubPointer(coarse);
    const chrome = stubChrome();
    renderBoard(
      [
        stickyFixture({ id: "mid", boardId: BOARD, x: 380, y: 270, w: 40, h: 40 }),
        stickyFixture({ id: "right", boardId: BOARD, x: 740, y: 280, w: 40, h: 40 }),
      ],
      chrome
    );
    // Over the board's middle (300), so with nothing over its edges the
    // bottom corner; but under the middle of the room the chrome leaves
    // (282): a top corner. Counted on a desktop's board too.
    select("mid");
    expect(handleIds()).toEqual(["ne"]);
    // By the right edge: a left corner (the bottom one, on the tie).
    select("right");
    expect(handleIds()).toEqual(["sw"]);
  });

  it("keeps off a timer's buttons zoomed far out, where their hit areas reach every corner", () => {
    stubPointer(true);
    const chrome = stubChrome();
    renderBoard(
      [timerFixture({ id: "tm", boardId: BOARD, x: 1000, y: 500, w: 140, h: 100, label: "Timer" })],
      chrome
    );
    // 42 x 30 on screen at (300, 150): one corner, and above the room's
    // middle, so the bottom ones lie deepest (bottom-right on the tie).
    // But they lie over the buttons themselves, drawn on the bottom edge.
    const zoom = 0.3;
    act(() => useCanvasStore.getState().setCamera({ x: 0, y: 0, zoom }));
    select("tm");
    expect(handleIds()).toEqual(["ne"]);
    // Start's and Reset's middles: the label (13 px at line height 1.6) and
    // the time (36 px at 1.1) over the 26 px row, 4 px under them, all
    // centred.
    const rowMid = 500 + 50 + (13 * 1.6 + 2 + 36 * 1.1 + 4 + 26) / 2 - 13;
    for (const x of [1000 + 55, 1000 + 85]) {
      const [sx, sy] = [x * zoom, rowMid * zoom];
      for (const el of handleEls()) {
        const [left, top] = [px(el.style.left), px(el.style.top)];
        const inside =
          sx >= left &&
          sx < left + px(el.style.width) &&
          sy >= top &&
          sy < top + px(el.style.height);
        expect(inside).toBe(false);
      }
    }
  });

  it("keeps its corner while it's dragged, and picks again where it lands", () => {
    stubPointer(true);
    const chrome = stubChrome();
    renderBoard([stickyFixture({ id: "s", boardId: BOARD, x: 100, y: 470, w: 40, h: 40 })], chrome);
    select("s");
    expect(handleIds()).toEqual(["ne"]);
    const sticky = document.querySelector('[data-canvas-object-kind="sticky"]')!;
    press(sticky, "touch", 120, 490);
    move("touch", 400, 400);
    move("touch", 760, 300);
    expect(find("s")).toMatchObject({ x: 740, y: 280 });
    expect(handleIds()).toEqual(["ne"]);
    lift("touch", 760, 300);
    expect(handleIds()).toEqual(["sw"]);
  });

  it("stays the handle being pulled, as the selection shrinks past it", () => {
    stubPointer(true);
    renderBoard([stickyFixture({ id: "s", boardId: BOARD, x: 300, y: 200, w: 130, h: 130 })]);
    select("s");
    expect(handleIds()).toEqual(ALL_HANDLES);
    // Its right edge, pulled in to 80 px wide: too narrow for a finger's
    // edges, but the one under the finger stays.
    press(document.querySelector('[data-resize-handle="e"]')!, "touch", 430, 265);
    move("touch", 420, 265);
    move("touch", 380, 265);
    expect(find("s")).toMatchObject({ w: 80, h: 130 });
    expect(handleIds()).toEqual(["nw", "ne", "e", "se", "sw"]);
    lift("touch", 380, 265);
    expect(handleIds()).toEqual(CORNER_HANDLES);
  });

  it("stays the corner being pulled when it isn't the one a tiny selection shows", () => {
    stubPointer(true);
    // Near the board's top-left corner its bottom-right is the deepest, so
    // that's the one shown; a resize pulling another keeps it instead.
    renderBoard([stickyFixture({ id: "s", boardId: BOARD, x: 100, y: 100, w: 40, h: 40 })]);
    select("s");
    expect(handleIds()).toEqual(["se"]);
    act(() =>
      useCanvasStore.getState().setResize({
        handle: "nw",
        startWorld: { x: 100, y: 100 },
        initialRect: { x: 100, y: 100, w: 40, h: 40 },
        objectId: "s",
      })
    );
    expect(handleIds()).toEqual(["nw"]);
    act(() => useCanvasStore.getState().setResize(null));
    expect(handleIds()).toEqual(["se"]);
  });
});

describe("a tiny selection's one corner, as a sheet slides in", () => {
  // jsdom has no Web Animations: the Style peek's motion-safe slide-in,
  // given by hand. Its box is read with the slide's transform.
  type Anims = { getAnimations?: () => unknown[] };
  const proto = Element.prototype as unknown as Anims;
  const previous = proto.getAnimations;
  let frames: ReturnType<typeof stubFrames>;
  let sliding: boolean;
  let finish: () => void;
  beforeEach(() => {
    frames = stubFrames();
    sliding = true;
    const finished = new Promise<void>((resolve) => {
      finish = () => {
        sliding = false;
        resolve();
      };
    });
    proto.getAnimations = function (this: Element) {
      if (!sliding || this.getAttribute("role") !== "dialog") return [];
      return [
        {
          playState: "running",
          finished,
          effect: { getComputedTiming: () => ({ endTime: 150 }) },
        },
      ];
    };
  });
  afterEach(() => {
    frames.restore();
    if (previous) proto.getAnimations = previous;
    else delete proto.getAnimations;
  });

  it("is picked where the Style peek settles, not where it is mid-slide", async () => {
    stubPointer(true);
    localStorage.setItem(FORCE_COMPACT_STORAGE_KEY, "1");
    // A 44 px top bar; the peek 10 px onto the board at its first frame,
    // over the board's bottom 200 px once it has slid in.
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
      this: HTMLElement
    ) {
      const [left, top, right, bottom] =
        this.getAttribute("role") === "dialog"
          ? sliding
            ? [0, 590, 800, 790]
            : [0, 400, 800, 600]
          : this.getAttribute("data-board-chrome") === "top"
            ? [0, 0, 800, 44]
            : this.hasAttribute("data-board-chrome")
              ? [0, 0, 0, 0]
              : [0, 0, 800, 600];
      return {
        x: left,
        y: top,
        left,
        top,
        right,
        bottom,
        width: right - left,
        height: bottom - top,
        toJSON: () => ({}),
      } as DOMRect;
    });
    useWorkspaceStore.setState({
      whiteboardObjects: [stickyFixture({ id: "s", boardId: BOARD, x: 380, y: 260, w: 40, h: 40 })],
    });
    render(
      <BoardPortalHost>
        <WhiteboardCanvas boardId={BOARD} />
        <div data-board-chrome="top" />
      </BoardPortalHost>
    );
    select("s");
    // Over the board's middle, lower than the room's: the bottom corner.
    expect(handleIds()).toEqual(["se"]);
    act(() => useBoardChromeStore.getState().openSheet("style"));
    act(() => frames.run(2));
    // Mid-slide the peek covers next to nothing yet.
    expect(handleIds()).toEqual(["se"]);
    await act(async () => {
      finish();
      await Promise.resolve();
      await Promise.resolve();
    });
    // Settled 100 px under the sticky: a top corner, clear of it.
    expect(handleIds()).toEqual(["ne"]);
  });
});

/** A 44 px top bar over the 800 x 600 board, and no other chrome. */
function stubTopBar() {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
    this: HTMLElement
  ) {
    const edge = this.getAttribute("data-board-chrome");
    const [left, top, right, bottom] =
      edge === "top" ? [0, 0, 800, 44] : edge ? [0, 0, 0, 0] : [0, 0, 800, 600];
    return {
      x: left,
      y: top,
      left,
      top,
      right,
      bottom,
      width: right - left,
      height: bottom - top,
      toJSON: () => ({}),
    } as DOMRect;
  });
  return <div data-board-chrome="top" />;
}

describe("a finger's rotation knob by the top bar", () => {
  let frames: ReturnType<typeof stubFrames>;
  beforeEach(() => {
    frames = stubFrames();
  });
  afterEach(() => frames.restore());

  const camera = () => useCanvasStore.getState().camera;
  /** The knob's target's top, from its centre: over the top edge or under the bottom. */
  const knobTop = () => px(knob().style.top);
  // A sticky 38 px under the bar: its knob's target over it (58 px out)
  // would start under the bar, under it (250 + 14 to 250 + 58) fits.
  const nearBar = () => stickyFixture({ id: "s", boardId: BOARD, x: 100, y: 90, w: 200, h: 160 });

  it("goes under a selection on a compact board, and the board stays where it is", () => {
    stubPointer(true);
    localStorage.setItem(FORCE_COMPACT_STORAGE_KEY, "1");
    renderBoard([nearBar()], stubTopBar());
    select("s");
    expect(knobTop()).toBe(250 + ROTATE_OFFSET_COARSE - HANDLE_HIT_COARSE / 2);
    expect(camera()).toEqual({ x: 0, y: 0, zoom: 1 });
    // A finger turns it from there.
    const k = knob();
    press(k, "touch", 200, 286);
    move("touch", 120, 330);
    move("touch", 100, 250);
    lift("touch", 100, 250);
    expect(find("s").rotation).not.toBe(0);
  });

  it("stays over a selection with room for it under the bar", () => {
    stubPointer(true);
    localStorage.setItem(FORCE_COMPACT_STORAGE_KEY, "1");
    renderBoard(
      [stickyFixture({ id: "s", boardId: BOARD, x: 100, y: 200, w: 200, h: 160 })],
      stubTopBar()
    );
    select("s");
    expect(knobTop()).toBe(200 - HANDLE_REACH_COARSE.above);
  });

  it("stays on its side while the selection is dragged, and picks again where it lands", () => {
    stubPointer(true);
    localStorage.setItem(FORCE_COMPACT_STORAGE_KEY, "1");
    renderBoard(
      [stickyFixture({ id: "s", boardId: BOARD, x: 100, y: 300, w: 200, h: 160 })],
      stubTopBar()
    );
    select("s");
    expect(knobTop()).toBe(300 - HANDLE_REACH_COARSE.above);
    press(document.querySelector('[data-canvas-object-id="s"]')!, "touch", 200, 380);
    move("touch", 200, 370);
    move("touch", 200, 170);
    expect(find("s")).toMatchObject({ x: 100, y: 90 });
    // Still over it, 32 px from the board's top.
    expect(knobTop()).toBe(90 - HANDLE_REACH_COARSE.above);
    lift("touch", 200, 170);
    expect(knobTop()).toBe(250 + ROTATE_OFFSET_COARSE - HANDLE_HIT_COARSE / 2);
  });

  it.each([
    ["a mouse", false, true, false],
    ["a tablet's finger, off a compact board", true, false, false],
    ["a viewer's finger, by the property bar it keeps", true, true, true],
  ])("stays over the selection for %s", (_name, coarse, compact, readOnly) => {
    stubPointer(coarse);
    if (compact) localStorage.setItem(FORCE_COMPACT_STORAGE_KEY, "1");
    const chrome = stubTopBar();
    useWorkspaceStore.setState({ whiteboardObjects: [nearBar()], whiteboardActivityLog: [] });
    render(
      <>
        <WhiteboardCanvas boardId={BOARD} readOnly={readOnly} />
        {chrome}
      </>
    );
    select("s");
    const offset = coarse ? HANDLE_REACH_COARSE.above : 24 + 6;
    expect(knobTop()).toBe(90 - offset);
  });
});

describe("a sticky's + buttons, outside the handles' reach", () => {
  const box = { x: 100, y: 100, w: 200, h: 160 };
  const quickAdd = () => Array.from(document.querySelectorAll<HTMLElement>("[data-quick-add]"));
  /** Whether two boxes share any of their area. */
  const meet = (
    a: { x: number; y: number; w: number; h: number },
    b: { x: number; y: number; w: number; h: number }
  ) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

  it("a finger's: one 44 px + below, past the 44 px handle targets and the knob under it", () => {
    const [plus] = quickAddButtons(box, { coarse: true });
    expect(plus).toMatchObject({ dir: "below", size: QUICK_ADD_COARSE });
    expect(plus.y).toBeGreaterThanOrEqual(box.y + box.h + HANDLE_REACH_COARSE.below);
    for (const id of ALL_HANDLES) {
      const p = handlePoint(box, id);
      const target = {
        x: p.x - HANDLE_HIT_COARSE / 2,
        y: p.y - HANDLE_HIT_COARSE / 2,
        w: HANDLE_HIT_COARSE,
        h: HANDLE_HIT_COARSE,
      };
      expect(meet({ x: plus.x, y: plus.y, w: plus.size, h: plus.size }, target)).toBe(false);
    }
    // The knob under the selection reaches HANDLE_REACH_COARSE.above out of it.
    const [under] = quickAddButtons(box, { coarse: true, knobUnder: true });
    expect(under.y).toBeGreaterThanOrEqual(box.y + box.h + HANDLE_REACH_COARSE.above);
    // And under the property bar when it has come down there.
    const [pastBar] = quickAddButtons(box, {
      coarse: true,
      barBelow: { top: 270, bottom: 330 },
    });
    expect(pastBar.y).toBeGreaterThanOrEqual(330);
  });

  it("a mouse's: three 20 px +, right, below and left, clear of the 8 px squares", () => {
    const buttons = quickAddButtons(box, { coarse: false });
    expect(buttons.map((b) => b.dir)).toEqual(["right", "below", "left"]);
    for (const b of buttons) {
      expect(b.size).toBe(QUICK_ADD_FINE);
      for (const id of ALL_HANDLES) {
        const p = handlePoint(box, id);
        expect(
          meet({ x: b.x, y: b.y, w: b.size, h: b.size }, { x: p.x - 4, y: p.y - 4, w: 8, h: 8 })
        ).toBe(false);
        // Both under 24 px: their centres 24 px apart or more (WCAG 2.5.8).
        const centre = { x: b.x + b.size / 2, y: b.y + b.size / 2 };
        expect(Math.hypot(centre.x - p.x, centre.y - p.y)).toBeGreaterThanOrEqual(24);
      }
    }
  });

  it("on the board: a finger's one + under a sticky, on the handles' layer, none for a text", () => {
    stubPointer(true);
    renderBoard([
      stickyFixture({ id: "s", boardId: BOARD, x: 100, y: 200, w: 200, h: 160 }),
      textFixture({ id: "t", boardId: BOARD, x: 400, y: 200 }),
    ]);
    select("s");
    const [plus] = quickAdd();
    expect(quickAdd()).toHaveLength(1);
    expect(plus).toHaveAttribute("aria-label", "Add sticky below");
    expect(px(plus.style.width)).toBe(QUICK_ADD_COARSE);
    expect(px(plus.style.top)).toBeGreaterThanOrEqual(360 + HANDLE_REACH_COARSE.below);
    expect(plus.style.zIndex).toBe(String(BOARD_Z.handles));
    select("t");
    expect(quickAdd()).toHaveLength(0);
  });

  it("hides while the sticky is dragged", () => {
    renderBoard([stickyFixture({ id: "s", boardId: BOARD, x: 100, y: 200, w: 200, h: 160 })]);
    select("s");
    expect(quickAdd()).toHaveLength(3);
    press(document.querySelector('[data-canvas-object-id="s"]')!, "mouse", 200, 280);
    move("mouse", 210, 290);
    move("mouse", 260, 330);
    expect(quickAdd()).toHaveLength(0);
    lift("mouse", 260, 330);
    expect(quickAdd()).toHaveLength(3);
  });
});

describe("a finger's tap reveal, and the knob", () => {
  let frames: ReturnType<typeof stubFrames>;
  beforeEach(() => {
    frames = stubFrames();
    localStorage.setItem(FORCE_COMPACT_STORAGE_KEY, "1");
    stubPointer(true);
  });
  afterEach(() => frames.restore());

  /** A finger's tap on sticky `s` at (x, y), and the reveal a frame later. */
  function tapSticky(x: number, y: number) {
    press(document.querySelector('[data-canvas-object-id="s"]')!, "touch", x, y);
    lift("touch", x, y);
    act(() => frames.run(2));
  }
  const camera = () => useCanvasStore.getState().camera;

  it("leaves a selection in view just under the top bar where it is, its knob under it", () => {
    // In view, 38 px under the bar: its knob's target over it (58 px out)
    // would start under the bar.
    renderBoard(
      [stickyFixture({ id: "s", boardId: BOARD, x: 100, y: 90, w: 200, h: 160 })],
      stubTopBar()
    );
    tapSticky(200, 170);
    expect(useCanvasStore.getState().selection).toEqual(["s"]);
    expect(camera()).toEqual({ x: 0, y: 0, zoom: 1 });
    expect(px(knob().style.top)).toBe(250 + ROTATE_OFFSET_COARSE - HANDLE_HIT_COARSE / 2);
  });

  it("brings one half under the bar just into view, no further, its knob under it", () => {
    renderBoard(
      [stickyFixture({ id: "s", boardId: BOARD, x: 100, y: 20, w: 200, h: 160 })],
      stubTopBar()
    );
    tapSticky(200, 100);
    // Its top at the room's: the bar's 44 + 8.
    expect(camera()).toEqual({ x: 0, y: 20 - 52, zoom: 1 });
    expect(px(knob().style.top)).toBe(52 + 160 + ROTATE_OFFSET_COARSE - HANDLE_HIT_COARSE / 2);
  });

  it("leaves a text in view 20 px under the top bar where it is, so a double-tap edits it", () => {
    renderBoard(
      [textFixture({ id: "t", boardId: BOARD, x: 60, y: 64, w: 240, h: 40 })],
      stubTopBar()
    );
    const text = document.querySelector('[data-canvas-object-id="t"]')!;
    // Two taps at one point, the reveal's frame between them; the second
    // lands on whatever is on top there by then.
    for (let i = 0; i < 2; i++) {
      const at = i === 0 ? text : (targetAt(180, 84) ?? text);
      fireEvent(at, pointerAt("pointerdown", "touch", 180, 84));
      fireEvent(at, pointerAt("pointerup", "touch", 180, 84));
      act(() => frames.run(2));
    }
    expect(useCanvasStore.getState().editingObjectId).toBe("t");
    expect(useCanvasStore.getState().selection).toEqual(["t"]);
    expect(camera()).toEqual({ x: 0, y: 0, zoom: 1 });
  });
});

describe("the targets and the board's chrome", () => {
  /** The page's compact bottom row, as canvas-client lays it out. */
  function Row() {
    const styleOpen = useBoardChromeStore((s) => s.sheet === "style");
    return (
      <BoardBottomRow hidden={styleOpen}>
        <BottomRowBar role="editor" />
      </BoardBottomRow>
    );
  }

  it("stay inside the isolated viewport, under the selection bar and the status slot", () => {
    stubPointer(true);
    localStorage.setItem(FORCE_COMPACT_STORAGE_KEY, "1");
    useWorkspaceStore.setState({
      whiteboardObjects: [stickyFixture({ id: "s", boardId: BOARD, x: 300, y: 450 })],
    });
    render(
      <BoardPortalHost>
        <WhiteboardCanvas boardId={BOARD} />
        <Row />
      </BoardPortalHost>
    );
    select("s");
    // Something for the status slot to say.
    act(() => useCanvasStore.setState({ tagFilter: ["risk"] }));
    const viewport = board();
    expect(viewport).toHaveClass("isolate");
    const targets = [...handleEls(), knob()];
    expect(targets.length).toBeGreaterThan(1);
    for (const el of targets) {
      expect(viewport.contains(el)).toBe(true);
      expect(Number(el.style.zIndex)).toBe(BOARD_Z.handles);
    }
    // The selection bar is stage chrome, outside the viewport, so nothing
    // in it can paint over the bar whatever its z.
    const bar = screen.getByRole("toolbar", { name: "Selection" });
    expect(viewport.contains(bar)).toBe(false);
    // The status slot is in the viewport, a layer over the handles.
    const slot = screen.getByTestId("board-status-slot");
    expect(viewport.contains(slot)).toBe(true);
    expect(Number(slot.style.zIndex)).toBeGreaterThan(BOARD_Z.handles);
  });
});

describe("a resize by a finger, with the touch targets", () => {
  const FINGER_2 = { pointerId: 2, isPrimary: false };

  it("waits for the slop, and a second finger takes it back", () => {
    stubPointer(true);
    const s1 = stickyFixture({ id: "s1", boardId: BOARD, x: 100, y: 100, w: 200, h: 160 });
    const { canUndo } = renderBoard([s1]);
    select("s1");
    // The bottom-right corner's 44 px target, at (300, 260).
    const se = document.querySelector('[data-resize-handle="se"]')!;
    press(se, "touch", 300, 260);
    move("touch", 306, 260);
    expect(find("s1")).toMatchObject({ w: 200, h: 160 });
    expect(canUndo()).toBe(false);
    move("touch", 360, 300);
    expect(find("s1")).toMatchObject({ w: 260, h: 200 });
    expect(canUndo()).toBe(true);
    // The second finger lands: back as it was, its undo step dropped.
    fireEvent(board(), pointerAt("pointerdown", "touch", 500, 400, FINGER_2));
    fireEvent(board(), pointerAt("pointermove", "touch", 520, 420, FINGER_2));
    fireEvent(board(), pointerAt("pointerup", "touch", 520, 420, FINGER_2));
    lift("touch", 360, 300);
    expect(find("s1")).toMatchObject({ x: 100, y: 100, w: 200, h: 160 });
    expect(canUndo()).toBe(false);
  });
});

describe("a turned object's handles", () => {
  it("turn with it, and pull along its own sides, the far side staying put", () => {
    stubPointer(true);
    // 200 x 100 about (200, 150), turned a quarter: 100 across, 200 down.
    const turned = stickyFixture({ id: "s1", boardId: BOARD, x: 100, y: 100, w: 200, h: 100 });
    renderBoard([{ ...turned, rotation: 90 } as WhiteboardObject]);
    select("s1");
    expect(document.querySelector("[data-selection-turned]")).not.toBeNull();
    // Its right side is at the bottom, (200, 250): 60 px down is 60 wider.
    press(document.querySelector('[data-resize-handle="e"]')!, "touch", 200, 250);
    move("touch", 200, 280);
    move("touch", 200, 310);
    lift("touch", 200, 310);
    const o = find("s1");
    expect(o).toMatchObject({ w: 260, h: 100, rotation: 90 });
    // The left side, at the top: where it was, (200, 50).
    expect(o.x + o.w / 2).toBeCloseTo(200);
    expect(o.y + o.h / 2 - o.w / 2).toBeCloseTo(50);
  });
});

describe("a thin line's corner", () => {
  it("lengthens two arrows, 90 x 8 together, without tilting them, with a mouse", () => {
    // Under 120 px on screen: its four corners, no edges to pull. (One
    // arrow alone has its two ends instead: reliable-basics.test.)
    renderBoard([
      lineFixture("arrow", { id: "a", boardId: BOARD, x: 100, y: 100, w: 45, h: 8 }),
      lineFixture("arrow", { id: "b", boardId: BOARD, x: 145, y: 100, w: 45, h: 8 }),
    ]);
    act(() => useCanvasStore.getState().setSelection(["a", "b"]));
    expect(handleIds()).toEqual(CORNER_HANDLES);
    press(document.querySelector('[data-resize-handle="se"]')!, "mouse", 190, 108);
    move("mouse", 215, 108);
    move("mouse", 240, 108);
    lift("mouse", 240, 108);
    expect(find("a")).toMatchObject({ x: 100, y: 100, w: 70, h: 8 });
    expect(find("b")).toMatchObject({ x: 170, y: 100, w: 70, h: 8 });
  });

  const inkBox = (o: WhiteboardObject) => {
    const { points } = o as WhiteboardFreehand;
    const xs = points.filter((_, i) => i % 2 === 0);
    const ys = points.filter((_, i) => i % 2 === 1);
    return {
      x: [Math.min(...xs), Math.max(...xs)],
      y: [Math.min(...ys), Math.max(...ys)],
    };
  };
  /** Pulls `handle` from (x, y) to the right by 60, a few px at a time. */
  function pullRight(handle: string, x: number, y: number) {
    press(document.querySelector(`[data-resize-handle="${handle}"]`)!, "mouse", x, y);
    for (const by of [10, 25, 40, 60]) move("mouse", x + by, y);
    lift("mouse", x + 60, y);
  }

  it("lengthens a pen's wobbly underline without making it taller", () => {
    const ink = freehandFixture({ id: "ink", boardId: BOARD, x: 100, y: 100, w: 180, h: 2 });
    renderBoard([{ ...ink, points: [100, 100, 160, 102, 220, 100, 280, 101] }]);
    select("ink");
    pullRight("se", 280, 102);
    expect(find("ink")).toMatchObject({ x: 100, y: 100, w: 240, h: 2 });
    expect(inkBox(find("ink"))).toEqual({ x: [100, 340], y: [100, 102] });
  });

  it("stretches a stroke held straight all the way to the handle, and keeps it level", () => {
    const ink = freehandFixture({ id: "ink", boardId: BOARD, x: 100, y: 100, w: 180, h: 0 });
    const points = [100, 100, 190, 100, 280, 100];
    renderBoard([{ ...ink, points }]);
    select("ink");
    pullRight("se", 280, 100);
    expect(find("ink")).toMatchObject({ x: 100, y: 100, w: 240, h: 0 });
    const box = inkBox(find("ink"));
    expect(box.x[1]).toBeCloseTo(340);
    expect(box.y).toEqual([100, 100]);

    // Pulled up by a top corner, it has no height to give and stays put.
    act(() => useWorkspaceStore.setState({ whiteboardObjects: [{ ...ink, points }] }));
    press(document.querySelector('[data-resize-handle="ne"]')!, "mouse", 280, 100);
    move("mouse", 300, 60);
    move("mouse", 340, 40);
    lift("mouse", 340, 40);
    expect(find("ink")).toMatchObject({ x: 100, y: 100, w: 240, h: 0 });
    expect(inkBox(find("ink")).y).toEqual([100, 100]);
  });

  it("still keeps a sticky's side from shrinking under 20", () => {
    renderBoard([stickyFixture({ id: "s", boardId: BOARD, x: 100, y: 100, w: 200, h: 160 })]);
    select("s");
    press(document.querySelector('[data-resize-handle="se"]')!, "mouse", 300, 260);
    move("mouse", 0, 0);
    lift("mouse", 0, 0);
    expect(find("s")).toMatchObject({ w: 20, h: 20 });
  });
});

describe("keeping a photo's shape", () => {
  it("decides from Shift, the switch on a compact board, and else a finger's photo or embed", () => {
    const photo = [{ type: "image" as const }];
    const video = [{ type: "embed" as const }];
    const sticky = [{ type: "sticky" as const }];
    const base = { shiftKey: false, choice: null, compact: false };
    expect(keepsProportions({ ...base, pointerType: "touch", objects: photo })).toBe(true);
    expect(keepsProportions({ ...base, pointerType: "touch", objects: video })).toBe(true);
    // A pen as a mouse: the default is a finger's.
    expect(keepsProportions({ ...base, pointerType: "pen", objects: photo })).toBe(false);
    expect(keepsProportions({ ...base, pointerType: "touch", objects: sticky })).toBe(false);
    // A photo among stickies keeps it: the union scales evenly.
    expect(
      keepsProportions({ ...base, pointerType: "touch", objects: [...sticky, ...photo] })
    ).toBe(true);
    // The mouse as before: only Shift.
    expect(keepsProportions({ ...base, pointerType: "mouse", objects: photo })).toBe(false);
    expect(
      keepsProportions({ ...base, shiftKey: true, pointerType: "mouse", objects: sticky })
    ).toBe(true);
    // The switch, once used, on a compact board: off is off, even for a photo.
    const compact = { ...base, compact: true };
    expect(
      keepsProportions({ ...compact, choice: false, pointerType: "touch", objects: photo })
    ).toBe(false);
    expect(
      keepsProportions({ ...compact, choice: true, pointerType: "mouse", objects: sticky })
    ).toBe(true);
    // Off a compact board the switch counts for nothing.
    expect(keepsProportions({ ...base, choice: false, pointerType: "touch", objects: photo })).toBe(
      true
    );
    // Shift wins over an off switch.
    expect(
      keepsProportions({
        ...compact,
        choice: false,
        shiftKey: true,
        pointerType: "touch",
        objects: sticky,
      })
    ).toBe(true);
  });

  it("shows the More sheet's switch as a finger's resize would go, until it's used", () => {
    // `touch`: the pointer working the board is a finger.
    expect(keepProportionsShown(null, [{ type: "image" }], true)).toBe(true);
    expect(keepProportionsShown(null, [{ type: "image" }], false)).toBe(false);
    expect(keepProportionsShown(null, [{ type: "sticky" }], true)).toBe(false);
    expect(keepProportionsShown(false, [{ type: "image" }], true)).toBe(false);
    expect(keepProportionsShown(true, [{ type: "sticky" }], false)).toBe(true);
  });

  const photo = imageFixture({ id: "p", boardId: BOARD, x: 100, y: 100, w: 200, h: 160 });
  /** The bottom-right corner, at (300, 260), pulled out 100 px and down 10. */
  function pullCorner(type: string, init?: PointerEventInit) {
    press(document.querySelector('[data-resize-handle="se"]')!, type, 300, 260, init);
    move(type, 350, 265, init);
    move(type, 400, 270, init);
    lift(type, 400, 270);
  }
  const size = (id: string) => ({ w: find(id).w, h: find(id).h });

  it("a finger keeps a photo's shape on a tablet, and a pen stretches it as before", () => {
    stubPointer(true);
    renderBoard([photo]);
    select("p");
    pullCorner("touch");
    expect(size("p")).toEqual({ w: 300, h: 240 });
    act(() => useWorkspaceStore.setState({ whiteboardObjects: [photo] }));
    pullCorner("pen");
    expect(size("p")).toEqual({ w: 300, h: 170 });
  });

  it("a finger keeps an embed's shape too, and stretches a sticky", () => {
    stubPointer(true);
    const video = embedFixture({ id: "v", boardId: BOARD, x: 100, y: 100, w: 200, h: 160 });
    renderBoard([video]);
    select("v");
    pullCorner("touch");
    expect(size("v")).toEqual({ w: 300, h: 240 });
    cleanup();
    renderBoard([stickyFixture({ id: "s", boardId: BOARD, x: 100, y: 100, w: 200, h: 160 })]);
    select("s");
    pullCorner("touch");
    expect(size("s")).toEqual({ w: 300, h: 170 });
  });

  it("a mouse stretches a photo unless Shift is held, as before", () => {
    renderBoard([photo]);
    select("p");
    pullCorner("mouse");
    expect(size("p")).toEqual({ w: 300, h: 170 });
    act(() => useWorkspaceStore.setState({ whiteboardObjects: [photo] }));
    pullCorner("mouse", { shiftKey: true });
    expect(size("p")).toEqual({ w: 300, h: 240 });
  });

  it("on a compact board, the switch turned off lets a finger stretch a photo", () => {
    stubPointer(true);
    localStorage.setItem(FORCE_COMPACT_STORAGE_KEY, "1");
    renderBoard([photo]);
    select("p");
    act(() => useBoardChromeStore.getState().setKeepProportions(false));
    pullCorner("touch");
    expect(size("p")).toEqual({ w: 300, h: 170 });
    // Untouched (null), the photo keeps its shape there too.
    act(() => {
      useBoardChromeStore.getState().setKeepProportions(null);
      useWorkspaceStore.setState({ whiteboardObjects: [photo] });
    });
    pullCorner("touch");
    expect(size("p")).toEqual({ w: 300, h: 240 });
  });
});

describe("turning by a finger or a pen", () => {
  // The sticky's centre is (200, 180); the knob is pressed straight above it.
  const s1 = stickyFixture({ id: "s1", boardId: BOARD, x: 100, y: 100, w: 200, h: 160 });
  /** The pointer `turn` degrees round from straight above the centre, 100 px out. */
  const at = (turn: number) => {
    const rad = ((turn - 90) * Math.PI) / 180;
    return [200 + 100 * Math.cos(rad), 180 + 100 * Math.sin(rad)] as const;
  };
  const ticks = () => vi.mocked(fire).mock.calls.filter(([name]) => name === "tick").length;
  const rotation = (id = "s1") => find(id).rotation ?? 0;

  function turn(type: string, angles: number[], init?: PointerEventInit) {
    press(knob(), type, 200, 80, init);
    const seen: number[] = [];
    for (const a of angles) {
      move(type, ...at(a), init);
      seen.push(Math.round(rotation() * 100) / 100);
    }
    lift(type, ...at(angles[angles.length - 1]));
    return seen;
  }

  it("lands on a step it nears, with one tick each time it lands", () => {
    stubPointer(true);
    renderBoard([s1]);
    select("s1");
    const seen = turn("touch", [20, 43, 46, 47.5, 52, 44, 88]);
    // 20 is free; 43 to 47.5 hold at 45; 52 is free again; 44 is back on
    // 45; 88 lands on the right angle.
    expect(seen).toEqual([20, 45, 45, 45, 52, 45, 90]);
    expect(ticks()).toBe(3);
  });

  it("gives no tick for the step it started on, nor while it stays there", () => {
    renderBoard([s1]);
    select("s1");
    turn("pen", [3, -2, 4]);
    expect(rotation()).toBe(0);
    expect(ticks()).toBe(0);
  });

  it("lands objects at one angle on a step together, and turns mixed ones by a step", () => {
    const at10 = { ...s1, rotation: 10 };
    const twin = stickyFixture({ ...at10, id: "s2" });
    renderBoard([at10, twin]);
    select("s1", "s2");
    // 10 + 33 = 43, 2° from 45: both land on it.
    turn("touch", [33]);
    expect([rotation("s1"), rotation("s2")]).toEqual([45, 45]);
    expect(ticks()).toBe(1);

    // At 10 and 30, there's no one angle: a 43° turn is 2° from 45, so
    // the pair turns by 45.
    act(() => useWorkspaceStore.setState({ whiteboardObjects: [at10, { ...twin, rotation: 30 }] }));
    turn("touch", [43]);
    expect([rotation("s1"), rotation("s2")]).toEqual([55, 75]);
    expect(ticks()).toBe(2);
  });

  it("leaves a mouse's turn free, and Shift's 15° steps as they were, with no tick", () => {
    renderBoard([s1]);
    select("s1");
    turn("mouse", [43]);
    expect(rotation()).toBeCloseTo(43);
    act(() => useWorkspaceStore.setState({ whiteboardObjects: [s1] }));
    turn("touch", [52], { shiftKey: true });
    expect(rotation()).toBe(45);
    expect(ticks()).toBe(0);
  });
});
