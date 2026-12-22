"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import type { Rect, Vec2 } from "@/lib/geometry/bbox";
import { useCanvasStore } from "../use-canvas-store";

/**
 * Where pasted text lands when the paste names no point of its own (Cmd+V,
 * the More sheet's Paste), as a board point: under a mouse or a pen
 * hovering the board, else the middle of the part of the view nothing
 * covers (`getSafeRect`, lib/board-safe-rect), clear of a compact board's
 * bars and Amr. A finger hovers nothing, so a touch press forgets the
 * point; so does leaving the board. `middle` skips the pointer: for what a
 * dialog adds, its button far from where the objects should go.
 */
export function usePastePoint(
  viewportRef: RefObject<HTMLElement | null>,
  getSafeRect: () => Rect
): (middle?: boolean) => Vec2 | null {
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

  return useCallback(
    (middle = false) => {
      const el = viewportRef.current;
      if (!el) return null;
      const { camera } = useCanvasStore.getState();
      const z = camera.zoom > 0 && Number.isFinite(camera.zoom) ? camera.zoom : 1;
      const box = el.getBoundingClientRect();
      const at = middle ? null : hover.current;
      if (
        at &&
        at.x >= box.left &&
        at.x <= box.left + box.width &&
        at.y >= box.top &&
        at.y <= box.top + box.height
      ) {
        return { x: camera.x + (at.x - box.left) / z, y: camera.y + (at.y - box.top) / z };
      }
      const safe = safeRef.current();
      return { x: camera.x + (safe.x + safe.w / 2) / z, y: camera.y + (safe.y + safe.h / 2) / z };
    },
    [viewportRef]
  );
}
