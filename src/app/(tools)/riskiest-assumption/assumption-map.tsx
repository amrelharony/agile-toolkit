/**
 * The canvas as one map: risk going up, evidence going across, and a pin for
 * every ranked assumption in the cell of its own two ratings, with its place
 * in the ranking on it. The panes divide where the ranking divides them
 * (quadrantOf). A picture only: the lists beside it, which carry the same
 * pins, and the cards say all of it in words.
 */

import { useMemo } from "react";
import { MapAxes } from "@/components/ink/diagram";
import { InkArt } from "@/components/ink/ink-art";
import { MapDot } from "@/components/ink/map-dot";
import {
  quadrantOf,
  ratingOf,
  type Quadrant,
  type RankedAssumption,
} from "@/lib/assumptions/model";
import { MONITOR } from "@/lib/ink/drawings/options/matrix";
import {
  CRACKED_BLOCK,
  SHELVED,
  SOLID_STONES,
} from "@/lib/ink/drawings/options/riskiest-assumption";
import type { InkDrawing } from "@/lib/ink/types";
import { cn } from "@/lib/utils";
import { QUADRANTS } from "./view";

/** Room for the panes' names over the top row of each pane, in percent of the map. */
const STRIP = 7;
const ROW = (100 - 2 * STRIP) / 5;
const COLUMN = 20;
/** More pins than this in one cell show as three and how many more. */
const CELL_PINS = 4;

/** Where the cell of a risk and an evidence rating (1 to 5) starts, in percent from the top left. */
export function cellAt(risk: number, evidence: number): { left: number; top: number } {
  const strips = risk >= 3 ? 1 : 2;
  return { left: (evidence - 1) * COLUMN, top: strips * STRIP + (5 - risk) * ROW };
}

/** A pin's fill, on the map, in the lists beside it and on its card. */
export const PIN: Record<Quadrant, string> = {
  "test-first": "bg-danger",
  monitor: "bg-warning",
  defer: "bg-sub",
  solid: "bg-success",
};

/** What a pin says, wherever it stands: its place in the ranking, while that is two figures at most. */
export const pinMark = (rank: number | undefined) => (rank && rank <= 99 ? rank : "");

interface Pane {
  art: InkDrawing;
  /** The cells its picture may stand in ("risk:evidence"), the first with no pin in it. */
  spots: readonly string[];
  paint: string;
  ink: string;
  right: boolean;
}

const PANES: Record<Quadrant, Pane> = {
  "test-first": {
    art: CRACKED_BLOCK,
    spots: ["3:1", "3:3", "4:3", "4:1", "3:2", "5:3", "4:2", "5:2"],
    paint: "bg-danger/10",
    ink: "text-danger",
    right: false,
  },
  monitor: {
    art: MONITOR,
    spots: ["3:5", "3:4", "4:5", "4:4", "5:4"],
    paint: "bg-warning/10",
    ink: "text-warning",
    right: true,
  },
  defer: {
    art: SHELVED,
    spots: ["1:1", "1:3", "2:3", "1:2", "2:2"],
    paint: "bg-surface",
    ink: "text-sub",
    right: false,
  },
  solid: {
    art: SOLID_STONES,
    spots: ["1:5", "1:4", "2:4"],
    paint: "bg-success/10",
    ink: "text-success",
    right: true,
  },
};

/** Where a pane's picture stands: in the first of its cells without a pin; nowhere once all have one. */
export function pictureCell(pane: Quadrant, taken: ReadonlySet<string>): string | undefined {
  return PANES[pane].spots.find((s) => !taken.has(s));
}

const cellBox = ({ left, top }: { left: number; top: number }) => ({
  left: `${left}%`,
  top: `${top}%`,
  width: `${COLUMN}%`,
  height: `${ROW}%`,
});

const ACROSS = 3 * COLUMN;
const DOWN = STRIP + 3 * ROW;
const paneBox = (q: Quadrant) => {
  const high = q === "test-first" || q === "monitor";
  const right = PANES[q].right;
  return {
    left: `${right ? ACROSS : 0}%`,
    width: `${right ? 100 - ACROSS : ACROSS}%`,
    top: `${high ? 0 : DOWN}%`,
    height: `${high ? DOWN : 100 - DOWN}%`,
  };
};

