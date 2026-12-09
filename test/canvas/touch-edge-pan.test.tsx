/**
 * Dragging near the board's edge pans it, on touch and pen (PR 4 of the
 * mobile-first Canvas plan). A phone has no wheel, and the second finger
 * a pan needs makes a pinch, which cancels the drag: a finger couldn't
 * carry an object past the screen's edge. Now, within 32 px of an edge,
 * the board scrolls that way, faster the deeper the finger, and what it
 * drags or resizes stays under it. The mouse is left as it was.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { stickyFixture } from "./object-fixtures";
import { pointerAt, stubBoardLayout, stubFrames } from "./touch-harness";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
// The pinch recognisers aren't under test here.
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import {
  EDGE_PAN_MAX_SPEED,
  EDGE_PAN_STEP_MS,
  EDGE_PAN_STEP_PX,
  EDGE_PAN_ZONE_PX,
  clipEdgeRect,
  createEdgeAutoPan,
  edgePanDepth,
  readVisibleClientRect,
  type EdgeRect,
} from "@/app/(tools)/canvas/lib/edge-auto-pan";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";

// The board's viewport (stubBoardLayout): 800 x 600 at the page's origin.
const VIEWPORT: EdgeRect = { left: 0, top: 0, right: 800, bottom: 600 };

let frames: ReturnType<typeof stubFrames>;

beforeEach(() => {
  frames = stubFrames();
});

afterEach(() => {
  frames.restore();
});

/** Sets a window property jsdom doesn't lay out; returns the restore. */
function stubWindow(name: "innerHeight" | "visualViewport", value: unknown): () => void {
  const previous = Object.getOwnPropertyDescriptor(window, name);
  Object.defineProperty(window, name, { configurable: true, writable: true, value });
  return () => {
    if (previous) Object.defineProperty(window, name, previous);
    else Reflect.deleteProperty(window, name);
  };
}

describe("edgePanDepth", () => {
  it("is 0 away from the edges and grows to 1 on the edge", () => {
    expect(edgePanDepth(400, 300, VIEWPORT)).toEqual({ x: 0, y: 0 });
    expect(edgePanDepth(800 - EDGE_PAN_ZONE_PX, 300, VIEWPORT).x).toBe(0);
    expect(edgePanDepth(784, 300, VIEWPORT).x).toBeCloseTo(0.5);
    expect(edgePanDepth(800, 300, VIEWPORT).x).toBe(1);
    // Past the edge (a finger on the screen's bezel) is as deep as it goes.
    expect(edgePanDepth(830, 300, VIEWPORT).x).toBe(1);
  });

  it("points toward the edge: negative to the left and top, both axes in a corner", () => {
    expect(edgePanDepth(8, 300, VIEWPORT).x).toBeCloseTo(-0.75);
    expect(edgePanDepth(400, 0, VIEWPORT).y).toBe(-1);
    const corner = edgePanDepth(792, 592, VIEWPORT);
    expect(corner.x).toBeCloseTo(0.75);
    expect(corner.y).toBeCloseTo(0.75);
  });

  it("measures from the rect it is given, such as one clear of the board's bars", () => {
    const safe = { left: 0, top: 56, right: 800, bottom: 520 };
    expect(edgePanDepth(400, 64, safe).y).toBeCloseTo(-0.75);
    expect(edgePanDepth(400, 512, safe).y).toBeCloseTo(0.75);
  });
});

