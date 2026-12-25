"use client";

import { useEffect } from "react";
import { fitToRects } from "@/lib/whiteboard/canvas-transform";
import { CANVAS_BOARD_ATTR, controlOwnsKey } from "@/lib/whiteboard/keyboard";
import type { Camera } from "@/lib/geometry/bbox";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useCanvasStore } from "../use-canvas-store";
import { usePresentFullScreen } from "./use-present-full-screen";

/** Kept round a slide, as a part of its size. */
const SLIDE_MARGIN = 0.03;
/** Kept under a slide for the bar on a touch screen, px. */
const TOUCH_BAR_ROOM = 76;

type FrameLike = { x: number; y: number; w: number; h: number };

/**
 * Drives presentation-mode frame walkthrough.
 *
 * Two effects bundled together because they share a "presenting?"
 * trigger and would otherwise live as a coordinated pair in the
 * parent component:
 *
 *  1. **Fit-to-frame** — whenever `presentationFrameIndex` changes,
 *     fit the camera to the corresponding frame, near the edges of the
 *     screen it fills (hooks/use-present-full-screen).
 *     Bails out before the viewport size is known to avoid a
 *     zero-size fit.
 *
 *  2. **Keyboard navigation** — while `presentationFrameIndex !== null`,
 *     window-level ArrowRight/Space advance, ArrowLeft backs up, Esc
 *     exits. The handler stops propagation so the canvas's own
 *     keyboard shortcuts (nudge / cancel) don't fire in parallel.
 *
 * Inputs typed by minimal shapes (the frame just needs x/y/w/h) so
 * this hook stays decoupled from the WhiteboardObject union.
 */
export function usePresentationMode(params: {
  presentationFrameIndex: number | null;
  orderedFrames: readonly FrameLike[];
  size: { w: number; h: number };
  setCamera: (cam: Camera) => void;
  setPresentationFrameIndex: (i: number | null) => void;
}) {
  const { presentationFrameIndex, orderedFrames, size, setCamera, setPresentationFrameIndex } =
    params;

  // A board with no frames says so where it stands (presentation-mode).
  const presenting = presentationFrameIndex !== null && orderedFrames.length > 0;
  const coarse = useMediaQuery("(pointer: coarse)");
  usePresentFullScreen(presenting, () => setPresentationFrameIndex(null));

  // The slides are the board without its tools: nothing selected or open
  // for editing. When they end the board is where it was, and focus is back
  // on what started them: the button pressed goes with the board's bars
  // while they run, so the board has focus, a Tab away from their own bar.
  useEffect(() => {
    if (!presenting) return;
    const { camera, clearSelection, setEditingObjectId } = useCanvasStore.getState();
    clearSelection();
    setEditingObjectId(null);
    const board = () => document.querySelector<HTMLElement>(`[${CANVAS_BOARD_ATTR}]`);
    const from = document.activeElement;
    board()?.focus({ preventScroll: true });
    return () => {
      setCamera(camera);
      const at = document.activeElement;
      if (at && at !== document.body && at !== board()) return;
      const back = from instanceof HTMLElement && from !== document.body && from.isConnected;
      (back ? from : board())?.focus({ preventScroll: true });
    };
  }, [presenting, setCamera]);

  // The slide shown was the last, and its frame went (deleted in another
  // tab, or by someone else): the one that's last now.
  const count = orderedFrames.length;
  useEffect(() => {
    if (presentationFrameIndex !== null && count > 0 && presentationFrameIndex >= count) {
      setPresentationFrameIndex(count - 1);
    }
  }, [presentationFrameIndex, count, setPresentationFrameIndex]);

  // Whenever presentationFrameIndex changes, fit the camera to that frame.
  // On a touch screen the bar stays, so the frame keeps clear of it.
  useEffect(() => {
    if (presentationFrameIndex === null) return;
    if (size.w === 0) return;
    const frame = orderedFrames[presentationFrameIndex];
    if (!frame) return;
    const cam = fitToRects(
      [{ x: frame.x, y: frame.y, w: frame.w, h: frame.h }],
      size.w,
      size.h - (coarse ? TOUCH_BAR_ROOM : 0),
      SLIDE_MARGIN
    );
    if (cam) setCamera(cam);
  }, [presentationFrameIndex, orderedFrames, size.w, size.h, coarse, setCamera]);

  // Arrow-key navigation while presenting (and Esc to exit). Window-
  // level so focus doesn't matter.
  useEffect(() => {
    if (presentationFrameIndex === null) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      // Space on a focused button (Exit, Previous…) must press that
      // button, not advance the slide (WCAG 2.1.1).
      if (e.key === " " && controlOwnsKey(t, e.key)) return;
      if (e.key === "ArrowRight" || e.key === " ") {
        e.preventDefault();
        // Stop the canvas-level keyboard handler from also handling
        // these keys — without this, ArrowRight nudged the current
        // selection AS the presentation cycled to the next frame, and
        // Esc cleared selection on the underlying canvas as it exited
        // presentation. Both handlers register on `window` so capture
        // order is registration order; we stop propagation defensively.
        e.stopPropagation();
        setPresentationFrameIndex(Math.min(orderedFrames.length - 1, presentationFrameIndex + 1));
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        e.stopPropagation();
        setPresentationFrameIndex(Math.max(0, presentationFrameIndex - 1));
      } else if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setPresentationFrameIndex(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [presentationFrameIndex, orderedFrames.length, setPresentationFrameIndex]);
}
