"use client";

import { useCallback, useEffect, useRef, type RefObject } from "react";
import { useGesture } from "@use-gesture/react";
import { panBy, zoomAt, fitToRects } from "@/lib/whiteboard/canvas-transform";
import { screenToWorld, type Camera, type Vec2 } from "@/lib/geometry/bbox";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { contentRects } from "../lib/selection-box";
import {
  DOUBLE_TAP_MS,
  DOUBLE_TAP_PX,
  DRAG_SLOP_PX,
  LONG_PRESS_MS,
  LONG_PRESS_SLOP_PX,
  TOUCH_DBLCLICK_SHADOW_MS,
} from "../lib/gesture-constants";
import { doubleTapTarget } from "../lib/board-hit-test";
import { fingerOnlyPans, ignoresTouch, inPalmWindow } from "../lib/palm-rejection";
import { createFingersTap } from "../lib/fingers-tap";

/**
 * Multi-touch gestures for the canvas viewport.
 *
 * Wires `@use-gesture/react` to the existing viewport ref so tablet users
 * get the gestures they expect:
 *
 *  - Pinch — zoom-to-pinch-centre, reusing `zoomAt` so the math matches
 *    the wheel-zoom code path exactly.
 *  - Two-finger drag — pan, reusing `panBy`. @use-gesture treats ANY
 *    two-finger contact as a pinch, so the pan lives inside `onPinch`
 *    (see `pinchCamera`): the pinch follows its centre as it moves.
 *    Single-finger drag is deliberately NOT consumed here: the pointer
 *    machine owns it (a finger on bare board pans, on an object drags).
 *    A pinch that joins a running one-finger pan starts from the camera
 *    that pan reached, so the board doesn't jump at the hand-over.
 *  - Two fingers tapped together undo, three redo (`onFingersTap`,
 *    lib/fingers-tap). A pinch moves nothing until it has moved a little
 *    itself (PINCH_START_PX), so such a tap leaves the board where it was.
 *
 * Double-tap and long-press are NOT routed through @use-gesture/react —
 * its `onDoubleClick` registers an `addEventListener("doubleclick", ...)`
 * listener (the real DOM event is `dblclick`), so the handler never
 * fires. Likewise its `onContextMenu` is unreliable on Android Chrome
 * when `touch-action: none` is set. Both are implemented as manual
 * pointer-based timers inside this hook.
 *
 * Mouse and pen events are not consumed by the gesture recognizers:
 * every callback bails when `event.pointerType !== "touch"`. Pinch + pan
 * are also gated on no pen being down, nor lifted under 500 ms ago
 * (lib/palm-rejection), so accidental palm touches during stylus inking
 * don't zoom / pan the board; fingers that met that window stay a palm's
 * until they all lift, so a palm still resting once it ends takes nothing
 * up when it shifts (PALM_GESTURE). Once a pen has been seen on the board, a
 * finger's press starts neither the long-press nor a double-tap; a pen's
 * hold is the long-press then (`pen` in TouchLongPress), its double-tap
 * the browser's dblclick.
 *
 * `eventOptions: { passive: false }` is required so the recognizers can
 * preventDefault and stop the OS from scrolling / page-pinching the
 * board (useBoardPinchGuard does the same for Safari's own pinch events;
 * the rest of the page keeps browser zoom).
 *
 * A long-press asks `onLongPress` first: the pointer machine takes one
 * on bare board (its menu opens on release). Anything else gets the
 * marked `contextmenu` the object menu opens on. A double-tap is read
 * from what lies under the finger (lib/board-hit-test: the element its
 * second press hit, else the board in world space): an object goes to
 * `onObjectDoubleTap` (it edits), bare board fits.
 *
 * The double-tap and long-press thresholds live in lib/gesture-constants.
 */

/** Where a pinch began: the camera then and the pinch centre (viewport px). */
export interface PinchStart {
  camera: Camera;
  focal: Vec2;
}

