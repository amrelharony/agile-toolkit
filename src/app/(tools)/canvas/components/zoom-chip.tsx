"use client";

import { useEffect, useRef, useState } from "react";
import { LocateFixed, Maximize2, Scan, ZoomIn, ZoomOut, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { aabbIntersect, viewportWorldRect } from "@/lib/geometry/bbox";
import { keepBoardFocus } from "@/lib/whiteboard/keyboard";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useCanvasStore } from "../use-canvas-store";
import { useBoardViewApi } from "../hooks/use-canvas-shortcuts";
import { BOARD_Z } from "../lib/layers";
import { contentRects } from "../lib/selection-box";
import { BOARD_PAPER, DOCK_CORNERS } from "./bar-parts";
import { useBoardPortal } from "./board-portal-host";

/** How long the zoom stays up after it last changed, ms. */
export const ZOOM_CHIP_MS = 1800;
/** How long the board rests before it's checked for anything in view, ms. */
const REST_MS = 250;

const CHIP = `pointer-events-auto inline-flex h-11 items-center justify-center gap-2 px-3 text-sm text-text ${DOCK_CORNERS} ${BOARD_PAPER} hover:bg-surface-deep`;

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

/** The zoom changed a moment ago. */
function useZoomJustChanged(zoom: number): boolean {
  const [on, setOn] = useState(false);
  const last = useRef(zoom);
  useEffect(() => {
    if (Math.abs(last.current - zoom) < 0.001) return;
    last.current = zoom;
    setOn(true);
    const timer = window.setTimeout(() => setOn(false), ZOOM_CHIP_MS);
    return () => window.clearTimeout(timer);
  }, [zoom]);
  return on;
}

/** The board has something on it and none of it is in view. */
function useLostBoard(
  objects: readonly WhiteboardObject[],
  view: { w: number; h: number }
): boolean {
  const camera = useCanvasStore((s) => s.camera);
  const [lost, setLost] = useState(false);
  useEffect(() => {
    if (objects.length === 0 || view.w === 0) {
      setLost(false);
      return;
    }
    const timer = window.setTimeout(() => {
      const seen = viewportWorldRect(camera, view.w, view.h);
      setLost(!contentRects(objects).some((r) => aabbIntersect(r, seen)));
    }, REST_MS);
    return () => window.clearTimeout(timer);
  }, [objects, camera, view.w, view.h]);
  return lost;
}

/**
 * A phone's zoom, over the end of its bottom row and only when it says
 * something: the percentage while a pinch changes it and a moment after,
 * its tap opening 44 px rows (Zoom in, Zoom out, Fit, 100%); and, with
 * everything on the board out of view, a button that brings it back. The
 * Board menu has the same steps at any time.
 */
export function ZoomChip({
  objects,
  viewportSize,
}: {
  objects: readonly WhiteboardObject[];
  viewportSize: { w: number; h: number };
}) {
  const zoom = useCanvasStore((s) => s.camera.zoom);
  const view = useBoardViewApi();
  const host = useBoardPortal();
  const [open, setOpen] = useState(false);
  const changed = useZoomJustChanged(zoom);
  const lost = useLostBoard(objects, viewportSize);
  const pct = Math.round(zoom * 100);
  const run = (fn: (() => void) | undefined, close: boolean) => () => {
    fn?.();
    if (close) setOpen(false);
  };
  if (!lost && !changed && !open) return null;

  return (
    <div
      data-canvas-export-ignore="true"
      className={cn(
        "pointer-events-none absolute right-2 bottom-[calc(var(--board-chrome-bottom,0px)+0.5rem)] hidden compact-board:flex",
        BOARD_Z.bottomRow
      )}
    >
      {lost && !open ? (
        <button
          type="button"
          onMouseDown={keepBoardFocus}
          onClick={view?.fitToContent}
          className={CHIP}
        >
          <LocateFixed className="h-4 w-4 text-accent" aria-hidden="true" />
          Back to content
        </button>
      ) : (
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <button
              type="button"
              aria-label={`Zoom, ${pct}%`}
              className={cn(CHIP, "min-w-16 font-mono text-xs")}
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
            data-testid="zoom-chip-menu"
            data-canvas-export-ignore="true"
          >
            <ZoomRow icon={ZoomIn} label="Zoom in" onClick={run(view?.zoomIn, false)} />
            <ZoomRow icon={ZoomOut} label="Zoom out" onClick={run(view?.zoomOut, false)} />
            <ZoomRow icon={Maximize2} label="Fit" onClick={run(view?.fitToContent, true)} />
            <ZoomRow icon={Scan} label="100%" onClick={run(view?.resetZoom, true)} />
          </PopoverContent>
        </Popover>
      )}
    </div>
  );
}