describe("what is on screen", () => {
  // A tablet (768 x 1024) on the page layout: the site header's bottom at
  // 56, the board from 350 down to 1150, past the window's bottom.
  const SCREEN: EdgeRect = { left: 0, top: 56, right: 768, bottom: 1024 };

  it("clipEdgeRect cuts the board's rect to what can be seen of it", () => {
    const board = { left: 0, top: 350, right: 768, bottom: 1150 };
    expect(clipEdgeRect(board, SCREEN)).toEqual({ left: 0, top: 350, right: 768, bottom: 1024 });
    // Scrolled: its top runs up under the header.
    const scrolled = { left: 0, top: -100, right: 768, bottom: 700 };
    expect(clipEdgeRect(scrolled, SCREEN)).toEqual({ left: 0, top: 56, right: 768, bottom: 700 });
    // Off screen altogether: no edge to reach.
    expect(clipEdgeRect({ left: 0, top: 1100, right: 768, bottom: 1900 }, SCREEN)).toBeNull();
    expect(clipEdgeRect(null, SCREEN)).toBeNull();
    expect(clipEdgeRect(VIEWPORT, null)).toBe(VIEWPORT);
  });

  describe("readVisibleClientRect", () => {
    let header: HTMLElement;
    beforeEach(() => {
      header = document.createElement("header");
      header.dataset.chrome = "header";
      vi.spyOn(header, "getBoundingClientRect").mockReturnValue({ bottom: 56 } as DOMRect);
      document.body.append(header);
    });
    afterEach(() => header.remove());

    it("is the window below the header, without a visual viewport", () => {
      const restore = [stubWindow("visualViewport", undefined), stubWindow("innerHeight", 700)];
      try {
        expect(readVisibleClientRect()).toEqual({
          left: 0,
          top: 56,
          right: window.innerWidth,
          bottom: 700,
        });
      } finally {
        restore.forEach((r) => r());
      }
    });

    it("is the visual viewport where there is one: a keyboard shrinks it", () => {
      const viewport = { offsetLeft: 0, offsetTop: 0, width: 390, height: 460 };
      const restore = stubWindow("visualViewport", viewport);
      try {
        expect(readVisibleClientRect()).toEqual({ left: 0, top: 56, right: 390, bottom: 460 });
        // Panned down past the header (iOS, to a focused field).
        viewport.offsetTop = 120;
        expect(readVisibleClientRect()).toEqual({ left: 0, top: 120, right: 390, bottom: 580 });
      } finally {
        restore();
      }
    });
  });
});

describe("createEdgeAutoPan", () => {
  function setup(rect: () => EdgeRect | null = () => VIEWPORT) {
    const onPan = vi.fn();
    const pan = createEdgeAutoPan({ getEdgeRect: rect, onPan });
    return { pan, onPan };
  }

  it("pans toward the edge each frame, faster the deeper the pointer", () => {
    const { pan, onPan } = setup();
    pan.track(784, 300);
    frames.run(1, 16);
    expect(onPan).toHaveBeenCalledTimes(1);
    const [halfway] = onPan.mock.calls[0];
    expect(halfway).toBeCloseTo(0.5 * EDGE_PAN_MAX_SPEED * 16);
    expect(onPan.mock.calls[0][1]).toBe(0);

    pan.track(800, 300);
    frames.run(1, 16);
    const [onTheEdge] = onPan.mock.calls[1];
    expect(onTheEdge).toBeCloseTo(EDGE_PAN_MAX_SPEED * 16);
    expect(onTheEdge).toBeCloseTo(halfway * 2);
  });

  it("goes by time, not frames, and a long frame doesn't jump", () => {
    const { pan, onPan } = setup();
    pan.track(800, 300);
    frames.run(1, 16);
    frames.run(1, 8);
    expect(onPan.mock.calls[1][0]).toBeCloseTo(EDGE_PAN_MAX_SPEED * 8);
    frames.run(1, 1000);
    expect(onPan.mock.calls[2][0]).toBeCloseTo(EDGE_PAN_MAX_SPEED * 64);
  });

  it("pans up and left toward those edges", () => {
    const { pan, onPan } = setup();
    pan.track(0, 0);
    frames.run(1, 16);
    const [dx, dy] = onPan.mock.calls[0];
    expect(dx).toBeLessThan(0);
    expect(dy).toBeLessThan(0);
  });

  it("does nothing away from the edges, rests when the pointer leaves them, and picks up again", () => {
    const { pan, onPan } = setup();
    pan.track(400, 300);
    frames.run(5);
    expect(onPan).not.toHaveBeenCalled();

    pan.track(790, 300);
    frames.run(2);
    expect(onPan).toHaveBeenCalledTimes(2);
    pan.track(400, 300);
    frames.run(5);
    expect(onPan).toHaveBeenCalledTimes(2);

    pan.track(790, 300);
    frames.run(1);
    expect(onPan).toHaveBeenCalledTimes(3);
  });

  it("stops", () => {
    const { pan, onPan } = setup();
    pan.track(800, 300);
    frames.run(1);
    pan.stop();
    frames.run(5);
    expect(onPan).toHaveBeenCalledTimes(1);
  });

  it("reads the edge rect on every frame", () => {
    let rect: EdgeRect | null = VIEWPORT;
    const { pan, onPan } = setup(() => rect);
    pan.track(784, 300);
    frames.run(1, 16);
    // The safe area narrows under the pointer: it is on the new edge.
    rect = { ...VIEWPORT, right: 784 };
    frames.run(1, 16);
    expect(onPan.mock.calls[1][0]).toBeCloseTo(onPan.mock.calls[0][0] * 2);
    // No rect, no edge: the loop rests.
    rect = null;
    frames.run(3);
    expect(onPan).toHaveBeenCalledTimes(2);
  });

  describe("with reduced motion", () => {
    const previous = window.matchMedia;
    beforeEach(() => {
      window.matchMedia = ((query: string) => ({
        matches: query === "(prefers-reduced-motion: reduce)",
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      })) as typeof window.matchMedia;
    });
    afterEach(() => {
      window.matchMedia = previous;
    });

    it("jumps a fixed step at a time instead of scrolling", () => {
      const { pan, onPan } = setup();
      // Shallow in the zone: the step is the same.
      pan.track(780, 300);
      frames.run(1, 16);
      frames.run(1, EDGE_PAN_STEP_MS - 1);
      expect(onPan).not.toHaveBeenCalled();
      frames.run(1, 1);
      expect(onPan).toHaveBeenCalledTimes(1);
      expect(onPan).toHaveBeenLastCalledWith(EDGE_PAN_STEP_PX, 0);
      frames.run(1, EDGE_PAN_STEP_MS / 2);
      expect(onPan).toHaveBeenCalledTimes(1);
      frames.run(1, EDGE_PAN_STEP_MS / 2);
      expect(onPan).toHaveBeenCalledTimes(2);
    });
  });
});

