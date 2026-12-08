"use client";

/**
 * Two scores of one check side by side, by dimension: round to round, the
 * team against its stakeholders, or someone's own view against others'.
 * Each change reads in words ("up 0.4", "down 0.6"), and a notable one
 * (an eighth of the scale or more, `CHANGE_NOTABLE`) says so in a word as
 * well, never by colour alone. A dimension either side couldn't score says
 * "no score" and has no change.
 */

import { useId } from "react";
import { ChartDataTable } from "@/components/shared/chart-data-table";
import { NO_VALUE, type ChartTable } from "@/lib/charts/chart-text";
import { changeText, labelInSentence, scoreText } from "@/lib/assessments/format";
import { compareScores, type RoundScore } from "@/lib/assessments/score";
import { cn } from "@/lib/utils";

export interface RoundCompareProps {
  /** The earlier round, or the other view. */
  from: { score: RoundScore; label: string };
  /** The round shown. */
  to: { score: RoundScore; label: string };
  /** The word a notable change gets; default "Notable change" ("Views differ" for two views). */
  notableWord?: string;
  className?: string;
}

/** The comparison as table rows: dimension, each side's score, the change. */
export function compareTableOf(
  from: { score: RoundScore; label: string },
  to: { score: RoundScore; label: string },
  notableWord = "Notable change"
): ChartTable {
  const label = (id: string) =>
    to.score.dimensions.find((d) => d.id === id)?.label ??
    from.score.dimensions.find((d) => d.id === id)?.label ??
    id;
  const cell = (n: number | null) => (n === null ? "no score" : scoreText(n));
  return {
    columns: ["Dimension", from.label, to.label, "Change"],
    caption: `${to.label} against ${labelInSentence(from.label)}, of ${scoreText(to.score.range.max)}`,
    rows: compareScores(from.score, to.score).map((c) => [
      label(c.id),
      cell(c.from),
      cell(c.to),
      c.delta === null ? NO_VALUE : `${changeText(c.delta)}${c.notable ? `. ${notableWord}` : ""}`,
    ]),
  };
}

export function RoundCompare({
  from,
  to,
  notableWord = "Notable change",
  className,
}: RoundCompareProps) {
  const changes = compareScores(from.score, to.score);
  const notable = changes.filter((c) => c.notable).length;
  const table = compareTableOf(from, to, notableWord);
  const against = labelInSentence(from.label);
  const captionId = useId();
  return (
    <div className={cn("min-w-0 space-y-2", className)} data-testid="round-compare">
      <p className="text-sm text-sub">
        {notable === 0
          ? `No notable change against ${against}.`
          : `${notable} notable ${notable === 1 ? "change" : "changes"} against ${against}.`}
      </p>
      {/* A phone has no room for four columns: each dimension on its own
          lines, the newer score and the change in view. */}
      <div className="min-w-0 sm:hidden">
        <p id={captionId} className="pb-2 text-xs text-sub">
          {table.caption}
        </p>
        <ul className="min-w-0 space-y-1.5" aria-labelledby={captionId}>
          {table.rows.map((row) => {
            const [name, before, now, change] = row.map(String);
            return (
              <li
                key={name}
                className="min-w-0 rounded-md border border-border bg-card px-3 py-2 text-sm"
              >
                <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3">
                  <span className="min-w-0 break-words font-medium text-text">{name}</span>
                  <span className="font-data text-text">
                    {before}
                    <span aria-hidden="true"> → </span>
                    <span className="sr-only"> to </span>
                    {now}
                  </span>
                </div>
                {change !== NO_VALUE && <p className="text-xs text-sub">{change}</p>}
              </li>
            );
          })}
        </ul>
      </div>
      <ChartDataTable table={table} className="hidden sm:block" />
    </div>
  );
}