/**
 * The camera for one pinch frame. Pans by how far the pinch centre has
 * moved since the gesture began, then zooms about where the centre is
 * now — so the board point that was under the fingers stays under them
 * while they spread AND while they slide together (two-finger pan).
 *
 * Derived from the gesture's START rather than applied as a per-event
 * delta to the live camera: the camera reaches React through a
 * rAF-throttled setter and both fingers' pointermoves land in the same
 * frame, so a delta added to the not-yet-updated camera would drop every
 * other step (the board would pan at about half the finger speed).
 */
export function pinchCamera(start: PinchStart, focal: Vec2, scale: number): Camera {
  const panned = panBy(start.camera, focal.x - start.focal.x, focal.y - start.focal.y);
  return zoomAt(panned, focal, start.camera.zoom * scale);
}

/** A pinch moves the board once its centre has moved this far, px… */
const PINCH_START_PX = 4;
/** …or its fingers have spread or closed by this share. */
const PINCH_START_SCALE = 0.015;

/**
 * A pinch made with fingers: touch pointer events, or touch events where
 * @use-gesture falls back to them. Ctrl+wheel and trackpad pinches arrive
 * as wheel or gesture events and don't count.
 */
function isTouchPinch(event: unknown): boolean {
  if (!event || typeof event !== "object") return false;
  if ((event as PointerEvent).pointerType === "touch") return true;
  return "touches" in event;
}

/**
 * Controls that sit on the board (the selection bar, buttons inside
 * widgets, text fields). A press on one is the control's, not a board
 * gesture: two quick taps on Duplicate must not also fit the board, and
 * holding a swatch must not open the actions menu. `data-board-control`
 * marks more that is a control as a whole: a widget's row of buttons (a
 * vote's options, a timer's), gaps and all, and a table while one of its
 * cells is edited (its taps move the editor, table-object).
 */
const BOARD_CONTROL_SELECTOR =
  'button, a[href], input, textarea, select, [contenteditable="true"], [role="toolbar"], [role="menu"], [data-board-control]';

function isBoardControl(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(BOARD_CONTROL_SELECTOR) !== null;
}

/** The synthetic `contextmenu` events a touch long-press dispatched. */
const longPressEvents = new WeakSet<Event>();

/**
 * The memo of a pinch (or a two-finger drag) that met a pen or its palm
 * window: it moves nothing for the rest of its life, even once the window
 * is over and the palm still rests there (lib/palm-rejection).
 */
const PALM_GESTURE = Symbol("palm gesture");

/**
 * True for the `contextmenu` this hook dispatches for a touch long-press;
 * false for a mouse right-click, which keeps the browser's own menu (so
 * desktop behaviour is unchanged).
 */
export function isCanvasLongPress(e: Event): boolean {
  return longPressEvents.has(e);
}

/** Dispatch the long-press `contextmenu` on `target` at a screen point. */
export function dispatchCanvasLongPress(target: EventTarget, clientX: number, clientY: number) {
  const ev = new MouseEvent("contextmenu", {
    bubbles: true,
    cancelable: true,
    clientX,
    clientY,
    button: 2,
  });
  longPressEvents.add(ev);
  target.dispatchEvent(ev);
}

/**
 * No mouse press or click follows the finger lifting now (the browser
 * makes them from its touchend, just after pointerup): what opens on the
 * lift would take them as a press outside it, and close again.
 */
export function noClickAfterLift(): void {
  const stop = (e: TouchEvent) => {
    if (e.cancelable) e.preventDefault();
  };
  window.addEventListener("touchend", stop, { capture: true, once: true, passive: false });
  window.setTimeout(() => window.removeEventListener("touchend", stop, true), 100);
}

/** A finger (or a pen) held still for the long-press time, in client px. */
export interface TouchLongPress {
  pointerId: number;
  clientX: number;
  clientY: number;
  /** A pen's hold: the pointer machine has its own marquee or drag to end. */
  pen?: true;
}