describe("dragging on the board near its edge", () => {
  const BOARD = "board-1";
  // At the default camera a client point is the board point.
  const s1 = stickyFixture({ id: "s1", boardId: BOARD, x: 600, y: 200, w: 160, h: 120, z: 3 });
  let restoreLayout: () => void;

  beforeEach(() => {
    restoreLayout = stubBoardLayout();
    useCanvasStore.setState({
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
    });
  });

  afterEach(() => {
    cleanup();
    restoreLayout();
  });

  const board = () => screen.getByRole("application");
  const sticky = () => document.querySelector('[data-canvas-object-kind="sticky"]') as HTMLElement;
  const find = (id: string) =>
    (useWorkspaceStore.getState().whiteboardObjects ?? []).find((o) => o.id === id) as
      | WhiteboardObject
      | undefined;
  const camera = () => useCanvasStore.getState().camera;
  const press = (el: Element, type: string, x: number, y: number) =>
    fireEvent(el, pointerAt("pointerdown", type, x, y));
  const move = (type: string, x: number, y: number) =>
    fireEvent(board(), pointerAt("pointermove", type, x, y));
  const lift = (type: string, x: number, y: number) =>
    fireEvent(board(), pointerAt("pointerup", type, x, y));
  const runFrames = (n: number) => act(() => frames.run(n));

  function renderBoard(objects: WhiteboardObject[] = [s1]) {
    useWorkspaceStore.setState({ whiteboardObjects: objects });
    return render(<WhiteboardCanvas boardId={BOARD} />);
  }

  /** A finger drags the sticky by the press at (650, 250) to (790, 250). */
  function dragToRightEdge(type = "touch") {
    press(sticky(), type, 650, 250);
    move(type, 720, 250);
    move(type, 790, 250);
    expect(find("s1")).toMatchObject({ x: 740, y: 200 });
  }

  it("a finger pans the board, and the sticky stays under it", () => {
    renderBoard();
    dragToRightEdge();
    runFrames(10);
    const cam = camera();
    expect(cam.x).toBeGreaterThan(30);
    expect(cam).toMatchObject({ y: 0, zoom: 1 });
    // Still at client x 740: where the finger left it on screen.
    expect(find("s1")!.x - cam.x).toBeCloseTo(740);
    expect(find("s1")!.y).toBe(200);

    // Back inside: the board rests; the sticky follows the finger as before.
    move("touch", 500, 250);
    runFrames(5);
    expect(camera()).toEqual(cam);
    expect(find("s1")!.x - cam.x).toBeCloseTo(450);
  });

  it("lifting the finger ends it, and the drop lands where the sticky is", () => {
    renderBoard();
    dragToRightEdge();
    runFrames(5);
    lift("touch", 790, 250);
    const cam = camera();
    const dropped = find("s1")!;
    runFrames(10);
    expect(camera()).toEqual(cam);
    expect(find("s1")).toEqual(dropped);
  });

  it("a pen pans too, here toward the bottom", () => {
    renderBoard();
    press(sticky(), "pen", 650, 250);
    move("pen", 650, 595);
    runFrames(5);
    expect(camera().y).toBeGreaterThan(0);
    expect(camera().x).toBe(0);
    expect(find("s1")!.y - camera().y).toBeCloseTo(545);
  });

  it("the edge is the window's where the board runs on below it", () => {
    // The page layout on a tablet: the board's bottom (600) is below the
    // window's (500), out of the finger's reach.
    const restore = stubWindow("innerHeight", 500);
    try {
      renderBoard();
      press(sticky(), "touch", 650, 250);
      move("touch", 650, 300);
      move("touch", 650, 495);
      runFrames(5);
      expect(camera().y).toBeGreaterThan(0);
      expect(camera().x).toBe(0);
      expect(find("s1")!.y - camera().y).toBeCloseTo(445);
    } finally {
      restore();
    }
  });

  it("the mouse doesn't: its drags stay as they were", () => {
    renderBoard();
    dragToRightEdge("mouse");
    runFrames(10);
    expect(camera()).toEqual({ x: 0, y: 0, zoom: 1 });
    expect(find("s1")).toMatchObject({ x: 740, y: 200 });
  });

  it("a resize handle near the edge pans the board, and the edge follows the finger", () => {
    renderBoard();
    act(() => useCanvasStore.getState().setSelection(["s1"]));
    // The east handle, on the sticky's right edge at (760, 260).
    press(document.querySelector('[style*="cursor: ew-resize"]')!, "touch", 760, 260);
    move("touch", 795, 260);
    expect(find("s1")?.w).toBeCloseTo(195);
    runFrames(5);
    const cam = camera();
    expect(cam.x).toBeGreaterThan(0);
    // The sticky's right edge stays at client x 795.
    expect(find("s1")!.x + find("s1")!.w - cam.x).toBeCloseTo(795);
  });

  it("a second finger stops it, and the drag goes back", () => {
    renderBoard();
    dragToRightEdge();
    runFrames(3);
    fireEvent(
      board(),
      pointerAt("pointerdown", "touch", 400, 300, { pointerId: 2, isPrimary: false })
    );
    const cam = camera();
    expect(cam.x).toBeGreaterThan(0);
    runFrames(10);
    expect(camera()).toEqual(cam);
    expect(find("s1")).toMatchObject({ x: 600, y: 200 });
  });

  it("a drag ended elsewhere (Esc) stops it", () => {
    renderBoard();
    dragToRightEdge();
    runFrames(2);
    act(() => useCanvasStore.getState().setDrag(null));
    const cam = camera();
    runFrames(10);
    expect(camera()).toEqual(cam);
  });

  it("closing the board stops it", () => {
    const { unmount } = renderBoard();
    dragToRightEdge();
    runFrames(2);
    unmount();
    const cam = camera();
    const s = find("s1");
    runFrames(10);
    expect(camera()).toEqual(cam);
    expect(find("s1")).toEqual(s);
  });
});
