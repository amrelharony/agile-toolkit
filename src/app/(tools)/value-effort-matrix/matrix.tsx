"use client";

import { useMemo } from "react";
import {
  DragMatrix,
  type DragMatrixPane,
  type DragMatrixPlace,
  type PlaceHow,
} from "@/components/shared/drag-matrix";
import { InkArt } from "@/components/ink/ink-art";
import { MapDot } from "@/components/ink/map-dot";
import { BIG_BETS, FILL_INS, QUICK_WINS, TIME_WASTERS } from "@/lib/ink/drawings/options/matrix";
import type { InkDrawing } from "@/lib/ink/types";
import { cn } from "@/lib/utils";
import type { MatrixAt } from "@/lib/utils/matrix";
import {
  VE_EFFORT_AXIS,
  VE_HIGH_EFFORT_FROM,
  VE_HIGH_VALUE_FROM,
  VE_LABEL,
  VE_QUADRANTS,
  VE_VALUE_AXIS,
  type ValueEffortQuadrant,
} from "@/lib/prioritization/methods/value-effort";
import type { RankedRow } from "@/lib/prioritization/rank";
import { placeOf, positionText, quadrantOf } from "./model";

export type { PlaceHow };

/** A dot's fill: its quadrant, as theme tokens (never a hex). */
export const QUADRANT_DOT: Record<ValueEffortQuadrant, string> = {
  quick_wins: "bg-success",
  big_bets: "bg-accent",
  fill_ins: "bg-sub",
  time_wasters: "bg-danger",
};
const UNPLACED_DOT = "bg-card border-2 border-dashed border-sub";

/** What a job in each quadrant is like, as its pane, its list and the legend draw it. */
export const QUADRANT_ART: Record<ValueEffortQuadrant, InkDrawing> = {
  quick_wins: QUICK_WINS,
  big_bets: BIG_BETS,
  fill_ins: FILL_INS,
  time_wasters: TIME_WASTERS,
};

/**
 * Values are seven steps, so dots stand in seven rows. A pane's name and picture
 * share the empty band between the outermost row and the next one: from the
 * map's edge, 10.3% of its height, which is 20.7% of a pane's width.
 */
const NAME = "@md:pt-[calc(20.7%-1.125rem)]";
const LOW_NAME = "@md:flex @md:flex-col @md:justify-end @md:pb-[calc(20.7%-1.125rem)]";
/** The pictures into the same band, beside the names (a narrow map has them in its legend). */
const PICTURES = cn(
  "[&_[role=group]_.ink-art]:hidden",
  "@md:[&_[role=group]_.ink-art]:block",
  "@md:[&_[role=group]_.ink-art]:h-10",
  "@md:[&_[role=group]_.ink-art]:w-10",
  "@md:[&_[role=group]_.ink-art]:opacity-100",
  "@md:[&_[role=group]_div:nth-child(-n+2)>.ink-art]:bottom-auto",
  "@md:[&_[role=group]_div:nth-child(-n+2)>.ink-art]:top-[calc(24.8%-1.25rem)]",
  "@md:[&_[role=group]_div:nth-child(n+3)>.ink-art]:bottom-[calc(17.7%-1.25rem)]"
);

/** Panes, top row high value: Quick Wins (low effort), Big Bets (high effort). */
const PANES: readonly [DragMatrixPane, DragMatrixPane, DragMatrixPane, DragMatrixPane] = [
  {
    id: "quick_wins",
    label: VE_LABEL.quick_wins,
    art: QUICK_WINS,
    hint: "Do these first",
    className: cn("bg-success/5 text-success @md:pl-16", NAME),
  },
  {
    id: "big_bets",
    label: VE_LABEL.big_bets,
    art: BIG_BETS,
    hint: "Plan them as investments",
    className: cn("bg-accent/10 text-accent @md:pr-16", NAME),
    align: "right",
  },
  {
    id: "fill_ins",
    label: VE_LABEL.fill_ins,
    art: FILL_INS,
    hint: "When there's room",
    className: cn("bg-bg text-sub @md:pl-16", LOW_NAME),
  },
  {
    id: "time_wasters",
    label: VE_LABEL.time_wasters,
    art: TIME_WASTERS,
    hint: "Drop or rethink them",
    className: cn("bg-danger/5 text-danger @md:pr-16", LOW_NAME),
    align: "right",
  },
];

