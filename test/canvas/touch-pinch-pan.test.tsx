import { describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { Camera } from "@/lib/geometry/bbox";

/**
 * Two-finger drag pans the board (mobile audit #22). @use-gesture reports
 * any two-finger contact as a pinch, so onDrag's pan never ran; the pinch
 * now pans by how far its centre travels.
 */

// @use-gesture's recognisers need real multi-touch; capture the handlers
// the hook registers and drive them directly.
type GestureState = Record<string, unknown>;
const gesture = vi.hoisted(() => ({
  handlers: null as null | Record<string, (state: GestureState) => unknown>,
}));
vi.mock("@use-gesture/react", () => ({
  useGesture: (handlers: Record<string, (state: GestureState) => unknown>) => {
    gesture.handlers = handlers;
  },
}));
vi.mock("@/lib/whiteboard/canvas-transform", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/whiteboard/canvas-transform")>();
  return { ...actual, panBy: vi.fn(actual.panBy) };
});
// For the whole board below.
vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));

import { panBy } from "@/lib/whiteboard/canvas-transform";
import { pinchCamera } from "@/app/(tools)/canvas/hooks/use-canvas-touch-gestures";
import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { stickyFixture } from "./object-fixtures";
import { GestureHarness, pointerAt, stubBoardLayout, stubFrames } from "./touch-harness";

const touch = { pointerType: "touch" };

/** Screen position of world point `w` under `cam`. */
const toScreen = (cam: Camera, w: { x: number; y: number }) => ({
  x: (w.x - cam.x) * cam.zoom,
  y: (w.y - cam.y) * cam.zoom,
});

describe("pinchCamera", () => {
  it("pans by the centre's travel when the fingers slide together", () => {
    const start = { camera: { x: 0, y: 0, zoom: 2 }, focal: { x: 100, y: 100 } };
    expect(pinchCamera(start, { x: 160, y: 140 }, 1)).toEqual({ x: -30, y: -20, zoom: 2 });
  });

  it("zooms about the centre when the fingers spread in place", () => {
    const start = { camera: { x: 0, y: 0, zoom: 1 }, focal: { x: 100, y: 100 } };
    expect(pinchCamera(start, { x: 100, y: 100 }, 2)).toEqual({ x: 50, y: 50, zoom: 2 });
  });

  it("keeps the board point under the fingers under them while they pinch and move", () => {
    const camera = { x: 5, y: -3, zoom: 1.5 };
    const f0 = { x: 80, y: 60 };
    const f1 = { x: 140, y: 30 };
    const world = { x: camera.x + f0.x / camera.zoom, y: camera.y + f0.y / camera.zoom };
    const next = pinchCamera({ camera, focal: f0 }, f1, 1.8);
    expect(next.zoom).toBeCloseTo(2.7);
    const at = toScreen(next, world);
    expect(at.x).toBeCloseTo(f1.x);
    expect(at.y).toBeCloseTo(f1.y);
  });
});

describe("useCanvasTouchGestures: two-finger pan", () => {
  it("pans with panBy by the pinch origin's travel", () => {
    const throttledSetCamera = vi.fn();
    render(
      <GestureHarness camera={{ x: 0, y: 0, zoom: 2 }} throttledSetCamera={throttledSetCamera} />
    );
    const onPinch = gesture.handlers!.onPinch;
    // Client (110, 120) is board (100, 100).
    const memo = onPinch({ origin: [110, 120], offset: [1, 0], event: touch, first: true });
    vi.mocked(panBy).mockClear();
    onPinch({ origin: [170, 160], offset: [1, 0], event: touch, first: false, memo });
    expect(panBy).toHaveBeenCalledWith({ x: 0, y: 0, zoom: 2 }, 60, 40);
    expect(throttledSetCamera).toHaveBeenLastCalledWith({ x: -30, y: -20, zoom: 2 });
  });

  it("doesn't lose steps while the throttled camera lags behind the fingers", () => {
    const throttledSetCamera = vi.fn();
    // The camera prop never updates here, as within one rAF frame.
    render(
      <GestureHarness camera={{ x: 0, y: 0, zoom: 1 }} throttledSetCamera={throttledSetCamera} />
    );
    const onPinch = gesture.handlers!.onPinch;
    const memo = onPinch({ origin: [110, 120], offset: [1, 0], event: touch, first: true });
    onPinch({ origin: [130, 120], offset: [1, 0], event: touch, first: false, memo });
    onPinch({ origin: [150, 120], offset: [1, 0], event: touch, first: false, memo });
    expect(throttledSetCamera).toHaveBeenLastCalledWith({ x: -40, y: 0, zoom: 1 });
  });

  it("still zooms a plain pinch about its centre", () => {
    const throttledSetCamera = vi.fn();
    render(
      <GestureHarness camera={{ x: 0, y: 0, zoom: 1 }} throttledSetCamera={throttledSetCamera} />
    );
    const onPinch = gesture.handlers!.onPinch;
    const memo = onPinch({ origin: [110, 120], offset: [1, 0], event: touch, first: true });
    onPinch({ origin: [110, 120], offset: [2, 0], event: touch, first: false, memo });
    expect(throttledSetCamera).toHaveBeenLastCalledWith({ x: 50, y: 50, zoom: 2 });
  });

  it("keeps Safari's trackpad zoom about the cursor, without panning", () => {
    const throttledSetCamera = vi.fn();
    render(
      <GestureHarness camera={{ x: 0, y: 0, zoom: 1 }} throttledSetCamera={throttledSetCamera} />
    );
    const onPinch = gesture.handlers!.onPinch;
    const wheel = new Event("gesturechange");
    // Client (110, 120) is board (100, 100); the cursor then drifts 60 px.
    const memo = onPinch({ origin: [110, 120], offset: [1, 0], event: wheel, first: true });
    vi.mocked(panBy).mockClear();
    onPinch({ origin: [170, 120], offset: [1, 0], event: wheel, first: false, memo });
    // Same zoom, so nothing moves: the board doesn't follow the cursor.
    expect(panBy).not.toHaveBeenCalled();
    expect(throttledSetCamera).toHaveBeenLastCalledWith({ x: 0, y: 0, zoom: 1 });
    // And it still zooms about where the cursor is now.
    onPinch({ origin: [170, 120], offset: [2, 0], event: wheel, first: false, memo });
    expect(throttledSetCamera).toHaveBeenLastCalledWith({ x: 80, y: 50, zoom: 2 });
  });

  it("leaves a Ctrl+wheel to the wheel's own zoom", () => {
    const throttledSetCamera = vi.fn();
    render(<GestureHarness throttledSetCamera={throttledSetCamera} />);
    const event = new WheelEvent("wheel", { ctrlKey: true });
    gesture.handlers!.onPinch({ origin: [110, 120], offset: [2, 0], event, first: true });
    expect(throttledSetCamera).not.toHaveBeenCalled();
  });

  it("leaves mouse and pen pinches alone", () => {
    const throttledSetCamera = vi.fn();
    render(<GestureHarness throttledSetCamera={throttledSetCamera} />);
    gesture.handlers!.onPinch({
      origin: [110, 120],
      offset: [2, 0],
      event: { pointerType: "mouse" },
      first: true,
    });
    expect(throttledSetCamera).not.toHaveBeenCalled();
  });
});

