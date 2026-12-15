import type { Camera, Rect } from "@/lib/geometry/bbox";
import { fitToRects } from "@/lib/whiteboard/canvas-transform";
import { keyboardHeight } from "@/lib/layout/use-visible-area";
import { isCompactBoardViewport } from "@/lib/layout/breakpoints";

/**
 * The part of the board nothing covers: the viewport less the chrome that
 * floats over its edges (a compact board's top bar and bottom row, and the
 * tool rail while it shows there), Amr standing over its corner, and the
 * on-screen keyboard. Everything that brings a place into view (Fit, the
 * double-tap fit, a Find jump, the frames and comments lists, Follow,
 * Bring all here, the edge auto-pan) fits or pans against it, so what it
 * shows never lands under a bar or under Amr.
 *
 * Only a compact board counts its chrome: there the board is the page and
 * its bars float over it. On wider screens the page layout keeps the
 * desktop's fits as they were (the whole viewport), less a keyboard.
 */

/** Marks chrome over the board, with the edge it hugs (use-stage-chrome-insets). */
export const SAFE_RECT_CHROME = "[data-board-chrome]";
/** Amr's figure (mascot-assistant), counted over a compact board. */
export const SAFE_RECT_AMR = "[data-mascot-hit]";

/** How far the chrome reaches in from each of the board's edges, px. */
export interface BoardInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export const NO_INSETS: BoardInsets = { top: 0, right: 0, bottom: 0, left: 0 };

/** A box on screen (a DOMRect's edges). */
export interface ScreenBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** One piece of chrome: its box on screen and the board edge it hugs. */
export interface ChromePiece {
  box: ScreenBox;
  edge: "top" | "bottom" | "left" | "right";
}

/** The safe rect never shrinks below this much of the board, px. */
const MIN_SIDE = 64;

function overlaps(a: ScreenBox, b: ScreenBox): boolean {
  return a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom;
}

/**
 * The chrome's insets into `viewport` (both on screen). A piece the board
 * doesn't reach under counts for nothing; one that does pushes its edge in
 * as far as it goes. `keyboardTop`, when the keyboard is up, is the
 * screen y where it starts; `visibleTop`, when the page is panned down
 * under the screen's top (iOS showing a focused field above its
 * keyboard), the screen y the visible part starts at.
 */
export function boardInsets(
  viewport: ScreenBox,
  chrome: readonly ChromePiece[],
  keyboardTop: number | null = null,
  visibleTop: number | null = null
): BoardInsets {
  const out = { ...NO_INSETS };
  for (const { box, edge } of chrome) {
    if (box.right - box.left <= 0 || box.bottom - box.top <= 0) continue;
    if (!overlaps(box, viewport)) continue;
    if (edge === "top") out.top = Math.max(out.top, box.bottom - viewport.top);
    else if (edge === "bottom") out.bottom = Math.max(out.bottom, viewport.bottom - box.top);
    else if (edge === "left") out.left = Math.max(out.left, box.right - viewport.left);
    else out.right = Math.max(out.right, viewport.right - box.left);
  }
  if (keyboardTop !== null && keyboardTop < viewport.bottom) {
    out.bottom = Math.max(out.bottom, viewport.bottom - keyboardTop);
  }
  if (visibleTop !== null && visibleTop > viewport.top) {
    out.top = Math.max(out.top, visibleTop - viewport.top);
  }
  return {
    top: Math.round(out.top),
    right: Math.round(out.right),
    bottom: Math.round(out.bottom),
    left: Math.round(out.left),
  };
}

/**
 * The safe rect in the viewport's own px (its top-left is 0,0), for a
 * viewport of `size` with `insets` taken off. Never narrower or shorter
 * than MIN_SIDE (or the board, if that is smaller): chrome that covers
 * nearly all of a tiny board leaves its middle, not nothing.
 */
export function safeRectFromInsets(size: { w: number; h: number }, insets: BoardInsets): Rect {
  const fit = (start: number, end: number, total: number) => {
    const room = total - start - end;
    const min = Math.min(MIN_SIDE, total);
    if (room >= min) return { at: start, len: room };
    // Too little room: centre the minimum between the two insets.
    const mid = start + room / 2;
    const at = Math.max(0, Math.min(total - min, mid - min / 2));
    return { at, len: min };
  };
  const x = fit(insets.left, insets.right, size.w);
  const y = fit(insets.top, insets.bottom, size.h);
  return { x: x.at, y: y.at, w: x.len, h: y.len };
}

/**
 * A camera that fits `rects` (world units) into `safe` (viewport px), with
 * `padding` (a fraction of their size) around them and zoomed in no
 * further than `maxZoom`: fitToRects into the safe rect's size, then
 * shifted so its top-left lands on the safe rect's.
 */
