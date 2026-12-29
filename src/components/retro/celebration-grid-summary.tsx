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

import { useId, useMemo, type CSSProperties } from "react";
import { InkArt } from "@/components/ink/ink-art";
import { Tally } from "@/components/ink/tally";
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
  type GridBehaviour,
  type GridBoard,
  type GridCell,
} from "@/lib/retro/celebration-grid";
import { cn } from "@/lib/utils";
import { GRID_CELL_ART } from "./celebration-grid/cell-art";
import { columnTone } from "./column-paper";

/** The paper the experiments are on. */
const EXPERIMENTS = { "--note": "var(--pigment-accent)" } as CSSProperties;

const cardsLabel = (n: number) => `${n} ${n === 1 ? "card" : "cards"}`;
const votesLabel = (n: number) => `${n} ${n === 1 ? "vote" : "votes"}`;

/** Cards a cell draws; past that its number says the rest. */
const CELL_CARDS = 12;

function GridCellView({ cell }: { cell: GridCell }) {
  return (
    <div className="min-w-0 space-y-2 border-t-[1.5px] border-text p-3">
      <div className="flex min-w-0 items-center gap-3">
        <InkArt drawing={GRID_CELL_ART[cell.key]} still rich className="h-16 w-16 shrink-0" />
        <div className="min-w-0 flex-1 space-y-1">
          <p>
            <span className="block break-words text-sm font-semibold text-text">{cell.label}</span>
            <span className="block text-xs text-sub">
              {cardsLabel(cell.count)}
              {cell.votes > 0 && ` · ${votesLabel(cell.votes)}`}
            </span>
          </p>
          <Tally
            shape="card"
            count={cell.count}
            limit={CELL_CARDS}
            tone={columnTone(cell.color)}
            className="-ml-1 flex min-h-5"
          />
        </div>
      </div>
      <p className="text-xs text-sub">{GRID_ZONES[cell.key]}</p>
      {cell.top.length > 0 && (
        <ul className="ink-points space-y-1" aria-label={`${GRID_TOP_LABEL} in ${cell.label}`}>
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

/**
 * Three columns of one ruled board from md, the experiments' laid over the other
 * two; three boards of two cells under each other on a phone. On paper they lie level:
 * the raised edge would be left behind at the foot of the sheet before.
 */
const BLOCK: Record<GridBehaviour, string> = {
  mistake: "ink-box md:rounded-r-none md:border-r-0",
  experiment: "ink-note md:z-10 md:-my-2 md:pb-2 print:my-0 print:pb-0",
  practice: "ink-box md:rounded-l-none md:border-l-0",
};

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
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3 md:gap-0 md:py-2">
        {GRID_BEHAVIOURS.map((behaviour) => {
          const learning = behaviour === GRID_LEARNING_BEHAVIOUR;
          const blockId = `${id}-${behaviour}`;
          return (
            <div
              key={behaviour}
              role="group"
              aria-labelledby={blockId}
              className={cn(
                "relative grid min-w-0 md:row-span-3 md:grid-rows-subgrid",
                BLOCK[behaviour]
              )}
              style={learning ? EXPERIMENTS : undefined}
            >
              <div
                className={cn(
                  "flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1 px-3 py-2",
                  learning && "md:pt-4 print:pt-2"
                )}
              >
                <h4 id={blockId} className="text-sm font-semibold text-text">
                  {GRID_BEHAVIOUR_LABEL[behaviour]}
                </h4>
                {learning && (
                  <span className="-rotate-1 rounded-[3px_5px_4px_6px] border border-text bg-card px-2 py-0.5 text-xs font-semibold text-text">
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
