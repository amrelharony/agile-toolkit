"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from "react";
import { aabbIntersect, pointInRect, type Rect, type Vec2 } from "@/lib/geometry/bbox";
import { useCanvasStore } from "../use-canvas-store";

/**
 * Where pasted text lands when the paste names no point of its own (Cmd+V,
 * the More sheet's Paste), as a board point: under a mouse or a pen
 * hovering the board, else the middle of the part of the view nothing
 * covers (`getSafeRect`, lib/board-safe-rect), clear of a compact board's
 * bars and Amr. A finger hovers nothing, so a touch press forgets the
 * point; so does leaving the board. `middle` skips the pointer: for what a
 * dialog adds, its button far from where the objects should go.
 *
 * `forCopies` says where the board's own objects paste, given the box their
 * originals stood in: a point for their middle, or null for right beside
 * the originals, as a duplicate. Under a pointer that is somewhere else on
 * the board; in the middle of the view when the originals are out of it
 * (another board's, or scrolled away). The same place again steps down and
 * right, so a second paste doesn't hide the first.
 */
export interface PastePoint {
  (middle?: boolean): Vec2 | null;
  forCopies: (originals: Rect) => Vec2 | null;
}

/** How far each paste in the same place is from the one before, board px. */
const AGAIN = 24;

export function usePastePoint(
  viewportRef: RefObject<HTMLElement | null>,
  getSafeRect: () => Rect
): PastePoint {
  const hover = useRef<{ x: number; y: number } | null>(null);
  const safeRef = useRef(getSafeRect);
  useLayoutEffect(() => {
    safeRef.current = getSafeRect;
  });

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const onPointer = (e: PointerEvent) => {
      hover.current = e.pointerType === "touch" ? null : { x: e.clientX, y: e.clientY };
    };
    const onLeave = () => {
      hover.current = null;
    };
    el.addEventListener("pointermove", onPointer);
    el.addEventListener("pointerdown", onPointer);
    el.addEventListener("pointerleave", onLeave);
    return () => {
      el.removeEventListener("pointermove", onPointer);
      el.removeEventListener("pointerdown", onPointer);
      el.removeEventListener("pointerleave", onLeave);
    };
  }, [viewportRef]);

  const last = useRef<{ at: Vec2; times: number } | null>(null);

  return useMemo(() => {
    const read = (middle: boolean): { at: Vec2; hovered: boolean; view: Rect } | null => {
      const el = viewportRef.current;
      if (!el) return null;
      const { camera } = useCanvasStore.getState();
      const z = camera.zoom > 0 && Number.isFinite(camera.zoom) ? camera.zoom : 1;
      const box = el.getBoundingClientRect();
      const view = { x: camera.x, y: camera.y, w: box.width / z, h: box.height / z };
      const at = middle ? null : hover.current;
      if (
        at &&
        at.x >= box.left &&
        at.x <= box.left + box.width &&
        at.y >= box.top &&
        at.y <= box.top + box.height
      ) {
        const x = camera.x + (at.x - box.left) / z;
        const y = camera.y + (at.y - box.top) / z;
        return { at: { x, y }, hovered: true, view };
      }
      const safe = safeRef.current();
      const x = camera.x + (safe.x + safe.w / 2) / z;
      const y = camera.y + (safe.y + safe.h / 2) / z;
      return { at: { x, y }, hovered: false, view };
    };
    const point = (middle = false) => read(middle)?.at ?? null;
    const forCopies = (originals: Rect): Vec2 | null => {
      const found = read(false);
      if (!found) return null;
      const { at, hovered, view } = found;
      if (hovered ? pointInRect(at, originals) : aabbIntersect(originals, view)) {
        last.current = null;
        return null;
      }
      const again = last.current?.at.x === at.x && last.current.at.y === at.y;
      const times = again ? last.current!.times + 1 : 0;
      last.current = { at, times };
      return { x: at.x + AGAIN * times, y: at.y + AGAIN * times };
    };
    return Object.assign(point, { forCopies });
  }, [viewportRef]);
}
