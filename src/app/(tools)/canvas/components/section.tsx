"use client";

import type { ReactNode } from "react";
import { TILE_GRID } from "./tools-sheet";

/**
 * A titled group in a board sheet: the More sheet's tiles, the Style
 * sheet's rows (Colour, Size, Text colour …). A <section> named by its
 * title, so a screen reader lists it as a region.
 */
export function Section({
  title,
  children,
  lead,
  after,
  bodyClassName = TILE_GRID,
}: {
  title: string;
  children: ReactNode;
  /** Above the tiles (a summary), and below them (a stepper). */
  lead?: ReactNode;
  after?: ReactNode;
  /** The body's layout: the tiles' grid unless given. */
  bodyClassName?: string;
}) {
  return (
    <section aria-label={title} className="space-y-1">
      <h3 className="px-1 pt-3 text-xs font-semibold uppercase tracking-wider text-sub">{title}</h3>
      {lead}
      <div className={bodyClassName}>{children}</div>
      {after}
    </section>
  );
}
