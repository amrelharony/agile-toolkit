"use client";

/**
 * A round's dimensions as bars, for a check with fewer than 3 scored
 * dimensions (or more than a radar holds): each bar filled to its share of
 * the scale, with the compared round's score as a dashed mark. Inside a
 * `ChartFigure`, so its summary and "View as table" carry the numbers and
 * the drawing is hidden from screen readers; the band shows as words in
 * the results beside it, never as colour alone.
 */

import { ChartFigure } from "@/components/shared/chart-card";
import type { ChartTable } from "@/lib/charts/chart-text";
import { scoreText } from "@/lib/assessments/format";
import type { DimensionScore } from "@/lib/assessments/score";

export interface DimensionBarsProps {
  /** The figure's accessible name. */
  label: string;
  dimensions: readonly DimensionScore[];
  range: { min: number; max: number };
  /** The compared round's dimensions, drawn as a dashed mark on each bar. */
  compare?: readonly DimensionScore[] | null;
  summary: string;
  table: ChartTable;
  className?: string;
}

/** A score as a 0–100 share of the scale, clamped. */
function pctOf(score: number, range: { min: number; max: number }): number {
  const span = range.max - range.min;
  if (!(span > 0)) return 0;
  return Math.max(0, Math.min(100, ((score - range.min) / span) * 100));
}

export function DimensionBars({
  label,
  dimensions,
  range,
  compare,
  summary,
  table,
  className,
}: DimensionBarsProps) {
  return (
    <ChartFigure label={label} summary={summary} table={table} className={className}>
      <ul className="space-y-3" data-testid="dimension-bars">
        {dimensions.map((d) => {
          const before = compare?.find((c) => c.id === d.id)?.score ?? null;
          return (
            <li key={d.id} className="min-w-0 space-y-1">
              <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-2 text-sm">
                <span className="min-w-0 break-words text-text">{d.label}</span>
                <span className="font-data text-xs text-sub">
                  {d.score === null
                    ? "no score"
                    : `${scoreText(d.score)} of ${scoreText(range.max)}`}
                </span>
              </div>
              <div className="relative h-3 w-full rounded-full border border-border bg-surface-deep">
                {d.score !== null && (
                  <div
                    className="absolute inset-y-0 left-0 rounded-full bg-accent"
                    style={{ width: `${pctOf(d.score, range)}%` }}
                  />
                )}
                {before !== null && (
                  <div
                    className="absolute -inset-y-1 w-0 border-l-2 border-dashed border-sub"
                    style={{ left: `${pctOf(before, range)}%` }}
                    data-series="compare"
                  />
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </ChartFigure>
  );
}
