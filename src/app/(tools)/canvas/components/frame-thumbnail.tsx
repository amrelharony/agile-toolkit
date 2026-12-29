"use client";

import { memo, useMemo } from "react";
import type { WhiteboardFrame, WhiteboardObject } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import { useBoardPaper } from "../hooks/use-board-paper";
import { drawSmall } from "./small-picture";

/** The slide in a row of the panel, px. */
const SLIDE_W = 64;
const SLIDE_H = 40;

/**
 * A frame as a slide in the Frames panel: what it holds, drawn small
 * (small-picture) and cut at the frame's own edge, as Present shows it.
 * Decorative: the row's name says which frame it is.
 */
export const FrameThumbnail = memo(function FrameThumbnail({
  frame,
  members,
  className,
}: {
  frame: WhiteboardFrame;
  members: readonly WhiteboardObject[];
  className?: string;
}) {
  const paper = useBoardPaper();
  const items = useMemo(
    () =>
      drawSmall(members, {
        paper,
        u: Math.max(frame.w / SLIDE_W, frame.h / SLIDE_H),
        ground: frame.fill ? frame : undefined,
      }),
    [frame, members, paper]
  );
  return (
    <span
      aria-hidden="true"
      data-frame-thumbnail=""
      className={cn(
        "board-stage block overflow-hidden rounded-[4px_3px_5px_3px/3px_4px_3px_5px] border-[1.5px] border-[color:color-mix(in_srgb,var(--text)_60%,var(--surface))] bg-bg shadow-sm",
        className
      )}
    >
      <svg
        viewBox={`${frame.x} ${frame.y} ${frame.w} ${frame.h}`}
        preserveAspectRatio="xMidYMid meet"
        className="block h-full w-full"
        focusable="false"
      >
        <rect
          x={frame.x}
          y={frame.y}
          width={frame.w}
          height={frame.h}
          fill={frame.fill ?? "var(--surface)"}
        />
        {items}
      </svg>
    </span>
  );
});
