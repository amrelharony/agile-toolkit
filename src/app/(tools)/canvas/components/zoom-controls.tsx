"use client";

import {
  ZoomIn,
  ZoomOut,
  Maximize2,
  Undo2,
  Redo2,
  Expand,
  Shrink,
  MessageCircle,
} from "lucide-react";
import { useCanvasStore } from "../use-canvas-store";
import { resetCamera } from "@/lib/whiteboard/canvas-transform";
import { keepBoardFocus } from "@/lib/whiteboard/keyboard";
import { zoomStep } from "../hooks/use-pan-zoom-controls";
import { useOpenCanvasActions } from "../hooks/use-canvas-shortcuts";
import { BOARD_Z } from "../lib/layers";

/**
 * Where the zoom controls sit on a touch screen. Amr stands in the
 * bottom-right corner of the screen, which is where the board's bottom
 * edge sits when it is scrolled fully into view, so on touch the bars
 * move to the bottom-LEFT, just past the tool rail (which ends 59 px in
 * from the stage edge at every width). The zoom bar is also tightened
 * there (no divider, 2 px gaps) so even on a narrow board its last button
 * stops short of Amr's figure, and Fit to content, the control he used to
 * cover, comes first. With a mouse the bars stay bottom-right, as before.
 *
 * On touch the stack's box runs on to right-3 (the bars still start at
 * its left, the rest of it letting taps through), so it is a width
 * container: the Focus board toggle shows its name only where the stack
 * has room for it (FOCUS_BOARD_NAME).
 */
export const ZOOM_CONTROLS_TOUCH_LEFT =
  "pointer-coarse:left-[4.5rem] pointer-coarse:[container-type:inline-size]";

/**
 * The Focus board toggle's visible name: from a 28rem stack (a board
 * 33.25rem wide, 532 px), which the touch row with it and the zoom bar
 * need (the stack then ends 32rem + 6px in, the name allowed 5.25rem);
 * on a narrower board (a tablet with the sidebar open) an icon as it
 * was, its name still its accessible one. The mini-map rises clear of
 * the longer stack (mini-map's MINI_MAP_TOUCH_PLACE).
 */
export const FOCUS_BOARD_NAME = "sr-only @[28rem]:not-sr-only";

/** Hidden on a compact board, whose bottom row takes their place. */
export const ZOOM_CONTROLS_COMPACT = "compact-board:!hidden";

interface ZoomControlsProps {
  onFit?: () => void;
  viewportSize?: { w: number; h: number };
  /** The page's "board fills the screen" mode (touch only). Omit where the
   * board already fills its page (the guest board). */
  fillScreen?: { on: boolean; toggle: () => void };
  /** A commenter is on the board: on touch, where a finger on the board
   * pans, they drop a comment with the Comment tool, turned on here. */
  commenter?: boolean;
}

