"use client";

/**
 * Two scores of one check side by side, by dimension: round to round, the
 * team against its stakeholders, or someone's own view against others'.
 * Each change reads in words ("up 0.4", "down 0.6"), and a notable one
 * (an eighth of the scale or more, `CHANGE_NOTABLE`) says so in a word as
 * well, never by colour alone. A dimension either side couldn't score says
 * "no score" and has no change.
 *
 * Beside each change both scores stand on one ruled line, the first hollow
 * and the second solid: an arrow between them for a change over time, a bar
 * for two views that differ.
 */

import { useId, type ReactNode } from "react";
import { Ruler, type RulerMark } from "@/components/ink/ruler";
import { NO_VALUE, type ChartTable } from "@/lib/charts/chart-text";
import { changeText, labelInSentence, scoreText } from "@/lib/assessments/format";
import { compareScores, type RoundScore, type ScoreChange } from "@/lib/assessments/score";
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

const OVER_TIME = "Notable change";

/** The comparison as table rows: dimension, each side's score, the change. */
export function compareTableOf(
  from: { score: RoundScore; label: string },
  to: { score: RoundScore; label: string },
  notableWord = OVER_TIME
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

/** A move this share of the scale is as wide as the arrow's head. */
const ARROW_FROM = 0.06;

/** Both scores of a dimension on one line (see the module comment). */
export function changeMarks(
  { from, to, delta, notable }: Pick<ScoreChange, "from" | "to" | "delta" | "notable">,
  range: { min: number; max: number },
  overTime: boolean
): RulerMark[] {
  const marks: RulerMark[] = [];
  if (from !== null && to !== null && delta !== null) {
    if (notable) marks.push({ kind: "range", from, to });
    if (overTime && Math.abs(delta) >= ARROW_FROM * (range.max - range.min)) {
      marks.push({ kind: "move", from, to });
    }
  }
  if (from !== null) marks.push({ kind: "before", at: from });
  if (to !== null) marks.push({ kind: "now", at: to });
  return marks;
}

function ChangeLine({
  change,
  range,
  overTime,
  className,
}: {
  change: ScoreChange;
  range: { min: number; max: number };
  overTime: boolean;
  className?: string;
}) {
  const steps = range.max - range.min;
  return (
    <Ruler
      min={range.min}
      max={range.max}
      ticks={Number.isInteger(steps) && steps <= 6 ? steps : 4}
      marks={changeMarks(change, range, overTime)}
      className={cn("[print-color-adjust:exact]", className)}
    />
  );
}

export function RoundCompare({ from, to, notableWord = OVER_TIME, className }: RoundCompareProps) {
  const changes = compareScores(from.score, to.score);
  const notable = changes.filter((c) => c.notable).length;
  const table = compareTableOf(from, to, notableWord);
  const against = labelInSentence(from.label);
  const captionId = useId();
  const { range } = to.score;
  // Two views have a word of their own; a change over time keeps the default.
  const overTime = notableWord === OVER_TIME;
  return (
    <div className={cn("@container min-w-0 space-y-2", className)} data-testid="round-compare">
      <p className="text-sm text-sub">
        {notable === 0
          ? `No notable change against ${against}.`
          : `${notable} notable ${notable === 1 ? "change" : "changes"} against ${against}.`}
      </p>
      {/* A phone, or a narrow card, has no room for four columns: each
          dimension on its own lines, the newer score and the change in view. */}
      <div className="min-w-0 @[52rem]:hidden">
        <p id={captionId} className="pb-2 text-xs text-sub">
          {table.caption}
        </p>
        <ul className="grid min-w-0 gap-1.5 @[34rem]:grid-cols-2" aria-labelledby={captionId}>
          {table.rows.map((row, i) => {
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
                <ChangeLine change={changes[i]} range={range} overTime={overTime} />
                {change !== NO_VALUE && <p className="mt-1 text-xs text-sub">{change}</p>}
              </li>
            );
          })}
        </ul>
      </div>
      <CompareTable
        table={table}
        line={(i) => (
          <ChangeLine
            change={changes[i]}
            range={range}
            overTime={overTime}
            className="-mt-2 w-32 shrink-0 @[56rem]:w-44"
          />
        )}
      />
    </div>
  );
}

const PAD = "px-2 py-2 text-left sm:px-3";

/**
 * `ChartDataTable`'s table (a focusable region that scrolls, its first column
 * pinned), with a drawing before the words of the last column: that one's
 * cells hold text only.
 */
function CompareTable({ table, line }: { table: ChartTable; line: (row: number) => ReactNode }) {
  const captionId = useId();
  return (
    <div
      role="region"
      aria-labelledby={captionId}
      tabIndex={0}
      className="relative isolate hidden overflow-x-auto rounded-md focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring @[52rem]:block"
    >
      <table className="w-full border-separate border-spacing-0 text-sm">
        <caption id={captionId} className="pb-2 text-left text-xs text-sub">
          {table.caption}
        </caption>
        <thead>
          <tr className="text-xs text-sub">
            {table.columns.map((column, c) => (
              <th
                key={c}
                scope="col"
                className={cn(
                  "border-b border-border font-medium",
                  PAD,
                  c === 0 && "sticky left-0 z-[1] bg-card"
                )}
              >
                <span className="block w-max max-w-[12rem] [overflow-wrap:anywhere]">{column}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row, r) => {
            const divider = r < table.rows.length - 1 && "border-b border-border";
            const [name, ...cells] = row;
            return (
              <tr key={r}>
                <th
                  scope="row"
                  className={cn("sticky left-0 z-[1] bg-card font-medium text-text", PAD, divider)}
                >
                  <span className="block w-max max-w-[18rem] [overflow-wrap:anywhere]">{name}</span>
                </th>
                {cells.map((value, c) => (
                  <td key={c} className={cn("font-data text-text", PAD, divider)}>
                    {c < cells.length - 1 ? (
                      value
                    ) : (
                      <span className="flex items-center gap-3">
                        {line(r)}
                        <span className="min-w-0">{value}</span>
                      </span>
                    )}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
