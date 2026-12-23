"use client";

import { memo } from "react";
import { Plus } from "lucide-react";
import type { Rect } from "@/lib/geometry/bbox";
import { cn } from "@/lib/utils";
import { BOARD_Z } from "../lib/layers";
import { QUICK_ADD_FINE, QUICK_ADD_OUT_FINE } from "./sticky-quick-add";

/** From the table's edge to a strip's near side, px: clear of the resize handles. */
const OUT = QUICK_ADD_OUT_FINE - QUICK_ADD_FINE / 2;
/** Room a strip under the table needs before the property bar, px. */
const GAP = 4;

/**
 * The + strips along one selected table's right and bottom edges, as long
 * as those edges: a click adds a column, or a row, there. A mouse's or a
 * pen's (a finger has the bar's Row and Column, the hold menu and the More
 * sheet). Out of the Tab order, as the resize handles are: the bar's Row
 * and Column are the keyboard's way. The one below steps aside for the
 * property bar when that has come down there (`barBelow`).
 */
function TableEdgeAddImpl({
  box,
  barBelow,
  onAddRow,
  onAddColumn,
}: {
  /** The table's box on screen, the viewport's px. */
  box: Rect;
  barBelow?: { top: number; bottom: number } | null;
  onAddRow: () => void;
  onAddColumn: () => void;
}) {
  const bottom = box.y + box.h;
  const below = bottom + OUT;
  const covered =
    !!barBelow && barBelow.top >= bottom && barBelow.top < below + QUICK_ADD_FINE + GAP;
  const strip = (
    label: string,
    side: "right" | "bottom",
    style: { left: number; top: number; width: number; height: number },
    onClick: () => void
  ) => (
    <button
      type="button"
      tabIndex={-1}
      aria-label={label}
      title={label}
      data-table-add={side}
      data-canvas-export-ignore="true"
      // The board's own press (a marquee, clearing the selection) stays out of it.
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onClick={onClick}
      className={cn(
        "absolute flex items-center justify-center rounded-md border border-dashed border-accent/50 bg-surface/80 text-accent",
        "hover:border-solid hover:border-accent hover:bg-accent/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      )}
      style={{ ...style, zIndex: BOARD_Z.handles }}
    >
      <Plus className="h-3 w-3" aria-hidden="true" />
    </button>
  );
  return (
    <>
      {strip(
        "Add column",
        "right",
        { left: box.x + box.w + OUT, top: box.y, width: QUICK_ADD_FINE, height: box.h },
        onAddColumn
      )}
      {!covered &&
        strip(
          "Add row",
          "bottom",
          { left: box.x, top: below, width: box.w, height: QUICK_ADD_FINE },
          onAddRow
        )}
    </>
  );
}

export const TableEdgeAdd = memo(TableEdgeAddImpl);
