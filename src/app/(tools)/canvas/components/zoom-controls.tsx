"use client";

import type { ReactNode } from "react";
import { Maximize2, MessageCircle, Redo2, Undo2, ZoomIn, ZoomOut } from "lucide-react";
import { cn } from "@/lib/utils";
import { resetCamera } from "@/lib/whiteboard/canvas-transform";
import { keepBoardFocus, shortcutLabel } from "@/lib/whiteboard/keyboard";
import { useCanvasStore } from "../use-canvas-store";
import { zoomStep } from "../hooks/use-pan-zoom-controls";
import { useOpenCanvasActions } from "../hooks/use-canvas-shortcuts";
import { BOARD_Z } from "../lib/layers";
import { BAR, BAR_BUTTON, BarDivider } from "./bar-parts";

/** Hidden on a compact board, whose bottom row takes their place. */
export const ZOOM_CONTROLS_COMPACT = "compact-board:!hidden";

interface ZoomControlsProps {
  onFit?: () => void;
  viewportSize?: { w: number; h: number };
  /** A commenter is on the board: on touch, where a finger on the board
   * pans, they drop a comment with the Comment tool, turned on here. */
  commenter?: boolean;
  /**
   * On touch, where there's no Cmd+Z, the board's Undo and Redo beside the
   * bar: for a board with no bar of its own for them (the guest board; the
   * /canvas page's board card has them for everyone).
   */
  undoRedo?: boolean;
  /** Before the zoom, on the bar: the page's View menu. */
  start?: ReactNode;
  /** After it: the page's Help menu and Amr. */
  end?: ReactNode;
}

/**
 * The board's bottom-right bar on a wider board: how it's looked at.
 *
 *   [View] | [-] 100% [+] [Fit] | [Help] [Amr]
 *
 * The guest board, with no page around it, has the zoom alone. A compact
 * board has none of it: Undo and Redo are in its top bar, the zoom comes
 * up as it changes (zoom-chip), and its dock has a commenter's Comment.
 */
export function ZoomControls({
  onFit,
  viewportSize,
  commenter,
  undoRedo,
  start,
  end,
}: ZoomControlsProps) {
  const camera = useCanvasStore((s) => s.camera);
  const setCamera = useCanvasStore((s) => s.setCamera);
  const commenting = useCanvasStore((s) => s.tool === "comment");
  const setTool = useCanvasStore((s) => s.setTool);

  // Same step as the Cmd/Ctrl + = / - shortcuts (see useKeyboardZoomActions).
  const size = viewportSize ?? { w: 0, h: 0 };
  const zoomIn = () => setCamera(zoomStep(camera, size, 1));
  const zoomOut = () => setCamera(zoomStep(camera, size, -1));
  const reset = () => setCamera(resetCamera());
  // The open board's Undo / Redo (null when it's read-only or none is open).
  const history = useOpenCanvasActions();
  const percent = Math.round(camera.zoom * 100);

  return (
    <div
      // Presses pass through the space around the bars.
      className={cn(
        "pointer-events-none absolute bottom-3 right-3 flex items-end gap-2",
        BOARD_Z.zoomControls,
        ZOOM_CONTROLS_COMPACT
      )}
      // PNG export filters out anything carrying this attribute.
      data-canvas-export-ignore="true"
      // Bottom chrome: a small selection's handles keep clear of it
      // (useHandleSubset), and so do the board's fits (board-safe-rect).
      data-board-chrome="bottom"
    >
      {commenter && (
        // The next tap on bare board drops a comment there (then the
        // tool goes back to Select); pressed again, it's off.
        <div className={cn(BAR, "hidden pointer-coarse:flex")}>
          <button
            type="button"
            onClick={() => setTool(commenting ? "select" : "comment")}
            onMouseDown={keepBoardFocus}
            aria-pressed={commenting}
            title={commenting ? "Stop commenting" : "Tap the board to comment"}
            className={cn(BAR_BUTTON, "px-2.5", commenting && "bg-accent/20 text-accent")}
          >
            <MessageCircle className="h-4 w-4" aria-hidden="true" />
            Comment
          </button>
        </div>
      )}
      {undoRedo && history && (
        <div
          className={cn(BAR, "hidden pointer-coarse:flex")}
          role="toolbar"
          aria-label="Undo and redo"
        >
          <button
            type="button"
            onClick={history.undo}
            onMouseDown={keepBoardFocus}
            aria-label="Undo"
            title={`Undo (${shortcutLabel("Mod+Z")})`}
            className={BAR_BUTTON}
          >
            <Undo2 className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={history.redo}
            onMouseDown={keepBoardFocus}
            aria-label="Redo"
            title={`Redo (${shortcutLabel("Mod+Shift+Z")} or ${shortcutLabel("Ctrl+Y")})`}
            className={BAR_BUTTON}
          >
            <Redo2 className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}
      <div className={BAR} role="toolbar" aria-label="Zoom controls">
        {start}
        {start && <BarDivider />}
        <button
          type="button"
          onClick={zoomOut}
          onMouseDown={keepBoardFocus}
          aria-label="Zoom out"
          title={`Zoom out (${shortcutLabel("Mod+-")})`}
          className={BAR_BUTTON}
        >
          <ZoomOut className="h-4 w-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={reset}
          onMouseDown={keepBoardFocus}
          title={`Reset zoom (${shortcutLabel("Mod+0")})`}
          aria-label={`Reset zoom (currently ${percent}%)`}
          className={cn(BAR_BUTTON, "min-w-[3.25rem] px-1 text-[0.8125rem] tabular-nums")}
        >
          {percent}%
        </button>
        <button
          type="button"
          onClick={zoomIn}
          onMouseDown={keepBoardFocus}
          aria-label="Zoom in"
          title={`Zoom in (${shortcutLabel("Mod+=")})`}
          className={BAR_BUTTON}
        >
          <ZoomIn className="h-4 w-4" aria-hidden="true" />
        </button>
        {onFit && (
          <button
            type="button"
            onClick={onFit}
            onMouseDown={keepBoardFocus}
            aria-label="Fit to content"
            title={`Fit to content (${shortcutLabel("Mod+1")})`}
            className={BAR_BUTTON}
          >
            <Maximize2 className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
        {end && <BarDivider />}
        {end}
      </div>
    </div>
  );
}