/**
 * "Place in…": a spot in the middle of each quadrant, on the scales (effort
 * 3 or 8; value 13 high, 3 low). An explicit choice, never a default. A
 * value or effort the row already shows on the picked side stays as it is
 * (model.ts pickedSpot), so only what must move to reach the quadrant does.
 */
const PLACES: readonly DragMatrixPlace[] = [
  { id: "quick_wins", label: VE_LABEL.quick_wins, at: { x: 3, y: 13 } },
  { id: "big_bets", label: VE_LABEL.big_bets, at: { x: 8, y: 13 } },
  { id: "fill_ins", label: VE_LABEL.fill_ins, at: { x: 3, y: 3 } },
  { id: "time_wasters", label: VE_LABEL.time_wasters, at: { x: 8, y: 3 } },
];

/** A row as a matrix item: effort across, value up. */
type MapItem = {
  id: string;
  title: string;
  quadrant: ValueEffortQuadrant | null;
  /** Its number in the lists under the map; none until it is placed. */
  number?: number;
} & {
  x: number | null;
  y: number | null;
};

const at = (p: { x: number | null; y: number | null }) => positionText({ value: p.y, effort: p.x });

/**
 * The Value × Effort 2×2 on the shared DragMatrix: drag a dot (or a chip
 * from "Not placed yet"), or focus a dot and use the arrow keys (Left and
 * Right change effort, Up and Down change value on its Fibonacci steps,
 * Shift moves 3); each chip also has a "Place in…" picker. Every move is
 * announced and saved once when it ends. The panes divide where the
 * quadrant changes (value 8, effort 6), so a drop lands where it counts.
 *
 * It is a control, not a picture: the lists under it are its text
 * alternative, so it is not wrapped in a ChartFigure (which would hide its
 * dots from screen readers behind the summary).
 */
export function ValueEffortMap({
  rows,
  selectedId,
  onSelect,
  onPlace,
}: {
  rows: readonly RankedRow[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onPlace: (id: string, at: MatrixAt, how: PlaceHow) => void;
}) {
  const items = useMemo<MapItem[]>(
    () =>
      rows.map((r, i) => {
        const p = placeOf(r);
        const quadrant = quadrantOf(r);
        return {
          number: quadrant === null ? undefined : i + 1,
          id: r.row.id,
          title: r.row.title,
          quadrant,
          x: p.effort,
          y: p.value,
        };
      }),
    [rows]
  );
  return (
    <div className={PICTURES}>
      <DragMatrix<MapItem>
        items={items}
        xAxis={VE_EFFORT_AXIS}
        yAxis={VE_VALUE_AXIS}
        yLabel="↑ Value"
        xLabel="Effort →"
        label="Value × Effort matrix"
        help={`Drag a dot, or focus it and use the arrow keys: Left and Right change effort, Up and Down change value (Shift moves 3). Value ${VE_HIGH_VALUE_FROM} or more and effort ${VE_HIGH_EFFORT_FROM} or more are high.`}
        panes={PANES}
        places={PLACES}
        positionText={at}
        itemName={(s) => s.title}
        chipLabel={(s) => `${s.title}: not placed yet. Drag onto the matrix, or pick a quadrant.`}
        dotClass={(s) => (s.quadrant ? QUADRANT_DOT[s.quadrant] : UNPLACED_DOT)}
        dotMark={(s) => (s.number === undefined ? undefined : String(s.number))}
        selectedId={selectedId}
        onSelect={onSelect}
        onPlace={onPlace}
        legend={
          <ul
            className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs"
            aria-label="Quadrant legend"
          >
            {VE_QUADRANTS.map((q) => (
              <li key={q} className="flex items-center gap-1.5 text-sub">
                <MapDot className={QUADRANT_DOT[q]} />
                <InkArt drawing={QUADRANT_ART[q]} still className="h-6 w-6 shrink-0" />
                {VE_LABEL[q]}
              </li>
            ))}
            <li className="flex items-center gap-1.5 text-sub">
              <span className={cn("h-3.5 w-3.5 rounded-full", UNPLACED_DOT)} aria-hidden="true" />
              Not placed yet
            </li>
          </ul>
        }
      />
    </div>
  );
}
