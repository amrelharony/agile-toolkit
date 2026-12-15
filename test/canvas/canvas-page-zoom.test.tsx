import { useRef } from "react";
import { describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import type { Camera } from "@/lib/geometry/bbox";
import { shapeFixture, textFixture } from "./object-fixtures";
import { setScroll } from "./scroll-metrics";

/**
 * Browser zoom on /canvas (mobile audit #70). The route locked zoom for
 * the whole page (maximum-scale=1, user-scalable=no), so its text could
 * not be pinch-zoomed on Android (WCAG 1.4.4). The lock is gone; the
 * board's viewport is `touch-action: none` and cancels the page's pinch
 * itself (Safari's gesture events, two-finger touchmove), so a pinch on
 * the board still zooms the board, not the page.
 */

vi.mock("@/app/(tools)/canvas/canvas-client", () => ({ CanvasClient: () => null }));

import * as canvasPage from "@/app/(tools)/canvas/page";
import { useBoardPinchGuard } from "@/app/(tools)/canvas/hooks/use-board-pinch-guard";
import { useWheelZoom } from "@/app/(tools)/canvas/hooks/use-pan-zoom-controls";
import { useCanvasTouchGestures } from "@/app/(tools)/canvas/hooks/use-canvas-touch-gestures";
import { PropertyPanel } from "@/app/(tools)/canvas/components/property-panel";

describe("/canvas viewport", () => {
  it("leaves browser zoom on for the page", () => {
    const page = canvasPage as Record<string, unknown>;
    // No per-route override at all: the app-wide viewport (zoom on) holds.
    expect(page.viewport).toBeUndefined();
    const viewport = (page.viewport ?? {}) as Record<string, unknown>;
    expect(viewport).not.toHaveProperty("userScalable");
    expect(viewport).not.toHaveProperty("maximumScale");
  });
});

function GuardHarness() {
  const ref = useRef<HTMLDivElement>(null);
  useBoardPinchGuard(ref);
  return (
    <div>
      <div ref={ref} data-testid="board">
        <span data-testid="inside" />
      </div>
      <div data-testid="page" />
    </div>
  );
}

function touchMove(fingers: number) {
  const e = new Event("touchmove", { bubbles: true, cancelable: true });
  Object.defineProperty(e, "touches", { value: Array.from({ length: fingers }, () => ({})) });
  return e;
}

describe("useBoardPinchGuard", () => {
  it("cancels a two-finger move on the board, so the page doesn't zoom", () => {
    render(<GuardHarness />);
    const pinch = touchMove(2);
    screen.getByTestId("inside").dispatchEvent(pinch);
    expect(pinch.defaultPrevented).toBe(true);
  });

  it("leaves one finger alone", () => {
    render(<GuardHarness />);
    const drag = touchMove(1);
    screen.getByTestId("board").dispatchEvent(drag);
    expect(drag.defaultPrevented).toBe(false);
  });

  it("cancels Safari's pinch events on the board", () => {
    render(<GuardHarness />);
    for (const type of ["gesturestart", "gesturechange"]) {
      const e = new Event(type, { bubbles: true, cancelable: true });
      screen.getByTestId("board").dispatchEvent(e);
      expect(e.defaultPrevented).toBe(true);
    }
  });

  it("leaves the rest of the page free to pinch-zoom", () => {
    render(<GuardHarness />);
    const pinch = touchMove(2);
    screen.getByTestId("page").dispatchEvent(pinch);
    expect(pinch.defaultPrevented).toBe(false);
    const gesture = new Event("gesturestart", { bubbles: true, cancelable: true });
    screen.getByTestId("page").dispatchEvent(gesture);
    expect(gesture.defaultPrevented).toBe(false);
  });

  it("lets go when the board unmounts", () => {
    const { unmount } = render(<GuardHarness />);
    const board = screen.getByTestId("board");
    unmount();
    const pinch = touchMove(2);
    board.dispatchEvent(pinch);
    expect(pinch.defaultPrevented).toBe(false);
  });
});

function WheelHarness({ setCamera }: { setCamera: (cam: unknown) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const rectRef = useRef<DOMRect | null>({ left: 0, top: 0 } as DOMRect);
  useWheelZoom({
    viewportRef: ref,
    viewportRectRef: rectRef,
    camera: { x: 0, y: 0, zoom: 1 },
    throttledSetCamera: setCamera,
    presentationFrameIndex: null,
  });
  return (
    <div ref={ref} data-testid="board">
      <div data-board-bar="">
        <button type="button" data-testid="in-bar">
          Bold
        </button>
      </div>
    </div>
  );
}

const wheelEvent = () =>
  new WheelEvent("wheel", {
    deltaY: 100,
    bubbles: true,
    cancelable: true,
    clientX: 10,
    clientY: 10,
  });

describe("the board's wheel zoom", () => {
  it("zooms under the wheel on the board", () => {
    const setCamera = vi.fn();
    render(<WheelHarness setCamera={setCamera} />);
    const e = wheelEvent();
    screen.getByTestId("board").dispatchEvent(e);
    expect(e.defaultPrevented).toBe(true);
    expect(setCamera).toHaveBeenCalledTimes(1);
  });

  it("leaves a wheel over the property bar to the bar, which scrolls sideways", () => {
    const setCamera = vi.fn();
    render(<WheelHarness setCamera={setCamera} />);
    screen.getByTestId("in-bar").dispatchEvent(wheelEvent());
    expect(setCamera).not.toHaveBeenCalled();
  });
});

/**
 * The board as it zooms: the wheel zoom and the gestures (@use-gesture's
 * own, which takes Ctrl+wheel and a trackpad's pinch as a pinch), with the
 * property bar inside it, as WhiteboardCanvas lays them out.
 */
function BoardHarness({ setCamera }: { setCamera: (cam: Camera) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const rectRef = useRef<DOMRect | null>({ left: 0, top: 0 } as DOMRect);
  const pens = useRef(new Set<number>());
  const camera = { x: 0, y: 0, zoom: 1 };
  useWheelZoom({
    viewportRef: ref,
    viewportRectRef: rectRef,
    camera,
    throttledSetCamera: setCamera,
    presentationFrameIndex: null,
  });
  useCanvasTouchGestures({
    viewportRef: ref,
    viewportRectRef: rectRef,
    camera,
    throttledSetCamera: setCamera,
    setCamera,
    objects: [],
    viewportSize: { w: 800, h: 600 },
    presentationFrameIndex: null,
    anyPenActiveRef: pens,
  });
  return (
    <div ref={ref} data-testid="board">
      <PropertyPanel
        selection={[shapeFixture(), textFixture()]}
        selectionBbox={{ x: 100, y: 200, w: 200, h: 160 }}
        camera={camera}
        viewportHeight={600}
        onPatch={() => {}}
      />
    </div>
  );
}

const pinchWheel = () =>
  new WheelEvent("wheel", {
    deltaY: -40,
    ctrlKey: true,
    bubbles: true,
    cancelable: true,
    clientX: 200,
    clientY: 150,
  });

describe("a pinch (Ctrl+wheel) over the property bar", () => {
  it("zooms the board anywhere else", () => {
    const setCamera = vi.fn();
    render(<BoardHarness setCamera={setCamera} />);
    act(() => {
      screen.getByTestId("board").dispatchEvent(pinchWheel());
    });
    expect(setCamera).toHaveBeenCalled();
  });

  it("neither zooms the board nor scrolls the bar", () => {
    const setCamera = vi.fn();
    render(<BoardHarness setCamera={setCamera} />);
    const bar = screen.getByRole("toolbar", { name: "Object properties" });
    const strip = bar.querySelector<HTMLElement>("[data-bar-strip]")!;
    setScroll(strip, { scrollLeft: 100, clientWidth: 300, scrollWidth: 900 });
    const e = pinchWheel();
    act(() => {
      strip.firstElementChild!.dispatchEvent(e);
    });
    expect(setCamera).not.toHaveBeenCalled();
    expect(strip.scrollLeft).toBe(100);
    // Nor the page: the browser's own zoom stays out of it.
    expect(e.defaultPrevented).toBe(true);
  });
});
