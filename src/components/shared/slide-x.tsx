"use client";

import * as React from "react";
import {
  COARSE_SCROLL_FADE,
  scrollFadeMask,
  scrollFadeStyle,
  useScrollEdges,
} from "@/app/(tools)/canvas/hooks/use-scroll-edges";
import { cn } from "@/lib/utils";

/** Marks the piece a `SlideX` opens at: today's card, the step the team is on. */
export const SLIDE_CURRENT = { "data-slide-current": "" } as const;

/**
 * Slides `box` sideways, and only it, until `piece` is in the middle; nothing when the
 * whole of it can be seen already.
 */
export function slideTo(box: HTMLElement, piece: HTMLElement): void {
  const room = box.getBoundingClientRect();
  const at = piece.getBoundingClientRect();
  if (at.left >= room.left && at.right <= room.right) return;
  box.scrollLeft += at.left + at.width / 2 - (room.left + room.width / 2);
}

interface SlideXProps extends React.ComponentProps<"div"> {
  /** Changes when another piece becomes the current one, and the row follows it. */
  current?: string | number;
}

/**
 * A row that can be wider than its card and slides sideways: a timeline, a map, day
 * cards. On a touch screen, which hides the scroll bar, an end that still holds
 * something fades, and the row opens at the piece marked with `SLIDE_CURRENT`.
 */
export function SlideX({ current, className, style, children, ...props }: SlideXProps) {
  const ref = React.useRef<HTMLDivElement>(null);
  const edges = useScrollEdges(ref, "x");
  React.useEffect(() => {
    const row = ref.current;
    if (!row) return;
    const follow = () => {
      const piece = row.querySelector<HTMLElement>("[data-slide-current]");
      if (piece) slideTo(row, piece);
    };
    follow();
    // A menu can take space from the row without resizing the window. Ignore
    // height changes so editing a card never pulls a scrolled row back.
    let width = row.clientWidth;
    const resized = () => {
      if (row.clientWidth === width) return;
      width = row.clientWidth;
      if (width) follow();
    };
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", resized);
      return () => window.removeEventListener("resize", resized);
    }
    const observer = new ResizeObserver(resized);
    observer.observe(row);
    return () => observer.disconnect();
  }, [current]);
  return (
    <div
      ref={ref}
      className={cn("overflow-x-auto overscroll-x-contain", COARSE_SCROLL_FADE, className)}
      style={{ ...scrollFadeStyle(scrollFadeMask("x", edges)), ...style }}
      {...props}
    >
      {children}
    </div>
  );
}
