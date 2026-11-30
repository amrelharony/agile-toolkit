"use client";

/**
 * Two scores of one check side by side, by dimension: round to round, the
 * team against its stakeholders, or someone's own view against others'.
 * Each change reads in words ("up 0.4", "down 0.6"), and a notable one
 * (an eighth of the scale or more, `CHANGE_NOTABLE`) says so in a word as
 * well, never by colour alone. A dimension either side couldn't score says
 * "no score" and has no change.
 */

import { ChartDataTable } from "@/components/shared/chart-data-table";
import { NO_VALUE, type ChartTable } from "@/lib/charts/chart-text";
import { changeText, scoreText } from "@/lib/assessments/format";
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
    caption: `${to.label} against ${from.label.toLowerCase()}, of ${scoreText(to.score.range.max)}`,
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
  return (
    <div className={cn("min-w-0 space-y-2", className)} data-testid="round-compare">
      <p className="text-sm text-sub">
        {notable === 0
          ? `No notable change against ${from.label.toLowerCase()}.`
          : `${notable} notable ${notable === 1 ? "change" : "changes"} against ${from.label.toLowerCase()}.`}
      </p>
      <ChartDataTable table={table} />
    </div>
  );
}
