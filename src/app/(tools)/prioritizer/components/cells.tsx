"use client";

/**
 * Shared table-cell atoms for the prioritizer.
 *
 * `ScoreBadge` is the tinted pill a method's score sits in on the WSJF and
 * RICE tabs, in theme tokens (the accent tint), never a hard-coded hex. Under
 * it lies the score's length against the column's best (`share`, 0 to 1).
 */

import { Meter } from "@/components/ink/meter";
import { cn } from "@/lib/utils";

export function ScoreBadge({
  value,
  share,
  className,
}: {
  value: string | number;
  /** What this score is of the highest one in its column. */
  share?: number;
  className?: string;
}) {
  return (
    <span className="inline-flex flex-col items-stretch gap-1.5 align-middle">
      <span
        className={cn(
          "inline-flex min-w-16 items-center justify-center rounded border border-accent/30 bg-accent/10 px-2 py-0.5 font-data text-xs font-bold text-accent",
          className
        )}
      >
        {value}
      </span>
      {share !== undefined && <Meter small value={share} max={1} />}
    </span>
  );
}

/** A score against the highest one of its column, 0 to 1; undefined when no score is over zero. */
export function shareOfTop(
  score: number | null,
  scores: readonly (number | null)[]
): number | undefined {
  const top = Math.max(0, ...scores.map((s) => s ?? 0));
  return score === null || top <= 0 ? undefined : Math.max(0, score) / top;
}