interface Cell {
  key: string;
  at: { left: number; top: number };
  pane: Quadrant;
  ranks: number[];
}

/** The ranked assumptions by the cell their ratings put them in, best rank first in each. */
export function pinCells(ranked: readonly RankedAssumption[]): Cell[] {
  const cells = new Map<string, Cell>();
  for (const { assumption: a, rank } of ranked) {
    const risk = ratingOf(a.riskLevel);
    const evidence = ratingOf(a.evidenceLevel);
    const pane = quadrantOf(a);
    if (risk === null || evidence === null || !pane) continue;
    const key = `${risk}:${evidence}`;
    const cell = cells.get(key) ?? { key, at: cellAt(risk, evidence), pane, ranks: [] };
    cell.ranks.push(rank);
    cells.set(key, cell);
  }
  return Array.from(cells.values());
}

const LEVELS = [1, 2, 3, 4, 5];

export function AssumptionMap({ ranked }: { ranked: readonly RankedAssumption[] }) {
  const cells = useMemo(() => pinCells(ranked), [ranked]);
  const taken = new Set(cells.map((c) => c.key));
  return (
    <div className="mx-auto w-full max-w-md text-xs text-sub @container" aria-hidden="true">
      <p className="mb-1 font-semibold text-text">Risk</p>
      <div className="grid grid-cols-[1.125rem_minmax(0,1fr)]">
        <div className="relative font-data">
          {LEVELS.map((n) => (
            <span
              key={n}
              className="absolute left-0 -translate-y-1/2 leading-none"
              style={{ top: `${cellAt(n, 1).top + ROW / 2}%` }}
            >
              {n}
            </span>
          ))}
        </div>
        <div className="relative aspect-square">
          <div className="absolute inset-0 overflow-hidden rounded-lg border border-border bg-bg">
            {QUADRANTS.map((q) => {
              const pane = PANES[q.id];
              return (
                <div key={q.id} className={cn("absolute", pane.paint)} style={paneBox(q.id)}>
                  <span
                    className={cn(
                      "absolute top-0.5 text-xs font-semibold leading-4 @sm:top-1 @sm:text-sm @sm:leading-5",
                      pane.right ? "right-2" : "left-2",
                      pane.ink
                    )}
                  >
                    {q.label}
                  </span>
                </div>
              );
            })}
          </div>
          {QUADRANTS.map((q) => {
            const spot = pictureCell(q.id, taken);
            if (!spot) return null;
            const [risk, evidence] = spot.split(":").map(Number);
            return (
              <span
                key={q.id}
                className="absolute flex items-center justify-center"
                style={cellBox(cellAt(risk, evidence))}
              >
                <InkArt
                  drawing={PANES[q.id].art}
                  still
                  rich
                  className="h-9 w-9 opacity-80 @sm:h-14 @sm:w-14"
                />
              </span>
            );
          })}
          <MapAxes x={ACROSS / 100} y={1 - DOWN / 100} />
          {cells.map((c) => {
            const shown = c.ranks.length > CELL_PINS ? c.ranks.slice(0, CELL_PINS - 1) : c.ranks;
            const more = c.ranks.length - shown.length;
            return (
              <span
                key={c.key}
                data-cell={c.key}
                className="absolute flex items-center justify-center"
                style={cellBox(c.at)}
              >
                {/* Two to a row, clear of the lines between the panes. */}
                <span className="flex w-max max-w-[3.375rem] shrink-0 flex-wrap items-center justify-center gap-0.5 @sm:max-w-[3.75rem]">
                  {shown.map((rank) => (
                    <MapDot key={rank} className={cn("h-5 w-5 @sm:h-6 @sm:w-6", PIN[c.pane])}>
                      {pinMark(rank)}
                    </MapDot>
                  ))}
                  {more > 0 && (
                    <span className="rounded-full bg-text px-1 font-data font-bold leading-5 text-bg [print-color-adjust:exact] @sm:leading-6">
                      +{more}
                    </span>
                  )}
                </span>
              </span>
            );
          })}
        </div>
      </div>
      <div className="ml-[1.125rem] mt-1 grid grid-cols-5 text-center font-data leading-none">
        {LEVELS.map((n) => (
          <span key={n}>{n}</span>
        ))}
      </div>
      <p className="mt-1 text-right font-semibold text-text">Evidence</p>
    </div>
  );
}
