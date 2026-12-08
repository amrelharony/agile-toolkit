/**
 * Shared harness for the canvas touch suites. NOT a test file (no `.test`
 * suffix). Renders a stand-in board viewport wired to
 * `useCanvasTouchGestures`, with a plain item (bare board / an object)
 * and a board control (a selection-bar button) inside it.
 *
 * Suites that drive pinches mock `@use-gesture/react` themselves and call
 * the captured handlers; the double-tap / long-press listeners are plain
 * pointer listeners and run as-is.
 *
 * Suites that mount the whole board (WhiteboardCanvas) use
 * `stubBoardLayout` and drive it with `pointerAt` events.
 */

import { useRef } from "react";
import { vi } from "vitest";
import type { Camera } from "@/lib/geometry/bbox";
import { useCanvasTouchGestures } from "@/app/(tools)/canvas/hooks/use-canvas-touch-gestures";

export function GestureHarness(props: {
  camera?: Camera;
  throttledSetCamera?: (c: Camera) => void;
  setCamera?: (c: Camera) => void;
}) {
  const viewportRef = useRef<HTMLDivElement>(null);
  // The viewport sits at (10, 20): client (110, 120) is board (100, 100).
  const viewportRectRef = useRef<DOMRect | null>({ left: 10, top: 20 } as DOMRect);
  const anyPenActiveRef = useRef(new Set<number>());
  useCanvasTouchGestures({
    viewportRef,
    viewportRectRef,
    camera: props.camera ?? { x: 0, y: 0, zoom: 1 },
    throttledSetCamera: props.throttledSetCamera ?? (() => {}),
    setCamera: props.setCamera ?? (() => {}),
    objects: [],
    viewportSize: { w: 400, h: 300 },
    presentationFrameIndex: null,
    anyPenActiveRef,
  });
  return (
    <div ref={viewportRef} data-testid="viewport">
      <div data-testid="item" />
      <div role="toolbar" aria-label="Object properties">
        <button type="button">Duplicate selection</button>
      </div>
    </div>
  );
}

/** A touch PointerEvent at (50, 60). */
export const touchPointer = (type: string, init: PointerEventInit = {}) =>
  new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    pointerType: "touch",
    pointerId: 1,
    clientX: 50,
    clientY: 60,
    ...init,
  });

/** A primary pointer's event of `pointerType` at (clientX, clientY). */
export const pointerAt = (
  type: string,
  pointerType: string,
  clientX: number,
  clientY: number,
  init: PointerEventInit = {}
) => touchPointer(type, { pointerType, clientX, clientY, isPrimary: true, ...init });

class NoResize {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const captureMethods = ["setPointerCapture", "releasePointerCapture", "hasPointerCapture"] as const;

/**
 * What the full board (WhiteboardCanvas) needs from a layout jsdom doesn't
 * do: a ResizeObserver, an 800 x 600 viewport at the page's origin (so a
 * client point is the board point at the default camera), and pointer
 * capture. Returns the restore.
 */
export function stubBoardLayout(): () => void {
  const g = globalThis as { ResizeObserver?: unknown };
  const previousObserver = g.ResizeObserver;
  g.ResizeObserver = NoResize;
  const rect = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
    x: 0,
    y: 0,
    left: 0,
    top: 0,
    right: 800,
    bottom: 600,
    width: 800,
    height: 600,
    toJSON: () => ({}),
  } as DOMRect);
  const previousCapture = captureMethods.map((name) =>
    Object.getOwnPropertyDescriptor(Element.prototype, name)
  );
  for (const name of captureMethods) {
    Object.defineProperty(Element.prototype, name, {
      configurable: true,
      value: name === "hasPointerCapture" ? () => false : () => {},
    });
  }
  return () => {
    g.ResizeObserver = previousObserver;
    rect.mockRestore();
    captureMethods.forEach((name, i) => {
      const previous = previousCapture[i];
      if (previous) Object.defineProperty(Element.prototype, name, previous);
      else Reflect.deleteProperty(Element.prototype, name);
    });
  };
}
