import type { InkTone } from "@/lib/ink/types";
import {
  GRID_BEHAVIOURS,
  GRID_OUTCOMES,
  gridCell,
  type GridBehaviour,
  type GridCell,
} from "@/lib/retro/celebration-grid";
import { cn } from "@/lib/utils";

/** A cell this small has room for nine cards; the words beside it count them all. */
const ROOM = 9;

/** The dots' paint: a kind of behaviour keeps one, whether it worked or not. */
const DOT: Record<GridBehaviour, InkTone> = {
  mistake: "danger",
  experiment: "accent2",
  practice: "success",
};

/** How many dots a cell shows: one a card, up to nine. */
export const dotsIn = (cell: GridCell | undefined) =>
  Math.min(ROOM, Math.max(0, Math.floor(cell?.count ?? 0)));

/** A whole grid at a thumb's size, laid out as the grid itself is: a dot for each card in its cell. */
export function GridThumb({ cells, className }: { cells: GridCell[]; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid shrink-0 grid-cols-3 gap-0.5 rounded-sm border-[1.5px] border-text bg-border p-0.5",
        className
      )}
    >
      {GRID_OUTCOMES.map((outcome) =>
        GRID_BEHAVIOURS.map((behaviour) => {
          const n = dotsIn(gridCell(cells, behaviour, outcome));
          return (
            <svg
              key={`${behaviour}-${outcome}`}
              viewBox="0 0 30 24"
              className="h-auto w-full bg-card"
              focusable="false"
              data-dots={n}
            >
              {Array.from({ length: n }, (_, i) => (
                <circle
                  key={i}
                  className={`ink-fill-${DOT[behaviour]}`}
                  stroke="var(--text)"
                  strokeWidth="1"
                  cx={7 + (i % 3) * 8}
                  cy={5.4 + Math.floor(i / 3) * 6.6}
                  r="2.5"
                />
              ))}
            </svg>
          );
        })
      )}
    </span>
  );
}
