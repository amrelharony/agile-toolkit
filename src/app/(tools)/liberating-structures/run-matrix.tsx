"use client";

/**
 * The Lightning Decision Jam's effort and impact as a 2×2 (P3.8 a2), on the
 * shared DragMatrix: drag an idea's dot (or its chip from "Not placed
 * yet"), or focus it and use the arrow keys (Left and Right change effort,
 * Up and Down change impact); each chip also has a "Place in…" picker. The
 * panes use the Value vs Effort Matrix's names and meanings, impact playing
 * value, and divide at 4 of 5. Every move is announced and saved once when
 * it ends. Loaded with the run panel only, so its names never ride on the
 * page's first load.
 */

import { useMemo } from "react";
import {
  DragMatrix,
  type DragMatrixPane,
  type DragMatrixPlace,
} from "@/components/shared/drag-matrix";
import {
  VE_LABEL,
  VE_MEANING,
  VE_QUADRANTS,
  type ValueEffortQuadrant,
} from "@/lib/prioritization/methods/value-effort";
import {
  HIGH_FROM,
  RUN_SCALE_MAX,
  effortImpactPane,
  shortText,
} from "@/lib/liberating-structures/runs";
import type { WorkshopRunItem } from "@/lib/stores/workspace-types";
import { BIG_BETS, FILL_INS, QUICK_WINS, TIME_WASTERS } from "@/lib/ink/drawings/options/matrix";
import { cn } from "@/lib/utils";
import type { MatrixAt, MatrixAxis } from "@/lib/utils/matrix";

const AXIS: MatrixAxis = {
  kind: "linear",
  min: 1,
  max: RUN_SCALE_MAX,
  step: 1,
  highFrom: HIGH_FROM,
};

/** A dot's fill: its pane, as theme tokens (the Value vs Effort Matrix's). */
const PANE_DOT: Record<ValueEffortQuadrant, string> = {
  quick_wins: "bg-success",
  big_bets: "bg-accent",
  fill_ins: "bg-sub",
  time_wasters: "bg-danger",
};
const UNPLACED_DOT = "bg-card border-2 border-sub";

/**
 * Panes, top row high impact: Quick Wins (low effort), Big Bets (high effort).
 * Room for a corner dot on a phone too, but for Time Wasters: two lines there.
 */
const PANES: readonly [DragMatrixPane, DragMatrixPane, DragMatrixPane, DragMatrixPane] = [
  {
    id: "quick_wins",
    label: VE_LABEL.quick_wins,
    art: QUICK_WINS,
    className: "bg-success/5 pl-7 text-success",
  },
  {
    id: "big_bets",
    label: VE_LABEL.big_bets,
    art: BIG_BETS,
    className: "bg-accent/10 pr-7 text-accent",
    align: "right",
  },
  { id: "fill_ins", label: VE_LABEL.fill_ins, art: FILL_INS, className: "bg-bg pl-7 text-sub" },
  {
    id: "time_wasters",
    label: VE_LABEL.time_wasters,
    art: TIME_WASTERS,
    className: "bg-danger/5 text-danger",
    align: "right",
  },
];

/** "Place in…": the middle of each pane's side of the scales (2 or 5, low or high). */
const PLACES: readonly DragMatrixPlace[] = [
  { id: "quick_wins", label: VE_LABEL.quick_wins, at: { x: 2, y: 5 } },
  { id: "big_bets", label: VE_LABEL.big_bets, at: { x: 5, y: 5 } },
  { id: "fill_ins", label: VE_LABEL.fill_ins, at: { x: 2, y: 2 } },
  { id: "time_wasters", label: VE_LABEL.time_wasters, at: { x: 5, y: 2 } },
];

type MapItem = { id: string; title: string; pane: ValueEffortQuadrant | null } & {
  x: number | null;
  y: number | null;
};

/** "effort 2, impact 5, Quick Wins". */
function positionText(at: { x: number | null; y: number | null }): string {
  if (at.x === null && at.y === null) return "not placed yet";
  const parts = [`effort ${at.x ?? "not set"}`, `impact ${at.y ?? "not set"}`];
  const pane =
    at.x !== null && at.y !== null
      ? effortImpactPane({ id: "", text: "", effort: at.x, impact: at.y })
      : null;
  return pane ? `${parts.join(", ")}, ${VE_LABEL[pane]}` : parts.join(", ");
}

export function EffortImpactMatrix({
  ideas,
  onPlace,
}: {
  ideas: readonly WorkshopRunItem[];
  onPlace: (itemId: string, at: MatrixAt) => void;
}) {
  const items = useMemo<MapItem[]>(
    () =>
      ideas.map((i) => ({
        id: i.id,
        title: shortText(i.text, 60),
        pane: effortImpactPane(i),
        x: i.effort ?? null,
        y: i.impact ?? null,
      })),
    [ideas]
  );
  return (
    <div className="space-y-2">
      <DragMatrix<MapItem>
        items={items}
        xAxis={AXIS}
        yAxis={AXIS}
        yLabel="↑ Impact"
        xLabel="Effort →"
        label="Effort × Impact matrix"
        help={`Drag a dot, or focus it and use the arrow keys: Left and Right change effort, Up and Down change impact. ${HIGH_FROM} or more is high.`}
        panes={PANES}
        places={PLACES}
        positionText={positionText}
        itemName={(s) => s.title}
        chipLabel={(s) => `${s.title}: not placed yet. Drag onto the matrix, or pick a pane.`}
        dotClass={(s) => (s.pane ? PANE_DOT[s.pane] : UNPLACED_DOT)}
        onPlace={(id, at) => onPlace(id, at)}
        legend={
          <ul className="flex flex-wrap justify-center gap-3 text-xs" aria-label="Pane legend">
            {VE_QUADRANTS.map((q) => (
              <li key={q} className="flex items-center gap-1.5 text-sub">
                <span className={cn("h-3 w-3 rounded-full", PANE_DOT[q])} aria-hidden="true" />
                {VE_LABEL[q]}
              </li>
            ))}
          </ul>
        }
      />
      <ul className="space-y-1 text-xs text-sub">
        {VE_QUADRANTS.map((q) => (
          <li key={q} className="min-w-0">
            <span className="font-medium text-text">{VE_LABEL[q]}:</span>{" "}
            {VE_MEANING[q].replace(/value/g, "impact")}
          </li>
        ))}
      </ul>
    </div>
  );
}
