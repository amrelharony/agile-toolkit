/**
 * The selection's handles on a touch screen (PR 10 of the mobile-first
 * Canvas plan): each resize handle is a 12 px dot in a 44 px target and
 * the rotation knob sits 36 px out; a mouse keeps its 8 px squares. The
 * targets stay inside the board's isolated viewport, under the bottom row
 * and the status slot, and a resize from them keeps its slop and its
 * revert on a second finger.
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
import { SelectionHandles } from "@/app/(tools)/canvas/components/selection-handles";
import { BoardPortalHost } from "@/app/(tools)/canvas/components/board-portal-host";
import { BoardBottomRow } from "@/app/(tools)/canvas/components/thumb-dock";
import { BottomRowBar } from "@/app/(tools)/canvas/components/selection-action-bar";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useUndoAvailability } from "@/app/(tools)/canvas/use-undo-stack";
import { BOARD_Z, IN_VIEWPORT_LAYERS } from "@/app/(tools)/canvas/lib/layers";
import {
  HANDLE_DOT_COARSE,
  HANDLE_HIT_COARSE,
  HANDLE_REACH_COARSE,
  ROTATE_OFFSET_COARSE,
} from "@/app/(tools)/canvas/lib/handle-subset";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { FORCE_COMPACT_ATTR, FORCE_COMPACT_STORAGE_KEY } from "@/lib/layout/breakpoints";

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
const knob = () => screen.getByRole("slider", { name: "Rotate selection" });
const px = (v: string) => parseFloat(v);

describe("the handles' size", () => {
  const bbox = { x: 100, y: 100, w: 200, h: 160 };
  const camera = { x: 0, y: 0, zoom: 1 };
  function renderHandles(isCoarse: boolean) {
    render(
      <SelectionHandles
        bbox={bbox}
        camera={camera}
        showResizeHandles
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
    expect(handleEls()).toHaveLength(8);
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
  useBoardChromeStore.setState({
    selectMore: false,
    keepToolLocked: false,
    keepProportions: false,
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
  useBoardChromeStore.setState({ sheet: null });
  restoreLayout();
});

describe("the targets and the board's chrome", () => {
  /** The page's compact bottom row, as canvas-client lays it out. */
  function Row() {
    const styleOpen = useBoardChromeStore((s) => s.sheet === "style");
    return (
      <BoardBottomRow side="right" hidden={styleOpen}>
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
