"use client";

import { useState } from "react";
import { Maximize2, Redo2, Scan, Undo2, ZoomIn, ZoomOut, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  ROVING_TOOLBAR_ATTR,
  keepBoardFocus,
  rovingToolbarKeyDown,
} from "@/lib/whiteboard/keyboard";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useCanvasStore } from "../use-canvas-store";
import { useUndoAvailability } from "../use-undo-stack";
import { useBoardViewApi, useOpenCanvasActions } from "../hooks/use-canvas-shortcuts";
import { BOARD_Z } from "../lib/layers";
import { useBoardPortal } from "./board-portal-host";
import { BOTTOM_BAR } from "./thumb-dock";

const PILL_BUTTON =
  "flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-sub hover:text-text hover:bg-surface-deep disabled:opacity-40 disabled:hover:bg-transparent focus-visible:outline-2 focus-visible:outline-accent";

/** A 44 px row of the zoom menu. */
function ZoomRow({
  icon: Icon,
  label,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full min-h-11 items-center gap-3 rounded-md px-3 text-left text-sm text-text hover:bg-surface-deep"
    >
      <Icon className="h-4 w-4 shrink-0 text-sub" aria-hidden="true" />
      {label}
    </button>
  );
}

/**
 * Out of view while a bottom sheet is open (a CanvasSheet tells its
 * placement on data-sheet-placement). Bottom sheets stop above Amr's band
 * and the pill stands over the dock, so its foot would show under the
 * sheet's edge: a strip of a bar no one can use (a modal sheet's scrim is
 * over it, a peek takes the row's place). Its box stays, so the row's room
 * isn't measured again; side sheets (a landscape phone) leave it be.
 */
export const PILL_UNDER_BOTTOM_SHEET = "[html:has([data-sheet-placement=bottom])_&]:invisible";

/**
 * A compact board's utility pill, at the end of its bottom row by Amr:
 * Undo and Redo (no Cmd+Z on a phone; greyed out with nothing to undo or
 * redo, from the board's own history), and the zoom as a percentage,
 * which opens a menu of 44 px rows: Zoom in, Zoom out, Fit (into the
 * board's safe rect, as Cmd+1) and 100%. The menu renders in the board's
 * portal host, over its sheets. Anyone who can't edit gets the zoom
 * alone.
 */
export function UtilityPill({
  boardId,
  className,
}: {
  boardId: string | null;
  className?: string;
}) {
  const zoom = useCanvasStore((s) => s.camera.zoom);
  const history = useOpenCanvasActions();
  const { canUndo, canRedo } = useUndoAvailability(boardId);
  const view = useBoardViewApi();
  const host = useBoardPortal();
  const [open, setOpen] = useState(false);
  const pct = Math.round(zoom * 100);
  const run = (fn: (() => void) | undefined, close: boolean) => () => {
    fn?.();
    if (close) setOpen(false);
  };

  return (
    <div
      role="toolbar"
      aria-label={history ? "Undo, redo and zoom" : "Zoom"}
      {...{ [ROVING_TOOLBAR_ATTR]: "" }}
      onKeyDown={(e) => {
        rovingToolbarKeyDown(e);
      }}
      data-testid="utility-pill"
      // Fits keep above it (board-safe-rect); the toasts go over it.
      data-board-chrome="bottom"
      data-canvas-export-ignore="true"
      className={cn(BOTTOM_BAR, PILL_UNDER_BOTTOM_SHEET, className)}
    >
      {history && (
        <>
          <button
            type="button"
            aria-label="Undo"
            title="Undo"
            disabled={!canUndo}
            onMouseDown={keepBoardFocus}
            onClick={history.undo}
            className={PILL_BUTTON}
          >
            <Undo2 className="h-5 w-5" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Redo"
            title="Redo"
            disabled={!canRedo}
            onMouseDown={keepBoardFocus}
            onClick={history.redo}
            className={PILL_BUTTON}
          >
            <Redo2 className="h-5 w-5" aria-hidden="true" />
          </button>
        </>
      )}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label={`Zoom, ${pct}%`}
            title="Zoom"
            className="flex h-11 min-w-[3.5rem] shrink-0 items-center justify-center rounded-md px-2 font-mono text-xs text-sub hover:text-text hover:bg-surface-deep focus-visible:outline-2 focus-visible:outline-accent"
          >
            {pct}%
          </button>
        </PopoverTrigger>
        <PopoverContent
          container={host}
          side="top"
          align="end"
          sideOffset={8}
          aria-label="Zoom"
          className="w-48 p-1"
          style={{ zIndex: BOARD_Z.chromeMenu }}
          data-testid="utility-pill-zoom-menu"
          data-canvas-export-ignore="true"
        >
          <ZoomRow icon={ZoomIn} label="Zoom in" onClick={run(view?.zoomIn, false)} />
          <ZoomRow icon={ZoomOut} label="Zoom out" onClick={run(view?.zoomOut, false)} />
          <ZoomRow icon={Maximize2} label="Fit" onClick={run(view?.fitToContent, true)} />
          <ZoomRow icon={Scan} label="100%" onClick={run(view?.resetZoom, true)} />
        </PopoverContent>
      </Popover>
    </div>
  );
}
