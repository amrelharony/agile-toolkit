"use client";

import { memo, useMemo, type ReactElement } from "react";
import type { WhiteboardFrame, WhiteboardObject } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import { drawObject } from "./template-thumbnail";

/**
 * A frame as a slide in the Frames panel: what it holds, drawn as plain
 * boxes (template-thumbnail), cut at the frame's own edge as Present shows
 * it. Decorative: the row's name says which frame it is.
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
  const items = useMemo(
    () =>
      [...members]
        .sort((a, b) => a.z - b.z)
        .map(drawObject)
        .filter((x): x is ReactElement => x !== null),
    [members]
  );
  return (
    <span
      aria-hidden="true"
      data-frame-thumbnail=""
      className={cn(
        "board-stage block overflow-hidden rounded border border-border bg-bg",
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
