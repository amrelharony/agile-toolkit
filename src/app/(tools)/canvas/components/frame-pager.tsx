"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { keepBoardFocus } from "@/lib/whiteboard/keyboard";
import { orderedFrames } from "@/lib/whiteboard/frame-order";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { useCanvasStore } from "../use-canvas-store";
import { useBoardViewApi } from "../hooks/use-canvas-shortcuts";
import { frameInView } from "../lib/frame-to-read";
import { BOARD_Z } from "../lib/layers";
import { BOARD_PAPER, DOCK_CORNERS } from "./bar-parts";

/** How long the board rests before the pager looks where it is, ms. */
const REST_MS = 200;

const ARROW =
  "inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-sub hover:text-text hover:bg-surface-deep disabled:opacity-40 disabled:hover:bg-transparent";

/**
 * A phone's way through a board made of frames (a retro's columns, a
 * canvas's boxes): while the view is on one of them, its name, which one
 * it is, and the one before and after a tap away. Too far out to be
 * reading any, or with something in hand (a tool, a selection), it isn't
 * there. The Frames list has them all at any time.
 */
export function FramePager({
  objects,
  viewportSize,
}: {
  objects: readonly WhiteboardObject[];
  viewportSize: { w: number; h: number };
}) {
  const view = useBoardViewApi();
  const camera = useCanvasStore((s) => s.camera);
  const free = useCanvasStore((s) => s.tool === "select" && s.selection.length === 0);
  const frames = useMemo(() => orderedFrames(objects), [objects]);
  const [onId, setOnId] = useState<string | null>(null);
  const { w, h } = viewportSize;
  useEffect(() => {
    if (frames.length < 2) {
      setOnId(null);
      return;
    }
    const timer = window.setTimeout(
      () => setOnId(frameInView(frames, camera, { w, h })?.id ?? null),
      REST_MS
    );
    return () => window.clearTimeout(timer);
  }, [frames, camera, w, h]);

  const at = onId === null ? -1 : frames.findIndex((f) => f.id === onId);
  if (!free || at < 0) return null;
  const go = (i: number) => {
    const f = frames[i];
    if (!f) return;
    view?.fitRect({ x: f.x, y: f.y, w: f.w, h: f.h }, 0.05, 1.5);
    setOnId(f.id);
  };
  const name = frames[at].label.trim() || "Frame";

  return (
    <div
      data-canvas-export-ignore="true"
      className={cn(
        "pointer-events-none absolute inset-x-2 bottom-[calc(var(--board-chrome-bottom,0px)+0.5rem)] hidden justify-center compact-board:flex",
        BOARD_Z.bottomRow
      )}
    >
      <nav
        aria-label="Frames"
        className={cn(
          "pointer-events-auto flex max-w-[min(100%,15rem)] items-center",
          DOCK_CORNERS,
          BOARD_PAPER
        )}
      >
        <button
          type="button"
          aria-label="Previous frame"
          disabled={at === 0}
          onMouseDown={keepBoardFocus}
          onClick={() => go(at - 1)}
          className={ARROW}
        >
          <ChevronLeft className="h-5 w-5" aria-hidden="true" />
        </button>
        <p className="flex min-w-0 items-baseline gap-2 text-sm text-text" aria-live="polite">
          <span className="truncate">{name}</span>
          <span className="shrink-0 font-mono text-xs text-sub">
            <span aria-hidden="true">
              {at + 1}/{frames.length}
            </span>
            <span className="sr-only">
              {at + 1} of {frames.length}
            </span>
          </span>
        </p>
        <button
          type="button"
          aria-label="Next frame"
          disabled={at === frames.length - 1}
          onMouseDown={keepBoardFocus}
          onClick={() => go(at + 1)}
          className={ARROW}
        >
          <ChevronRight className="h-5 w-5" aria-hidden="true" />
        </button>
      </nav>
    </div>
  );
}