export function ZoomControls({ onFit, viewportSize, fillScreen, commenter }: ZoomControlsProps) {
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

  return (
    <div
      // Phones: the touch-only row (Undo / Redo, Focus board) stacks
      // above the zoom bar, left-aligned. From sm up it goes beside the
      // zoom bar, which keeps a short landscape board's bottom free. On
      // touch the whole stack sits bottom-left, clear of Amr (see
      // ZOOM_CONTROLS_TOUCH_LEFT). Clicks pass through the empty space
      // around the bars. With a mouse only the zoom bar renders, at the
      // bottom-right, so desktop is unchanged. A compact board has none of
      // it: its bottom row (thumb-dock) has the utility pill (Undo, Redo,
      // the zoom menu) and a commenter's Comment toggle in their dock.
      className={`pointer-events-none absolute right-3 bottom-3 ${BOARD_Z.zoomControls} flex flex-col items-start gap-2 sm:flex-row sm:items-end ${ZOOM_CONTROLS_TOUCH_LEFT} ${ZOOM_CONTROLS_COMPACT}`}
      // PNG export filters out anything carrying this attribute.
      data-canvas-export-ignore="true"
      // Bottom chrome: a small selection's handles keep clear of it
      // (useHandleSubset). A compact board hides it, so that board's fits
      // and bottom row (board-safe-rect, use-board-bottom-row) never
      // count it.
      data-board-chrome="bottom"
    >
      {(history || fillScreen || commenter) && (
        <div className="hidden items-end gap-2 pointer-coarse:flex">
          {commenter && (
            // The next tap on bare board drops a comment there (then the
            // tool goes back to Select); pressed again, it's off.
            <div className="pointer-events-auto flex bg-surface/95 border border-border rounded-lg p-1 shadow-lg backdrop-blur-sm">
              <button
                type="button"
                onClick={() => setTool(commenting ? "select" : "comment")}
                onMouseDown={keepBoardFocus}
                aria-pressed={commenting}
                title={commenting ? "Stop commenting" : "Tap the board to comment"}
                className={`h-11 min-w-11 px-2 rounded flex items-center justify-center gap-1.5 text-xs font-mono hover:text-text hover:bg-surface-deep ${commenting ? "text-accent bg-accent/10" : "text-sub"}`}
              >
                <MessageCircle className="w-4 h-4" aria-hidden="true" />
                Comment
              </button>
            </div>
          )}
          {history && (
            // Phones have no Cmd+Z: on coarse pointers the board's own undo /
            // redo handlers get 44 px buttons. Desktop keeps the shortcuts.
            <div
              className="pointer-events-auto hidden items-center gap-1 bg-surface/95 border border-border rounded-lg px-1 py-1 shadow-lg backdrop-blur-sm pointer-coarse:flex"
              role="toolbar"
              aria-label="Undo and redo"
            >
              <button
                type="button"
                onClick={history.undo}
                onMouseDown={keepBoardFocus}
                aria-label="Undo"
                title="Undo (Cmd+Z)"
                className="w-11 h-11 rounded flex items-center justify-center text-sub hover:text-text hover:bg-surface-deep"
              >
                <Undo2 className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={history.redo}
                onMouseDown={keepBoardFocus}
                aria-label="Redo"
                title="Redo (Cmd+Shift+Z)"
                className="w-11 h-11 rounded flex items-center justify-center text-sub hover:text-text hover:bg-surface-deep"
              >
                <Redo2 className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          )}
          {fillScreen && (
            // A tablet's board is capped below the screen's height so the
            // page around it stays scrollable; Focus board lets it take the
            // whole screen under the app header instead, and pressed again
            // gives the page back. A labelled toggle, its name the same
            // either way (aria-pressed says which), shown where the stack
            // has room (FOCUS_BOARD_NAME). A compact board is the
            // whole screen already, with no page to give back: no toggle
            // there. A mouse has no touch row, so no toggle either.
            <div className="pointer-events-auto flex bg-surface/95 border border-border rounded-lg p-1 shadow-lg backdrop-blur-sm compact-board:hidden">
              <button
                type="button"
                onClick={fillScreen.toggle}
                onMouseDown={keepBoardFocus}
                aria-pressed={fillScreen.on}
                title={fillScreen.on ? "Show the page around the board" : "Board fills the screen"}
                data-testid="focus-board"
                className={`h-11 min-w-11 px-2.5 rounded flex items-center justify-center gap-1.5 text-sm whitespace-nowrap hover:text-text hover:bg-surface-deep ${fillScreen.on ? "text-accent bg-accent/10" : "text-sub"}`}
              >
                {fillScreen.on ? (
                  <Shrink className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Expand className="w-4 h-4" aria-hidden="true" />
                )}
                <span className={FOCUS_BOARD_NAME}>Focus board</span>
              </button>
            </div>
          )}
        </div>
      )}
      <div
        className="pointer-events-auto flex items-center gap-1 bg-surface/95 border border-border rounded-lg px-2 py-1 shadow-lg backdrop-blur-sm pointer-coarse:gap-0.5 pointer-coarse:px-1"
        role="toolbar"
        aria-label="Zoom controls"
      >
        <button
          type="button"
          onClick={zoomOut}
          onMouseDown={keepBoardFocus}
          aria-label="Zoom out"
          title="Zoom out (Cmd+-)"
          className="w-7 h-7 rounded flex items-center justify-center text-sub hover:text-text hover:bg-surface-deep min-touch-coarse"
        >
          <ZoomOut className="w-4 h-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={reset}
          onMouseDown={keepBoardFocus}
          title="Reset zoom (Cmd+0)"
          aria-label={`Reset zoom (currently ${Math.round(camera.zoom * 100)}%)`}
          className="text-xs font-mono text-sub hover:text-text px-2 py-1 rounded hover:bg-surface-deep min-w-[50px] text-center pointer-coarse:min-h-11 pointer-coarse:min-w-11 pointer-coarse:px-1"
        >
          {Math.round(camera.zoom * 100)}%
        </button>
        <button
          type="button"
          onClick={zoomIn}
          onMouseDown={keepBoardFocus}
          aria-label="Zoom in"
          title="Zoom in (Cmd+=)"
          className="w-7 h-7 rounded flex items-center justify-center text-sub hover:text-text hover:bg-surface-deep min-touch-coarse"
        >
          <ZoomIn className="w-4 h-4" aria-hidden="true" />
        </button>
        {/* Dropped on touch, where the bar is tightened (see above). */}
        <div className="w-px h-5 bg-border mx-1 pointer-coarse:hidden" />
        {onFit && (
          // On touch Fit leads the bar, as far from Amr's corner as it
          // can be: the bar is rem-sized and Amr is not, so with a larger
          // root font (a browser text-size setting) the bar's right end
          // grows toward him on a narrow board. Fit was the control he
          // covered.
          <button
            type="button"
            onClick={onFit}
            onMouseDown={keepBoardFocus}
            aria-label="Fit to content"
            title="Fit to content (Cmd+1)"
            className="w-7 h-7 rounded flex items-center justify-center text-sub hover:text-text hover:bg-surface-deep min-touch-coarse pointer-coarse:order-first"
          >
            <Maximize2 className="w-4 h-4" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}
