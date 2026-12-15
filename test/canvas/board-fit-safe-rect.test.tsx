/**
 * Every Fit aims at the board's safe rect (mobile-first Canvas PR 7): the
 * zoom bar's Fit, the action bar's and the Board menu's (useBoardActions'
 * `fit`), Cmd/Ctrl+1 and a fitted rect (Find, the frames and comments
 * lists) all fit clear of a compact board's top bar and bottom row. On wider screens they fit the whole viewport,
 * as they always did. board-safe-rect.test covers the maths; this covers
 * the wiring.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { stickyFixture } from "./object-fixtures";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { ZoomControls } from "@/app/(tools)/canvas/components/zoom-controls";
import { useFitToContent } from "@/app/(tools)/canvas/hooks/use-fit-to-content";
import { useBoardActions } from "@/app/(tools)/canvas/hooks/use-board-actions";
import { useBoardViewApi } from "@/app/(tools)/canvas/hooks/use-canvas-shortcuts";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { FORCE_COMPACT_ATTR } from "@/lib/layout/breakpoints";
import { fitToRects } from "@/lib/whiteboard/canvas-transform";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";

const BOARD = "board-fit";
const seed: WhiteboardObject[] = [
  stickyFixture({ id: "a", boardId: BOARD, x: 0, y: 0, w: 100, h: 100 }),
  stickyFixture({ id: "b", boardId: BOARD, x: 1000, y: 1000, w: 100, h: 100 }),
];
const SIZE = { w: 800, h: 600 };

type Box = { left: number; top: number; right: number; bottom: number };
/** The board's viewport fills the stage; a compact board's top bar ends 100 px
 *  down it, its bottom row starts 80 px up from the bottom. */
const VIEWPORT: Box = { left: 0, top: 0, right: 800, bottom: 600 };
const TOP_BAR: Box = { left: 8, top: 8, right: 792, bottom: 100 };
const BOTTOM_ROW: Box = { left: 72, top: 520, right: 400, bottom: 592 };
const NOTHING: Box = { left: 0, top: 0, right: 0, bottom: 0 };

function rect(b: Box): DOMRect {
  return {
    ...b,
    x: b.left,
    y: b.top,
    width: b.right - b.left,
    height: b.bottom - b.top,
    toJSON: () => ({}),
  } as DOMRect;
}

class NoResize {
  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", NoResize);
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
    this: HTMLElement
  ) {
    const edge = this.getAttribute("data-board-chrome");
    if (edge === "top") return rect(TOP_BAR);
    if (edge === "bottom") return rect(BOTTOM_ROW);
    if (edge) return rect(NOTHING);
    return rect(VIEWPORT);
  });
  useWorkspaceStore.setState({ whiteboardObjects: seed });
  useCanvasStore.setState({
    selection: [],
    tool: "select",
    editingObjectId: null,
    camera: { x: 0, y: 0, zoom: 1 },
  });
});

