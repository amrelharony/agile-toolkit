"use client";

/**
 * A Celebration Grid board as the grid (lib/retro/celebration-grid): the
 * three behaviours across (mistakes, experiments, practices), what worked
 * on top and what didn't below, each cell with its cards, our note on its
 * learning zone and its top cards. On a phone it is one column of three
 * blocks, two cells each. Experiments are marked "Most to learn here", and
 * a line under the grid says how many cards are experiments. The practice's
 * credit closes it, naming only the Celebration Grid.
 *
 * Read only: it draws whatever board it gets. Retro passes the cards this
 * screen shows (a live room's hidden cards stay hidden); the Management
 * Kit passes the newest grid.
 */

import { useId, useMemo } from "react";
import { SectionCreditLine } from "@/components/sectioned/section-credit";
import { CELEBRATION_GRID_CREDIT, PRACTICE_NAMES } from "@/lib/management-kit/credit";
import {
  GRID_BEHAVIOURS,
  GRID_BEHAVIOUR_LABEL,
  GRID_LEARNING_BEHAVIOUR,
  GRID_OUTCOMES,
  GRID_TOP_LABEL,
  GRID_ZONES,
  experimentShare,
  experimentShareLine,
  gridCell,
  gridCells,
  type GridBoard,
  type GridCell,
} from "@/lib/retro/celebration-grid";
import { cn } from "@/lib/utils";
import { themed } from "@/lib/utils/theme-color";

const cardsLabel = (n: number) => `${n} ${n === 1 ? "card" : "cards"}`;
const votesLabel = (n: number) => `${n} ${n === 1 ? "vote" : "votes"}`;

function GridCellView({ cell }: { cell: GridCell }) {
  return (
    <div
      className="min-w-0 space-y-1.5 rounded-md border border-l-4 border-border bg-bg p-2.5"
      style={{ borderLeftColor: themed(cell.color) }}
    >
      <p className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
        <span className="min-w-0 break-words text-sm font-semibold text-text">
          {cell.icon && (
            <span aria-hidden="true" className="mr-1">
              {cell.icon}
            </span>
          )}
          {cell.label}
        </span>
        <span className="shrink-0 text-xs text-sub">
          {cardsLabel(cell.count)}
          {cell.votes > 0 && ` · ${votesLabel(cell.votes)}`}
        </span>
      </p>
      <p className="text-xs text-sub">{GRID_ZONES[cell.key]}</p>
      {cell.top.length > 0 && (
        <ul className="space-y-1" aria-label={`${GRID_TOP_LABEL} in ${cell.label}`}>
          {cell.top.map((c) => (
            <li key={c.id} className="break-words text-xs text-text">
              {c.text}
              {c.votes > 0 && <span className="text-sub"> ({votesLabel(c.votes)})</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function CelebrationGridSummary({
  board,
  className,
}: {
  board: GridBoard;
  className?: string;
}) {
  const id = useId();
  const headingId = `${id}-heading`;
  const cells = useMemo(() => gridCells(board), [board]);
  const { experiments, total } = experimentShare(cells);

  return (
    <section
      aria-labelledby={headingId}
      className={cn("space-y-3 rounded-lg border border-border bg-card p-3", className)}
    >
      <h3 id={headingId} className="text-sm font-semibold text-text">
        {PRACTICE_NAMES.grid}
      </h3>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {GRID_BEHAVIOURS.map((behaviour) => {
          const learning = behaviour === GRID_LEARNING_BEHAVIOUR;
          const blockId = `${id}-${behaviour}`;
          return (
            <div
              key={behaviour}
              role="group"
              aria-labelledby={blockId}
              className={cn(
                "grid min-w-0 gap-2 rounded-md border p-2 md:row-span-3 md:grid-rows-subgrid",
                learning ? "border-accent" : "border-transparent"
              )}
            >
              <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1">
                <h4 id={blockId} className="text-sm font-semibold text-text">
                  {GRID_BEHAVIOUR_LABEL[behaviour]}
                </h4>
                {learning && (
                  <span className="rounded-full border border-accent px-2 py-0.5 text-xs font-semibold text-accent">
                    Most to learn here
                  </span>
                )}
              </div>
              {GRID_OUTCOMES.map((outcome) => {
                const cell = gridCell(cells, behaviour, outcome);
                return cell ? <GridCellView key={cell.key} cell={cell} /> : null;
              })}
            </div>
          );
        })}
      </div>
      {total > 0 && <p className="text-xs text-sub">{experimentShareLine(experiments, total)}</p>}
      <SectionCreditLine credit={CELEBRATION_GRID_CREDIT} />
    </section>
  );
}
