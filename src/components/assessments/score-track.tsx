"use client";

import type { AssessmentBand } from "@/lib/assessments/types";
import { cn } from "@/lib/utils";

/** How far along the scale a score lies, from 0 to 100. */
export function scoreShare(score: number, range: { min: number; max: number }): number {
  const span = range.max - range.min;
  if (!(span > 0)) return 0;
  return Math.max(0, Math.min(100, ((score - range.min) / span) * 100));
}

/** Where one band ends and the next begins. */
export function bandBreaks(bands: readonly Pick<AssessmentBand, "min">[]): number[] {
  return bands.slice(1).map((b) => b.min);
}

/**
 * A score as a tube filled along its check's scale, with a notch under it
 * where each band ends, and a hollow dot over it where the compared round had
 * it. Without a score it is an empty tube in dashes. Decorative: the score and
 * its band are written beside it.
 */
export function ScoreTrack({
  score,
  range,
  breaks = [],
  before = null,
  fill,
  className,
}: {
  score: number | null;
  range: { min: number; max: number };
  breaks?: readonly number[];
  before?: number | null;
  /** The fill's token, for a score with a state of its own, e.g. "bg-danger". */
  fill?: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "relative mb-2.5 mt-1.5 [print-color-adjust:exact]",
        before !== null && "mt-3",
        className
      )}
      aria-hidden="true"
    >
      <div className={cn("meter meter-sm", score === null && "border-dashed")}>
        {score !== null && (
          <div
            className={cn("meter-fill", fill)}
            style={{ width: `${scoreShare(score, range)}%` }}
          />
        )}
      </div>
      {/* Inside the tube's own rim and padding, where its fill is measured. */}
      <div className="absolute inset-x-[2.75px] inset-y-0">
        {breaks.map((at) => (
          <span
            key={at}
            className="absolute top-full h-1.5 w-0.5 -translate-x-1/2 bg-sub"
            style={{ left: `${scoreShare(at, range)}%` }}
            data-break={at}
          />
        ))}
        {before !== null && (
          <span
            className="absolute bottom-full mb-px h-2 w-2 -translate-x-1/2 rounded-full border-[1.75px] border-sub bg-card"
            style={{ left: `${scoreShare(before, range)}%` }}
            data-series="compare"
          />
        )}
      </div>
    </div>
  );
}