describe("a pinch that takes over a one-finger pan", () => {
  it("starts from the camera the pan reached, landing its last frame first", () => {
    // The pan's camera reaches the board a frame late (rAF-throttled):
    // the rendered camera lags the store's. Started from the rendered
    // one, the board would jump back by that frame at the hand-over.
    const order: string[] = [];
    const throttledSetCamera = Object.assign(
      vi.fn(() => {
        order.push("set");
      }),
      { flush: vi.fn(() => order.push("flush")) }
    );
    const getCamera = vi.fn(() => {
      order.push("read");
      return { x: -40, y: -20, zoom: 1 };
    });
    render(
      <GestureHarness
        camera={{ x: 0, y: 0, zoom: 1 }}
        getCamera={getCamera}
        throttledSetCamera={throttledSetCamera}
      />
    );
    const onPinch = gesture.handlers!.onPinch;
    const memo = onPinch({ origin: [110, 120], offset: [1, 0], event: touch, first: true });
    expect(order).toEqual(["flush", "read", "set"]);
    // No jump: the first frame is the camera the pan left.
    expect(throttledSetCamera).toHaveBeenNthCalledWith(1, { x: -40, y: -20, zoom: 1 });
    // And the pinch goes on from there.
    onPinch({ origin: [130, 120], offset: [1, 0], event: touch, first: false, memo });
    expect(throttledSetCamera).toHaveBeenLastCalledWith({ x: -60, y: -20, zoom: 1 });
    expect(throttledSetCamera.flush).toHaveBeenCalledTimes(1);
  });
});

describe("a pinch that takes over a drag at the board's edge", () => {
  it("stops the edge pan: from then on only the fingers move the board", () => {
    const restoreLayout = stubBoardLayout();
    const frames = stubFrames();
    try {
      useCanvasStore.setState({
        selection: [],
        tool: "select",
        camera: { x: 0, y: 0, zoom: 1 },
        snapToGrid: false,
        snapToObjects: false,
        drag: null,
      });
      const s1 = stickyFixture({ id: "s1", boardId: "board-1", x: 600, y: 200, w: 160, h: 120 });
      useWorkspaceStore.setState({ whiteboardObjects: [s1] });
      render(<WhiteboardCanvas boardId="board-1" />);
      const board = screen.getByRole("application");
      const sticky = document.querySelector('[data-canvas-object-kind="sticky"]')!;

      // One finger drags the sticky to the right edge: the board pans.
      fireEvent(sticky, pointerAt("pointerdown", "touch", 650, 250));
      fireEvent(board, pointerAt("pointermove", "touch", 790, 250));
      act(() => frames.run(5));
      const panned = useCanvasStore.getState().camera;
      expect(panned.x).toBeGreaterThan(0);

      // A second finger lands, and the two slide 100 px left together.
      fireEvent(
        board,
        pointerAt("pointerdown", "touch", 600, 300, { pointerId: 2, isPrimary: false })
      );
      const onPinch = gesture.handlers!.onPinch;
      act(() => {
        const memo = onPinch({ origin: [700, 280], offset: [1, 0], event: touch, first: true });
        onPinch({ origin: [600, 280], offset: [1, 0], event: touch, first: false, memo });
        frames.run(5);
      });
      const pinched = { x: panned.x + 100, y: panned.y, zoom: 1 };
      expect(useCanvasStore.getState().camera).toEqual(pinched);
      // The first finger stays at the edge: the board doesn't drift on.
      act(() => frames.run(10));
      expect(useCanvasStore.getState().camera).toEqual(pinched);
    } finally {
      cleanup();
      frames.restore();
      restoreLayout();
    }
  });
});
