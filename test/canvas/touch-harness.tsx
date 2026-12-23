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
 * `stubBoardLayout` and drive it with `pointerAt` events, and
 * `stubFrames` to run its animation frames one by one.
 */

import { useRef } from "react";
import { vi } from "vitest";
import type { Camera, Vec2 } from "@/lib/geometry/bbox";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import {
  useCanvasTouchGestures,
  type TouchLongPress,
} from "@/app/(tools)/canvas/hooks/use-canvas-touch-gestures";

export function GestureHarness(props: {
  camera?: Camera;
  throttledSetCamera?: ((c: Camera) => void) & { flush?: () => void };
  /** The live camera (the store's), which can be ahead of `camera`. */
  getCamera?: () => Camera;
  setCamera?: (c: Camera) => void;
  /** What's on the board, for the double-tap's hit test. */
  objects?: readonly WhiteboardObject[];
  selection?: readonly string[];
  onLongPress?: (p: TouchLongPress) => boolean;
  onObjectDoubleTap?: (id: string, world: Vec2) => void;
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
    objects: props.objects ?? [],
    viewportSize: { w: 400, h: 300 },
    presentationFrameIndex: null,
    anyPenActiveRef,
    selection: props.selection,
    getCamera: props.getCamera,
    onLongPress: props.onLongPress,
    onObjectDoubleTap: props.onObjectDoubleTap,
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
  const rect = vi
    .spyOn(HTMLElement.prototype, "getBoundingClientRect")
    .mockImplementation(function (this: HTMLElement) {
      // The board's bars have no box: at 800 x 600 each would cover it all
      // (lib/board-safe-rect). A test about them gives them one.
      const [w, h] = this.hasAttribute("data-board-chrome") ? [0, 0] : [800, 600];
      return {
        x: 0,
        y: 0,
        left: 0,
        top: 0,
        right: w,
        bottom: h,
        width: w,
        height: h,
        toJSON: () => ({}),
      } as DOMRect;
    });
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

type FrameGlobals = {
  requestAnimationFrame: (cb: FrameRequestCallback) => number;
  cancelAnimationFrame: (id: number) => void;
};

/**
 * Animation frames that run only when a test says so. `run(n, ms)` runs
 * n frames, ms apart; what a frame asks for runs in the next one.
 */
export function stubFrames() {
  const g = globalThis as unknown as FrameGlobals;
  const previous = { request: g.requestAnimationFrame, cancel: g.cancelAnimationFrame };
  const queue = new Map<number, FrameRequestCallback>();
  let nextId = 1;
  let now = 0;
  g.requestAnimationFrame = (cb) => {
    const id = nextId++;
    queue.set(id, cb);
    return id;
  };
  g.cancelAnimationFrame = (id) => {
    queue.delete(id);
  };
  return {
    run(n = 1, ms = 16) {
      for (let i = 0; i < n; i++) {
        now += ms;
        const due = Array.from(queue.values());
        queue.clear();
        for (const cb of due) cb(now);
      }
    },
    restore() {
      g.requestAnimationFrame = previous.request;
      g.cancelAnimationFrame = previous.cancel;
    },
  };
}
