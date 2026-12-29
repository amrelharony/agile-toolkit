"use client";

import {
  BUG_PRIORITIES,
  BUG_SEVERITIES,
  type BugPriority,
  type BugSeverity,
} from "@/lib/stores/workspace-types";
import {
  CELL_ADVICE,
  PRIORITY_LABEL,
  SEVERITY_LABEL,
  mismatched,
  type GridCounts,
} from "@/lib/bug-triage/model";
import { InkArt } from "@/components/ink/ink-art";
import { PoleFlag } from "@/components/ink/ruler";
import { draftBox, draftLine } from "@/lib/ink/draft";
import { cn } from "@/lib/utils";
import { PRIORITY_ART, SEVERITY_ART, Swarm } from "./bug-art";

export interface GridCell {
  severity: BugSeverity;
  priority: BugPriority;
}

const plural = (n: number) => (n === 1 ? "1 open bug" : `${n} open bugs`);

/** The sheet, and its lines at the quarters. It is stretched over the cells, so the lines fall between them. */
const SHEET = 400;
const EDGE = draftBox(0, 0, SHEET, SHEET, { seed: 5, r: 4 });
const LINES = [100, 200, 300]
  .map(
    (at) =>
      draftLine(at, 0, at, SHEET, { seed: at }) + draftLine(0, at, SHEET, at, { seed: at + 7 })
  )
  .join("");

/** The nearer to the worst corner (critical, now), the warmer the paper: a hint beside the words. */
const HEAT = ["", "", "", "bg-danger/5", "bg-danger/10", "bg-danger/15", "bg-danger/20"];
const heatOf = (severity: number, priority: number) => HEAT[6 - severity - priority];

/**
 * The 4 × 4 grid: severity rows (how bad) by priority columns (how soon), one
 * ruled sheet. Each cell shows its open count as a number, never as a colour
 * alone, with a bug drawn for each up to four, and the word "Check" where the
 * two don't sit well together. Tapping a cell lists its bugs. Short labels
 * keep it inside a 375 px phone.
 */
export function BugGrid({
  counts,
  selected,
  onSelect,
}: {
  counts: GridCounts;
  selected: GridCell | null;
  onSelect: (cell: GridCell | null) => void;
}) {
  return (
    <div
      role="group"
      aria-label="Open bugs by severity and priority"
      className="grid break-inside-avoid grid-cols-[minmax(0,3.75rem)_repeat(4,minmax(0,1fr))] grid-rows-[auto_repeat(4,minmax(4.25rem,1fr))] sm:grid-cols-[minmax(0,7.25rem)_repeat(4,minmax(0,1fr))]"
    >
      <span aria-hidden="true" />
      {BUG_PRIORITIES.map((p) => (
        <span
          key={p}
          className="-mx-1 flex flex-col items-center gap-0.5 pb-1.5 text-center text-xs font-medium text-sub"
          aria-hidden="true"
        >
          <InkArt drawing={PRIORITY_ART[p]} still className="h-8 w-8 sm:h-9 sm:w-9" />
          <span>{PRIORITY_LABEL[p]}</span>
        </span>
      ))}
      {BUG_SEVERITIES.map((s, i) => (
        <GridRow
          key={s}
          severity={s}
          row={i}
          counts={counts}
          selected={selected}
          onSelect={onSelect}
        />
      ))}
      {/* A place of its own in the grid, over the cells: laid over the whole grid, the lines
          printed at the top of the page. */}
      <span
        className="pointer-events-none relative col-start-2 col-end-6 row-start-2 row-end-6"
        aria-hidden="true"
      >
        <svg
          viewBox={`0 0 ${SHEET} ${SHEET}`}
          preserveAspectRatio="none"
          className="absolute inset-0 h-full w-full overflow-visible"
          focusable="false"
        >
          <path
            className="ink-rule ink-tone-sub"
            d={LINES}
            strokeWidth={1.25}
            vectorEffect="non-scaling-stroke"
          />
          <path
            className="ink-rule ink-tone-ink"
            d={EDGE}
            strokeWidth={2}
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      </span>
    </div>
  );
}

function GridRow({
  severity,
  row,
  counts,
  selected,
  onSelect,
}: {
  severity: BugSeverity;
  row: number;
  counts: GridCounts;
  selected: GridCell | null;
  onSelect: (cell: GridCell | null) => void;
}) {
  // Every cell says where it is, or the ruled sheet lying over them would push them on.
  const gridRow = row + 2;
  return (
    <>
      <span
        className="col-start-1 flex flex-col items-center justify-center gap-0.5 pr-1 text-xs font-medium text-sub sm:flex-row sm:justify-start sm:gap-2"
        style={{ gridRow }}
        aria-hidden="true"
      >
        <InkArt
          drawing={SEVERITY_ART[severity]}
          still
          className="h-8 w-8 shrink-0 sm:h-10 sm:w-10"
        />
        <span>{SEVERITY_LABEL[severity]}</span>
      </span>
      {BUG_PRIORITIES.map((priority, column) => {
        const n = counts[severity][priority];
        const check = mismatched(severity, priority);
        const on = selected?.severity === severity && selected.priority === priority;
        return (
          <button
            key={priority}
            type="button"
            aria-pressed={on}
            aria-label={`${SEVERITY_LABEL[severity]} × ${PRIORITY_LABEL[priority]}: ${plural(n)}${
              check && n > 0 ? ", check" : ""
            }. ${CELL_ADVICE[severity][priority]}.`}
            data-cell={`${severity}:${priority}`}
            style={{ gridRow, gridColumn: column + 2 }}
            onClick={() => onSelect(on ? null : { severity, priority })}
            className={cn(
              "group relative flex min-w-0 flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-center transition-colors",
              "focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
              on ? "bg-accent/15" : heatOf(row, column)
            )}
          >
            <span className="flex flex-col items-center gap-x-2 sm:flex-row">
              <span
                className={cn(
                  "font-mono text-lg font-semibold leading-6 tabular-nums",
                  n > 0 ? "text-text" : "text-sub"
                )}
              >
                {n}
              </span>
              <Swarm severity={severity} count={n} />
            </span>
            {check && n > 0 && (
              <span className="flex items-center gap-1 text-xs font-medium text-warning">
                <PoleFlag color="var(--warning)" className="h-3.5 w-2.5" />
                Check
              </span>
            )}
            <span
              className={cn(
                "pointer-events-none absolute inset-0.5 rounded-lg border-[2.5px] sm:inset-1",
                on ? "border-accent" : "border-accent/40 opacity-0 group-hover:opacity-100"
              )}
              aria-hidden="true"
            />
          </button>
        );
      })}
    </>
  );
}
