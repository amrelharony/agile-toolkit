"use client";

import { useCallback } from "react";
import { fitToRects } from "@/lib/whiteboard/canvas-transform";
import { useCanvasStore } from "../use-canvas-store";

type RectLike = { x: number; y: number; w: number; h: number };

/**
 * The board's "Fit to content": pan and zoom so every object fits the
 * viewport, with the same 10% margin as Cmd+1. For ZoomControls' Fit
 * button on both the /canvas page and the guest board (which had no Fit
 * at all, as it never passed one). Does nothing on an empty board or
 * before the viewport has been measured.
 */
export function useFitToContent(
  objects: readonly RectLike[],
  viewportSize: { w: number; h: number }
): () => void {
  const setCamera = useCanvasStore((s) => s.setCamera);
  const { w, h } = viewportSize;
  return useCallback(() => {
    if (objects.length === 0 || w === 0) return;
    const rects = objects.map((o) => ({ x: o.x, y: o.y, w: o.w, h: o.h }));
    const camera = fitToRects(rects, w, h, 0.1);
    if (camera) setCamera(camera);
  }, [objects, w, h, setCamera]);
}