afterEach(() => {
  cleanup();
  document.documentElement.removeAttribute(FORCE_COMPACT_ATTR);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** The page around the board: the zoom bar's Fit and the actions' `fit`, both
 *  on useFitToContent as canvas-client wires them, and a top bar. */
function Stage() {
  const onFit = useFitToContent(seed, SIZE);
  const { actions } = useBoardActions({ hasBoard: true, objectCount: seed.length, onFit });
  return (
    <>
      <WhiteboardCanvas boardId={BOARD} />
      <div data-board-chrome="top" />
      <ZoomControls onFit={onFit} viewportSize={SIZE} />
      <button type="button" onClick={actions.fit.run}>
        Board menu fit
      </button>
    </>
  );
}

/** Each object's box on screen under the camera now. */
function onScreen(): Box[] {
  const { x, y, zoom } = useCanvasStore.getState().camera;
  return seed.map((o) => ({
    left: (o.x - x) * zoom,
    top: (o.y - y) * zoom,
    right: (o.x + o.w - x) * zoom,
    bottom: (o.y + o.h - y) * zoom,
  }));
}

function expectClearOfTheBars() {
  for (const box of onScreen()) {
    expect(box.top).toBeGreaterThanOrEqual(TOP_BAR.bottom - 0.01);
    expect(box.bottom).toBeLessThanOrEqual(BOTTOM_ROW.top + 0.01);
  }
}

describe("Fit on a compact board", () => {
  beforeEach(() => {
    document.documentElement.setAttribute(FORCE_COMPACT_ATTR, "");
  });

  it("from the zoom bar keeps the content clear of the top bar and the bottom row", () => {
    render(<Stage />);
    fireEvent.click(screen.getByRole("button", { name: "Fit to content" }));
    expectClearOfTheBars();
  });

  it("from the Board menu (the actions' fit) does the same", () => {
    render(<Stage />);
    fireEvent.click(screen.getByRole("button", { name: "Board menu fit" }));
    expectClearOfTheBars();
  });

  it("a fitted rect (Find, the frames and comments lists) keeps clear too", () => {
    render(<Stage />);
    const view = renderHook(() => useBoardViewApi()).result.current!;
    const r = { x: 0, y: 0, w: 1100, h: 1100 };
    act(() => view.fitRect(r, 0.1));
    const { x, y, zoom } = useCanvasStore.getState().camera;
    expect((r.y - y) * zoom).toBeGreaterThanOrEqual(TOP_BAR.bottom - 0.01);
    expect((r.y + r.h - y) * zoom).toBeLessThanOrEqual(BOTTOM_ROW.top + 0.01);
    expect((r.x - x) * zoom).toBeGreaterThanOrEqual(-0.01);
  });

  it("an added template's fit (a most zoom) stops at 100%, still clear of the bars", () => {
    render(<Stage />);
    const view = renderHook(() => useBoardViewApi()).result.current!;
    // One small note: fitted freely it would fill the room at over 200%.
    const r = { x: 320, y: 0, w: 200, h: 160 };
    act(() => view.fitRect(r, 0.1, 1));
    const { x, y, zoom } = useCanvasStore.getState().camera;
    expect(zoom).toBe(1);
    expect((r.y - y) * zoom).toBeGreaterThanOrEqual(TOP_BAR.bottom - 0.01);
    expect((r.y + r.h - y) * zoom).toBeLessThanOrEqual(BOTTOM_ROW.top + 0.01);
    expect((r.x - x) * zoom).toBeGreaterThanOrEqual(-0.01);
    expect((r.x + r.w - x) * zoom).toBeLessThanOrEqual(SIZE.w + 0.01);
  });

  it("from Ctrl+1 does the same", () => {
    render(<Stage />);
    act(() => {
      fireEvent.keyDown(screen.getByRole("application"), { key: "1", ctrlKey: true });
    });
    expectClearOfTheBars();
  });
});

describe("Fit on a wider screen", () => {
  it("fits the whole viewport, as it always did", () => {
    render(<Stage />);
    fireEvent.click(screen.getByRole("button", { name: "Fit to content" }));
    expect(useCanvasStore.getState().camera).toEqual(fitToRects(seed, SIZE.w, SIZE.h, 0.1));
  });

  it("stops a fit at its most zoom, centred in the viewport", () => {
    render(<Stage />);
    const view = renderHook(() => useBoardViewApi()).result.current!;
    const r = { x: 320, y: 0, w: 200, h: 160 };
    expect(fitToRects([r], SIZE.w, SIZE.h, 0.1)!.zoom).toBeGreaterThan(2);
    act(() => view.fitRect(r, 0.1, 1));
    const { x, y, zoom } = useCanvasStore.getState().camera;
    expect(zoom).toBe(1);
    // The note's middle at the viewport's.
    expect((r.x + r.w / 2 - x) * zoom).toBeCloseTo(SIZE.w / 2);
    expect((r.y + r.h / 2 - y) * zoom).toBeCloseTo(SIZE.h / 2);
  });
});

describe("useFitToContent with no board open", () => {
  it("fits the whole viewport itself, and does nothing on an empty board", () => {
    document.documentElement.setAttribute(FORCE_COMPACT_ATTR, "");
    const { result, rerender } = renderHook(({ objects }) => useFitToContent(objects, SIZE), {
      initialProps: { objects: seed as readonly WhiteboardObject[] },
    });
    act(() => result.current());
    expect(useCanvasStore.getState().camera).toEqual(fitToRects(seed, SIZE.w, SIZE.h, 0.1));
    act(() => useCanvasStore.getState().setCamera({ x: 7, y: 7, zoom: 1 }));
    rerender({ objects: [] });
    act(() => result.current());
    expect(useCanvasStore.getState().camera).toEqual({ x: 7, y: 7, zoom: 1 });
  });
});