/**
 * How far a press may wander and still be held: a finger's 8 px, a pen's
 * 4 (past that its drag or marquee has begun).
 */
const holdSlopPx = (pointerType: string) =>
  pointerType === "pen" ? Math.min(LONG_PRESS_SLOP_PX, DRAG_SLOP_PX.pen) : LONG_PRESS_SLOP_PX;

export function useCanvasTouchGestures(params: {
  viewportRef: RefObject<HTMLDivElement | null>;
  viewportRectRef: RefObject<DOMRect | null>;
  camera: Camera;
  /** Its `flush`, when it has one, lands a one-finger pan's last frame
   * before a pinch reads the camera it starts from. */
  throttledSetCamera: ((c: Camera) => void) & { flush?: () => void };
  setCamera: (c: Camera) => void;
  objects: readonly WhiteboardObject[];
  viewportSize: { w: number; h: number };
  presentationFrameIndex: number | null;
  /** Set of pointerIds of pens in contact. Pinch / pan are suppressed
   * while non-empty so palm touches during inking don't navigate. */
  anyPenActiveRef: React.MutableRefObject<Set<number>>;
  /** The selection: a selected frame's body is the frame's to a double-tap. */
  selection?: readonly string[];
  /** The live camera (the store's), newer than `camera` mid-gesture. */
  getCamera?: () => Camera;
  /** A finger held still on the board for the long-press time. True when
   * the caller took it; otherwise the marked `contextmenu` goes out. */
  onLongPress?: (p: TouchLongPress) => boolean;
  /** A double-tap on an object, with the board point it landed on. */
  onObjectDoubleTap?: (id: string, world: Vec2) => void;
  /** A double-tap on bare board, with the board point it landed on; fits
   * every object when not given. */
  fit?: (world: Vec2) => void;
  /** Two or more fingers tapped the board together (lib/fingers-tap). */
  onFingersTap?: (fingers: number) => void;
}): {
  /** Drops the pending long-press and double-tap (a pinch took over). */
  cancelPress: () => void;
  /** Whether this finger's press came right after a tap in the same
   * place: moved instead of lifted, it zooms (the pointer machine). */
  isSecondTap: (pointerId: number) => boolean;
} {
  const {
    viewportRef,
    viewportRectRef,
    camera,
    throttledSetCamera,
    setCamera,
    objects,
    viewportSize,
    presentationFrameIndex,
    anyPenActiveRef,
    selection,
    getCamera,
    onLongPress,
    onObjectDoubleTap,
    fit,
    onFingersTap,
  } = params;

  // Camera + objects in refs so the gesture handlers (which `useGesture`
  // memoises) always read the latest value without re-binding on every
  // camera tick.
  const cameraRef = useRef(camera);
  cameraRef.current = camera;
  const objectsRef = useRef(objects);
  objectsRef.current = objects;
  const sizeRef = useRef(viewportSize);
  sizeRef.current = viewportSize;
  const presentationRef = useRef(presentationFrameIndex);
  presentationRef.current = presentationFrameIndex;
  const selectionRef = useRef(selection);
  selectionRef.current = selection;
  const getCameraRef = useRef(getCamera);
  getCameraRef.current = getCamera;
  const onLongPressRef = useRef(onLongPress);
  onLongPressRef.current = onLongPress;
  const onObjectDoubleTapRef = useRef(onObjectDoubleTap);
  onObjectDoubleTapRef.current = onObjectDoubleTap;
  const fitRef = useRef(fit);
  fitRef.current = fit;
  const onFingersTapRef = useRef(onFingersTap);
  onFingersTapRef.current = onFingersTap;
  const setCameraRef = useRef(setCamera);
  setCameraRef.current = setCamera;
  // The fingers down now include a palm: one landed while a pen was down
  // or in its palm window, or a pen landed beside them. Until they have
  // all lifted, they pinch and pan nothing, however long they rest there
  // after the window: the window alone would let a still palm take the
  // board the moment it shifts (set and cleared by the listeners below).
  const palmFingersRef = useRef(false);
  /**
   * A pinch or drag frame a palm makes: once one is, a finger's gesture
   * stays the palm's to its end (its memo is PALM_GESTURE). Only fingers
   * mark the fingers down as a palm; a Ctrl+wheel or trackpad pinch just
   * waits out the window, as before, its memo left as it was.
   */
  const palmGesture = (memo: unknown, touch: boolean): boolean => {
    if (touch && memo === PALM_GESTURE) return true;
    const palmNow = anyPenActiveRef.current.size > 0 || inPalmWindow();
    if (!touch) return palmNow;
    if (palmNow) palmFingersRef.current = true;
    return palmFingersRef.current;
  };

  useGesture(
    {
      onPinch: ({ origin, offset: [scale], event, first, memo }) => {
        if (presentationRef.current !== null) return memo;
        // Ctrl+wheel, and a trackpad's pinch in Chrome and Firefox, which
        // comes as one: the wheel's (use-pan-zoom-controls). Both used to
        // act on it, at different speeds.
        if (event?.type === "wheel") return memo;
        const touch = isTouchPinch(event);
        if (palmGesture(memo, touch)) return touch ? PALM_GESTURE : memo;
        const pt = (event as PointerEvent)?.pointerType;
        if (pt && pt !== "touch") return memo;
        const rect = viewportRectRef.current;
        if (!rect) return memo;
        const focal = {
          x: origin[0] - rect.left,
          y: origin[1] - rect.top,
        };
        // `offset[0]` is the cumulative scale since the gesture started
        // (reset to 1 per gesture via `pinch.from` below — WITHOUT the
        // reset, @use-gesture carries offset across gestures, and
        // `startZoom * scale` re-applied the previous pinch's total on
        // the first event of every NEW pinch: zoom 2 jumped straight to
        // 4 the moment a second pinch registered). On the first event
        // we capture the starting camera and centre; every event then
        // derives the camera from that start — zoom by the per-gesture
        // factor, pan by how far the centre has travelled.
        let start = memo as (PinchStart & { moving?: boolean }) | undefined;
        if (first || !start) {
          // From the camera a one-finger pan has reached, its last
          // (throttled) frame landed first: the rendered camera can be a
          // frame behind, and the board would jump back by that much.
          throttledSetCamera.flush?.();
          start = { camera: getCameraRef.current?.() ?? cameraRef.current, focal };
        }
        // Only fingers pan. @use-gesture also reports Safari's trackpad
        // pinches (its gesture events, no pointerType) with the cursor as
        // the origin: those keep zooming about the cursor where it is now,
        // so a cursor that drifts mid-zoom doesn't drag the board along.
        if (isTouchPinch(event)) {
          if (!start.moving) {
            const moved = Math.hypot(focal.x - start.focal.x, focal.y - start.focal.y);
            if (moved < PINCH_START_PX && Math.abs(scale - 1) < PINCH_START_SCALE) return start;
            start.moving = true;
          }
          throttledSetCamera(pinchCamera(start, focal, scale));
        } else {
          throttledSetCamera(zoomAt(cameraRef.current, focal, start.camera.zoom * scale));
        }
        return start;
      },
      // Fallback only: while two fingers are down @use-gesture reports
      // `pinching` and onPinch above does the pan. This branch runs only
      // if a two-finger drag ever arrives without an active pinch, so the
      // two never move the camera for the same event.
      onDrag: ({ delta: [dx, dy], touches, event, pinching, memo }) => {
        if (presentationRef.current !== null) return memo;
        if (pinching) return memo;
        const pt = (event as PointerEvent)?.pointerType;
        if (pt && pt !== "touch") return memo;
        if (palmGesture(memo, true)) return PALM_GESTURE;
        if (touches !== 2) return memo;
        throttledSetCamera(panBy(cameraRef.current, dx, dy));
        return memo;
      },
    },
    {
      target: viewportRef as unknown as RefObject<EventTarget>,
      eventOptions: { passive: false },
      // `from` resets the pinch offset to 1 at every gesture start so
      // `offset[0]` is the scale ratio of THIS pinch only. The library
      // default carries offset across gestures (and even across wheel
      // zooms in between), which both double-applied old pinches and —
      // once the cumulative offset hit scaleBounds.max — froze pinch
      // zoom entirely. scaleBounds now bounds the per-gesture ratio.
      pinch: {
        from: () => [1, 0] as [number, number],
        scaleBounds: { min: 0.1, max: 8 },
        rubberband: true,
      },
      drag: { filterTaps: true, threshold: 4 },
    }
  );

  // Manual double-tap + long-press detection. We can't use
  // @use-gesture/react for either: its `onDoubleClick` registers for the
  // non-existent `"doubleclick"` event, and Android Chrome with
  // `touch-action: none` suppresses the native `contextmenu` long-press
  // synthesis. So we listen for pointerdown / pointerup directly and
  // measure timings here. The press lives in refs so `cancelPress` (the
  // pointer machine's pinch cancel) can drop it from outside.
  const pressRef = useRef<{
    x: number;
    y: number;
    pointerId: number;
    pointerType: string;
    /** The element the press landed on. */
    target: EventTarget | null;
  } | null>(null);
  const timerRef = useRef<number | null>(null);
  const lastTapRef = useRef<{ x: number; y: number; t: number } | null>(null);
  /** The finger whose press followed a tap in the same place (isSecondTap). */
  const secondTapRef = useRef<number | null>(null);
  // A finger's press only: a pen's hold is never a pinch's to take (two
  // touches under a pen are its palm, lib/palm-rejection).
  const cancelPress = useCallback(() => {
    lastTapRef.current = null;
    if (pressRef.current?.pointerType === "pen") return;
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    pressRef.current = null;
  }, []);

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;

    // Fingers on the screen. A finger that lands beside another is a
    // pinch's, never a tap or a long-press of its own, even when the
    // first one is on a control and has no press here.
    const touches = new Set<number>();
    const fingers = createFingersTap();
    // When the last double-tap was handled, for the dblclick shadow.
    let lastDoubleTap = -Infinity;

    const clearLongPress = () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      pressRef.current = null;
    };

    const fireFitToContent = (world: Vec2) => {
      if (presentationRef.current !== null) return;
      if (fitRef.current) {
        fitRef.current(world);
        return;
      }
      const objs = objectsRef.current;
      const size = sizeRef.current;
      if (objs.length === 0 || size.w === 0) {
        setCameraRef.current({ x: 0, y: 0, zoom: 1 });
        return;
      }
      const rects = contentRects(objs);
      const fitted = fitToRects(rects, size.w, size.h, 0.1);
      if (fitted) setCameraRef.current(fitted);
    };

    // A double-tap edits the object under the finger, or fits on bare
    // board. Read from what its second press landed on (a connector's
    // stroke, a text box grown past its stored height), else the board:
    // a frame's body is bare board until the frame is selected.
    const onDoubleTap = (clientX: number, clientY: number, pressed: EventTarget | null) => {
      const onObject = onObjectDoubleTapRef.current;
      const rect = viewportRectRef.current ?? el.getBoundingClientRect();
      const cam = getCameraRef.current?.() ?? cameraRef.current;
      const world = screenToWorld({ x: clientX - rect.left, y: clientY - rect.top }, cam);
      if (onObject) {
        const hit = doubleTapTarget(objectsRef.current, world, selectionRef.current ?? [], pressed);
        if (hit) {
          onObject(hit.id, world);
          return;
        }
      }
      fireFitToContent(world);
    };

    // The press is held: after LONG_PRESS_MS still, the pointer machine
    // takes it (a hold on bare board, its own menu opening as the pointer
    // lifts), or a marked contextmenu goes to what it's on.
    const startHold = (e: PointerEvent) => {
      clearLongPress();
      pressRef.current = {
        x: e.clientX,
        y: e.clientY,
        pointerId: e.pointerId,
        pointerType: e.pointerType,
        target: e.target,
      };
      const pressTarget = e.target;
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        pressRef.current = null;
        lastTapRef.current = null;
        // The pointer machine takes a hold on bare board (its own menu
        // opens when the finger lifts).
        const p: TouchLongPress = {
          pointerId: e.pointerId,
          clientX: e.clientX,
          clientY: e.clientY,
          ...(e.pointerType === "pen" ? { pen: true as const } : {}),
        };
        if (onLongPressRef.current?.(p)) return;
        // Dispatch a marked contextmenu at the touch position. It bubbles
        // to the viewport, where the board's long-press menu
        // (CanvasObjectMenu) opens for the selection the press made. Only
        // a target inside the board: anything else would never reach it.
        const hit =
          typeof document.elementFromPoint === "function"
            ? document.elementFromPoint(e.clientX, e.clientY)
            : null;
        const inBoard = (t: EventTarget | null): t is Node => t instanceof Node && el.contains(t);
        const target = inBoard(hit) ? hit : inBoard(pressTarget) ? pressTarget : el;
        dispatchCanvasLongPress(target, e.clientX, e.clientY);
      }, LONG_PRESS_MS);
    };

    const onDown = (e: PointerEvent) => {
      // A pen's hold opens the menus as a finger's does: once a pen has
      // been seen on the board, a finger's doesn't, and the pen is how
      // they're reached. Its double-tap is the browser's dblclick, so it
      // registers no tap here. A mouse right-clicks.
      if (e.pointerType === "pen") {
        // The fingers it lands beside are the hand that holds it.
        if (touches.size > 0) palmFingersRef.current = true;
        if (!isBoardControl(e.target)) startHold(e);
        return;
      }
      if (e.pointerType !== "touch") return;
      if (e.isPrimary) {
        touches.clear();
        palmFingersRef.current = false;
      }
      touches.delete(e.pointerId);
      const another =
        touches.size > 0 ||
        (pressRef.current !== null && pressRef.current.pointerId !== e.pointerId);
      touches.add(e.pointerId);
      fingers.down(e.pointerId, e.clientX, e.clientY, performance.now());
      secondTapRef.current = null;
      if (ignoresTouch(e.pointerType)) palmFingersRef.current = true;
      if (palmFingersRef.current || presentationRef.current !== null || isBoardControl(e.target)) {
        fingers.spoil();
      }
      // Don't compete with pinch / pan: if another touch is already
      // down, abort any pending long-press and reset double-tap.
      if (another) {
        cancelPress();
        return;
      }
      // The board's controls have their own; a palm under a pen holds
      // nothing, and once a pen has been seen on the board neither does a
      // finger (lib/palm-rejection).
      if (
        isBoardControl(e.target) ||
        ignoresTouch(e.pointerType) ||
        fingerOnlyPans(e.pointerType)
      ) {
        lastTapRef.current = null;
        return;
      }
      const tap = lastTapRef.current;
      if (
        tap &&
        performance.now() - tap.t <= DOUBLE_TAP_MS &&
        Math.hypot(e.clientX - tap.x, e.clientY - tap.y) <= DOUBLE_TAP_PX
      ) {
        secondTapRef.current = e.pointerId;
      }
      startHold(e);
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerType === "touch") fingers.move(e.pointerId, e.clientX, e.clientY);
      const press = pressRef.current;
      if (!press || e.pointerId !== press.pointerId) return;
      const dx = e.clientX - press.x;
      const dy = e.clientY - press.y;
      if (Math.hypot(dx, dy) > holdSlopPx(press.pointerType)) {
        // Finger drifted — not a long-press; also disqualifies the
        // touch as a tap for double-tap purposes.
        clearLongPress();
        lastTapRef.current = null;
      }
    };

    const onUp = (e: PointerEvent) => {
      // A pen lifting before its hold: no tap to count.
      if (e.pointerType === "pen") {
        if (pressRef.current?.pointerId === e.pointerId) clearLongPress();
        return;
      }
      if (e.pointerType !== "touch") return;
      // The press is set only while this touch may still be a tap. If
      // the long-press timer already fired, its callback cleared it, so
      // this early-returns and no tap is registered — that's intentional.
      const origin = pressRef.current;
      if (!origin || e.pointerId !== origin.pointerId) return;
      clearLongPress();
      // Only register a tap if we never moved past the slop threshold.
      const dx = e.clientX - origin.x;
      const dy = e.clientY - origin.y;
      if (Math.hypot(dx, dy) > LONG_PRESS_SLOP_PX) {
        lastTapRef.current = null;
        return;
      }
      const now = performance.now();
      const lastTap = lastTapRef.current;
      if (lastTap && now - lastTap.t <= DOUBLE_TAP_MS) {
        const ddx = e.clientX - lastTap.x;
        const ddy = e.clientY - lastTap.y;
        if (Math.hypot(ddx, ddy) <= DOUBLE_TAP_PX) {
          lastTapRef.current = null;
          lastDoubleTap = now;
          onDoubleTap(e.clientX, e.clientY, origin.target);
          return;
        }
      }
      lastTapRef.current = { x: e.clientX, y: e.clientY, t: now };
    };

    const onCancel = (e: PointerEvent) => {
      if (pressRef.current && e.pointerId !== pressRef.current.pointerId) return;
      clearLongPress();
      lastTapRef.current = null;
    };

    // Lifts arrive on the window wherever the finger is (capture can move
    // them off the board).
    const onLift = (e: PointerEvent) => {
      if (e.pointerType !== "touch") return;
      touches.delete(e.pointerId);
      if (e.type === "pointercancel" || palmFingersRef.current) fingers.spoil();
      const tapped = fingers.up(e.pointerId, performance.now());
      // The palm's fingers have all lifted: the next ones are a hand's.
      if (touches.size === 0) palmFingersRef.current = false;
      if (tapped > 0) onFingersTapRef.current?.(tapped);
    };

    // The browser's own dblclick for a double-tap handled above: the
    // object under the finger mustn't run its desktop double-click too.
    const onDblClick = (e: MouseEvent) => {
      if (performance.now() - lastDoubleTap > TOUCH_DBLCLICK_SHADOW_MS) return;
      e.stopPropagation();
      e.preventDefault();
    };

    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onCancel);
    el.addEventListener("dblclick", onDblClick, true);
    window.addEventListener("pointerup", onLift, true);
    window.addEventListener("pointercancel", onLift, true);
    return () => {
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onCancel);
      el.removeEventListener("dblclick", onDblClick, true);
      window.removeEventListener("pointerup", onLift, true);
      window.removeEventListener("pointercancel", onLift, true);
      clearLongPress();
      lastTapRef.current = null;
    };
  }, [viewportRef, viewportRectRef, cancelPress]);

  // Belt-and-braces: even with `touch-action: none` on the viewport,
  // browsers vary on whether they suppress the system context-menu
  // (long-press) by default. Force it off — our manual long-press
  // dispatches its own marked contextmenu at the right position.
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const block = (e: MouseEvent) => {
      // Touch-originated contextmenu (the OS long-press) — suppress so
      // the browser's text-selection menu doesn't fight our flow.
      // Right-click from mouse still bubbles normally.
      // The PointerEvent that triggered may not be available here, so
      // distinguish by `e.button === 0` (touch-originated contextmenu)
      // vs `e.button === 2` (right-click).
      if (e.button === 0) e.preventDefault();
    };
    el.addEventListener("contextmenu", block);
    return () => el.removeEventListener("contextmenu", block);
  }, [viewportRef]);

  const isSecondTap = useCallback((pointerId: number) => secondTapRef.current === pointerId, []);

  return { cancelPress, isSecondTap };
}
