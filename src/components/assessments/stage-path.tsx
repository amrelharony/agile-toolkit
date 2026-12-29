"use client";

/**
 * A profile check's result (which stage a team sounds like) as the places on
 * a path, in place of the radar: a tent, a storm, a bridge, a flag on a hill.
 * The highest stage is painted with a pen's ring round it, one close behind
 * it has a dashed ring, and the others are quiet outlines. None is ticked
 * off: a profile says where a team is most of the time, not how far it got.
 *
 * Inside a `ChartFigure`: its summary and "View as table" carry the numbers,
 * and the drawing is hidden from screen readers.
 */

import { InkArt } from "@/components/ink/ink-art";
import { SeriesKey } from "@/components/charts/radar-figure";
import { ChartFigure } from "@/components/shared/chart-card";
import { scoreText } from "@/lib/assessments/format";
import type { DimensionScore } from "@/lib/assessments/score";
import type { ChartTable } from "@/lib/charts/chart-text";
import { nib } from "@/lib/ink/draft";
import { STAGE_PICTURES } from "@/lib/ink/drawings/options/assessments";
import { ring } from "@/lib/ink/pen";
import { outlined } from "@/lib/ink/unpainted";
import { cn } from "@/lib/utils";

const RING = ring(40, 40, 37, 36, -2.3, 0.3);
const RING_LINE = nib(RING, 2.6, 5);

/** Within this of the highest, a team is between the two (the verdict says so in words). */
const CLOSE = 0.25;

const QUIET = Object.fromEntries(
  Object.entries(STAGE_PICTURES).map(([id, drawing]) => [id, outlined(drawing)])
);

export type StageStanding = "leader" | "close" | "other";

/** How each stage stands to the highest one; a tie makes them all leaders. */
export function stageStandings(
  dimensions: readonly Pick<DimensionScore, "id" | "score">[],
  leading: readonly string[]
): StageStanding[] {
  const top = dimensions.find((d) => leading.includes(d.id))?.score ?? null;
  return dimensions.map((d) =>
    leading.includes(d.id)
      ? "leader"
      : top !== null && d.score !== null && top - d.score <= CLOSE + 1e-9
        ? "close"
        : "other"
  );
}

/** Whether there is a picture for each of these dimensions. */
export const hasStagePictures = (dimensions: readonly Pick<DimensionScore, "id">[]) =>
  dimensions.every((d) => d.id in STAGE_PICTURES);

export function StagePath({
  label,
  dimensions,
  leading,
  current,
  compare = null,
  summary,
  table,
}: {
  /** The figure's accessible name. */
  label: string;
  /** In the check's order. */
  dimensions: readonly DimensionScore[];
  /** The highest stage, by id; ties list all (`RoundScore.leading`). */
  leading: readonly string[];
  /** Names this round, and the compared one if there is one. */
  current: string;
  compare?: { dimensions: readonly DimensionScore[]; label: string } | null;
  summary: string;
  table: ChartTable;
}) {
  const standings = stageStandings(dimensions, leading);
  return (
    <ChartFigure label={label} summary={summary} table={table}>
      <div className="space-y-3" data-testid="stage-path">
        <div className="relative mx-auto grid max-w-[30rem] grid-cols-4">
          {/* The way they stand on. */}
          <svg
            viewBox="0 0 100 10"
            preserveAspectRatio="none"
            className="absolute inset-x-0 top-14 h-2.5 w-full"
            focusable="false"
          >
            <path
              className="ink-rule ink-tone-ink"
              d="M1 6.4C16 3 30 7.4 50 5.2S82 6.8 99 4.4"
              strokeWidth={1.75}
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          {dimensions.map((d, i) => {
            const standing = standings[i];
            const before = compare?.dimensions.find((c) => c.id === d.id)?.score ?? null;
            return (
              <div
                key={d.id}
                className="relative flex min-w-0 flex-col items-center text-center"
                data-stage={standing}
              >
                <span className="relative inline-flex h-20 w-full max-w-20 items-center justify-center">
                  <svg
                    viewBox="0 0 80 80"
                    className="absolute inset-0 h-full w-full"
                    focusable="false"
                  >
                    {standing !== "other" && <path className="ink-paint ink-fill-paper" d={RING} />}
                    {standing === "leader" && <path d={RING_LINE} fill="var(--accent)" />}
                    {standing === "close" && (
                      <path
                        className="ink-rule ink-tone-sub"
                        d={RING}
                        strokeWidth={1.75}
                        strokeDasharray="4 5"
                      />
                    )}
                  </svg>
                  <InkArt
                    drawing={standing === "leader" ? STAGE_PICTURES[d.id] : QUIET[d.id]}
                    still
                    rich
                    prints
                    className="relative h-12 w-12"
                  />
                </span>
                <span
                  className={cn(
                    "mt-1 max-w-full text-xs [overflow-wrap:anywhere]",
                    standing === "leader" ? "font-semibold text-text" : "text-sub"
                  )}
                >
                  {d.label}
                </span>
                {d.score === null ? (
                  <span className="text-xs text-sub">no score</span>
                ) : (
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 font-data",
                      standing === "leader" ? "text-lg/6 font-bold text-text" : "text-sm/6 text-sub"
                    )}
                  >
                    <span
                      className="h-2 w-2 rounded-full bg-accent [print-color-adjust:exact]"
                      data-series="current"
                    />
                    {scoreText(d.score)}
                  </span>
                )}
                {before !== null && (
                  <span
                    className="inline-flex items-center gap-1 font-data text-xs text-sub"
                    data-series="compare"
                  >
                    <span className="h-2 w-2 rounded-full border-[1.75px] border-sub bg-card" />
                    {scoreText(before)}
                  </span>
                )}
              </div>
            );
          })}
        </div>
        <SeriesKey current={current} compare={compare?.label} dotsOnly />
      </div>
    </ChartFigure>
  );
}
