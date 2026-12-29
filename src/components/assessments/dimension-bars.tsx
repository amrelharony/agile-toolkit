"use client";

/**
 * A round's dimensions as bars, for a check with fewer than 3 scored
 * dimensions (or more than a radar holds): each bar filled to its share of
 * the scale, with a notch where each band ends and the compared round's score
 * as a hollow dot over it. Inside a
 * `ChartFigure`, so its summary and "View as table" carry the numbers and
 * the drawing is hidden from screen readers; the band shows as words in
 * the results beside it, never as colour alone.
 */

import { ChartFigure } from "@/components/shared/chart-card";
import type { ChartTable } from "@/lib/charts/chart-text";
import { scoreText } from "@/lib/assessments/format";
import type { DimensionScore } from "@/lib/assessments/score";
import { ScoreTrack } from "./score-track";

export interface DimensionBarsProps {
  /** The figure's accessible name. */
  label: string;
  dimensions: readonly DimensionScore[];
  range: { min: number; max: number };
  /** Where a dimension's bands end, by its id. */
  breaks?: (id: string) => readonly number[];
  /** The compared round's dimensions, drawn as a hollow dot over each bar. */
  compare?: readonly DimensionScore[] | null;
  summary: string;
  table: ChartTable;
  className?: string;
}

export function DimensionBars({
  label,
  dimensions,
  range,
  breaks,
  compare,
  summary,
  table,
  className,
}: DimensionBarsProps) {
  return (
    <ChartFigure label={label} summary={summary} table={table} className={className}>
      <ul className="space-y-3" data-testid="dimension-bars">
        {dimensions.map((d) => (
          <li key={d.id} className="min-w-0 space-y-1">
            <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-2 text-sm">
              <span className="min-w-0 break-words text-text">{d.label}</span>
              <span className="font-data text-xs text-sub">
                {d.score === null ? "no score" : `${scoreText(d.score)} of ${scoreText(range.max)}`}
              </span>
            </div>
            <ScoreTrack
              score={d.score}
              range={range}
              breaks={breaks?.(d.id)}
              before={compare?.find((c) => c.id === d.id)?.score ?? null}
            />
          </li>
        ))}
      </ul>
    </ChartFigure>
  );
}
