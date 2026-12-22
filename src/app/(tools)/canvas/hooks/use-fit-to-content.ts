"use client";

import { useCallback } from "react";
import { fitToRects } from "@/lib/whiteboard/canvas-transform";
import { useCanvasStore } from "../use-canvas-store";
import { contentRects } from "../lib/selection-box";
import { useBoardViewApi } from "./use-canvas-shortcuts";

type RectLike = { type?: string; x: number; y: number; w: number; h: number };

/**
 * The board's "Fit to content": pan and zoom so every object fits the
 * viewport, with the same 10% margin as Cmd+1. For ZoomControls' Fit
 * button on both the /canvas page and the guest board (which had no Fit
 * at all, as it never passed one), and the action bar's and Board menu's
 * Fit. Does nothing on an empty board or before the viewport has been
 * measured.
 *
 * With a board open it is the board's own fit (useBoardViewApi), the one
 * Cmd+1 runs: into the board's safe rect (lib/board-safe-rect), so on a
 * compact board nothing lands under its bars or Amr. The whole-viewport
 * fit here is only for a page whose board hasn't published one yet.
 */
export function useFitToContent(
  objects: readonly RectLike[],
  viewportSize: { w: number; h: number }
): () => void {
  const setCamera = useCanvasStore((s) => s.setCamera);
  const view = useBoardViewApi();
  const { w, h } = viewportSize;
  return useCallback(() => {
    if (objects.length === 0 || w === 0) return;
    if (view) {
      view.fitToContent();
      return;
    }
    const camera = fitToRects(contentRects(objects), w, h, 0.1);
    if (camera) setCamera(camera);
  }, [objects, w, h, setCamera, view]);
}