export function fitRectsInto(
  rects: readonly Rect[],
  safe: Rect,
  padding = 0.1,
  maxZoom?: number
): Camera | null {
  const cam = fitToRects(rects, safe.w, safe.h, padding, maxZoom);
  if (!cam) return null;
  return { x: cam.x - safe.x / cam.zoom, y: cam.y - safe.y / cam.zoom, zoom: cam.zoom };
}

/** `safe` (viewport px) as world units under `camera`. */
export function safeRectToWorld(safe: Rect, camera: Camera): Rect {
  const z = camera.zoom > 0 ? camera.zoom : 1;
  return { x: camera.x + safe.x / z, y: camera.y + safe.y / z, w: safe.w / z, h: safe.h / z };
}

function edgeOf(el: Element): ChromePiece["edge"] {
  const v = el.getAttribute("data-board-chrome");
  return v === "bottom" || v === "left" || v === "right" ? v : "top";
}

/** Amr's figure over the board: the edge of the board he stands at. */
function amrPiece(viewport: ScreenBox): ChromePiece | null {
  const el = document.querySelector(SAFE_RECT_AMR);
  if (!el) return null;
  const box = el.getBoundingClientRect();
  if (box.width <= 0 || box.height <= 0 || !overlaps(box, viewport)) return null;
  const middle = (box.top + box.bottom) / 2;
  return { box, edge: middle >= (viewport.top + viewport.bottom) / 2 ? "bottom" : "top" };
}

/** The visual viewport's top while iOS has panned the page under it (not pinch-zoomed), or null. */
function pannedTop(vv: VisualViewport | null): number | null {
  if (!vv || Math.abs((vv.scale ?? 1) - 1) > 0.01 || !(vv.offsetTop > 0)) return null;
  return vv.offsetTop;
}

/**
 * The chrome's insets into the board viewport `viewport`, read from the
 * page now: on a compact board its chrome (BOARD_CHROME_ATTR) and Amr, on
 * any board the keyboard, and the top of the page while iOS has panned it
 * out of sight above the keyboard.
 */
export function readBoardInsets(
  viewport: HTMLElement,
  compact: boolean = isCompactBoardViewport()
): BoardInsets {
  const box = viewport.getBoundingClientRect();
  const chrome: ChromePiece[] = [];
  if (compact) {
    document.querySelectorAll(SAFE_RECT_CHROME).forEach((el) => {
      chrome.push({ box: el.getBoundingClientRect(), edge: edgeOf(el) });
    });
    const amr = amrPiece(box);
    if (amr) chrome.push(amr);
  }
  const vv = typeof window === "undefined" ? null : window.visualViewport;
  const layoutH = document.documentElement.clientHeight || window.innerHeight;
  const kb = keyboardHeight(layoutH, vv);
  return boardInsets(box, chrome, kb > 0 ? layoutH - kb : null, pannedTop(vv));
}

/** An animation that ends: not a spinner's or a pulse's, which run forever. */
function ends(a: Animation): boolean {
  const end = a.effect?.getComputedTiming().endTime;
  return a.playState === "running" && Number.isFinite(Number(end));
}

/**
 * Runs `then` once the board's chrome stands where it comes to rest: a
 * frame on, or, while a piece of it is still sliding in (a sheet's
 * motion-safe animate-in), once that ends. Boxes are read with their
 * transforms, so read mid-slide a sheet is short of where it settles by
 * most of its height, or off the board altogether. Returns a cancel.
 */
export function afterBoardChromeSettles(then: () => void): () => void {
  let cancelled = false;
  const frame = requestAnimationFrame(() => {
    if (cancelled) return;
    const sliding: Animation[] = [];
    document.querySelectorAll<HTMLElement>(SAFE_RECT_CHROME).forEach((el) => {
      if (typeof el.getAnimations !== "function") return;
      sliding.push(...el.getAnimations().filter(ends));
    });
    if (sliding.length === 0) {
      then();
      return;
    }
    // Cancelled (the sheet closed mid-slide) counts as done.
    void Promise.allSettled(sliding.map((a) => a.finished)).then(() => {
      if (!cancelled) then();
    });
  });
  return () => {
    cancelled = true;
    cancelAnimationFrame(frame);
  };
}

/** The board's safe rect now, in its viewport's px, for a viewport of `size`. */
export function readBoardSafeRect(
  viewport: HTMLElement | null,
  size: { w: number; h: number },
  compact?: boolean
): Rect {
  if (!viewport) return { x: 0, y: 0, w: size.w, h: size.h };
  return safeRectFromInsets(size, readBoardInsets(viewport, compact));
}

/** The same rect on screen (client px), for the edge auto-pan. */
export function readBoardSafeClientRect(viewport: HTMLElement, compact?: boolean): ScreenBox {
  const box = viewport.getBoundingClientRect();
  const safe = safeRectFromInsets(
    { w: box.width, h: box.height },
    readBoardInsets(viewport, compact)
  );
  return {
    left: box.left + safe.x,
    top: box.top + safe.y,
    right: box.left + safe.x + safe.w,
    bottom: box.top + safe.y + safe.h,
  };
}
