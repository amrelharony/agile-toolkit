"use client";

/**
 * A scored round: how many answered (totals only), a radar from 3 scored
 * dimensions (`RadarFigure`, a compared round dashed) or bars otherwise,
 * each dimension's score and band in words (never colour alone), the
 * profile or ladder result, the overall score, and the statements in a
 * collapsible table. Below its minimum nothing but the count shows.
 *
 * It reads only a `RoundScore` and its instrument, so it renders the same
 * for a saved round, a revealed live round and a passed-phone round, and
 * holds no AI (the summary panel is apart, for saved rounds only).
 */

import { useId } from "react";
import { RadarFigure, radarFits } from "@/components/charts/radar-figure";
import { NO_VALUE, listAnd, type ChartTable } from "@/lib/charts/chart-text";
import { answeredText, changeText, labelInSentence, scoreText } from "@/lib/assessments/format";
import { compareScores, type RoundScore } from "@/lib/assessments/score";
import type { AssessmentInstrument } from "@/lib/assessments/types";
import { cn } from "@/lib/utils";
import { DimensionBars } from "./dimension-bars";
import { ItemTable } from "./item-table";

export interface AssessmentResultsProps {
  instrument: AssessmentInstrument;
  score: RoundScore;
  /** Names this round in the chart and table; default "This round". */
  label?: string;
  /** A round to draw beside it, dashed (the round before, or the other view). */
  compare?: { score: RoundScore; label: string } | null;
  /** A self round: no "N people answered" line. */
  self?: boolean;
  className?: string;
}

/** "Most like: Forming (3.8), then Storming (3.5)", or null. */
export function leadingText(score: RoundScore): string | null {
  const lead = score.leading
    .map((id) => score.dimensions.find((d) => d.id === id))
    .filter((d): d is NonNullable<typeof d> => Boolean(d && d.score !== null))
    .map((d) => `${d.label} (${scoreText(d.score as number)})`);
  return lead.length > 0 ? `Most like: ${lead.join(", then ")}` : null;
}

/** The chart's one sentence: the strongest and lowest dimension, and the biggest change. */
export function resultsSummary(
  score: RoundScore,
  compare?: { score: RoundScore; label: string } | null
): string {
  const of = `of ${scoreText(score.range.max)}`;
  const scored = score.dimensions.filter((d) => d.score !== null);
  if (scored.length === 0) return "No dimension has enough answers to score.";
  const said = (d: (typeof scored)[number]) =>
    `${scoreText(d.score as number)} ${of}${d.band ? ` (${d.band.label})` : ""}`;
  const desc = (d: (typeof scored)[number]) => `${d.label} ${said(d)}`;
  const high = [...scored].sort((a, b) => (b.score as number) - (a.score as number))[0];
  const low = [...scored].sort((a, b) => (a.score as number) - (b.score as number))[0];
  const parts = [
    scored.length === 1
      ? `${desc(high)}.`
      : said(high) === said(low)
        ? `${scored.length === 2 ? "Both" : `All ${scored.length}`} score the same: ${said(high)}.`
        : `Highest: ${desc(high)}. Lowest: ${desc(low)}.`,
  ];
  const unscored = score.dimensions.length - scored.length;
  if (unscored > 0) {
    parts.push(
      `${unscored} ${unscored === 1 ? "dimension has" : "dimensions have"} too few answers to score.`
    );
  }
  if (compare) {
    const moved = compareScores(compare.score, score)
      .filter((c) => c.delta !== null && Math.round(c.delta * 100) !== 0)
      .sort((a, b) => Math.abs(b.delta as number) - Math.abs(a.delta as number))[0];
    const dim = moved ? score.dimensions.find((d) => d.id === moved.id) : undefined;
    parts.push(
      moved && dim
        ? `Against ${labelInSentence(compare.label)}, the biggest change is ${dim.label}: ${changeText(moved.delta as number)}.`
        : `No change against ${labelInSentence(compare.label)}.`
    );
  }
  return parts.join(" ");
}

/** The dimensions as table rows: dimension, this round, the compared round, band. */
export function dimensionTableOf(
  score: RoundScore,
  label: string,
  compare?: { score: RoundScore; label: string } | null
): ChartTable {
  const cell = (n: number | null | undefined) => (typeof n === "number" ? scoreText(n) : NO_VALUE);
  return {
    columns: ["Dimension", label, ...(compare ? [compare.label] : []), "Band"],
    caption: `Scores of ${scoreText(score.range.max)} by dimension`,
    rows: score.dimensions.map((d) => [
      d.label,
      cell(d.score),
      ...(compare ? [cell(compare.score.dimensions.find((c) => c.id === d.id)?.score)] : []),
      d.band?.label ?? NO_VALUE,
    ]),
  };
}

export function AssessmentResults({
  instrument,
  score,
  label = "This round",
  compare = null,
  self = false,
  className,
}: AssessmentResultsProps) {
  const headingId = useId();
  const of = `of ${scoreText(score.range.max)}`;
  const scored = score.dimensions.filter((d) => d.score !== null);
  const summary = resultsSummary(score, compare);
  const table = dimensionTableOf(score, label, compare);
  const leading = leadingText(score);

  return (
    <div className={cn("min-w-0 space-y-4", className)} data-testid="assessment-results">
      <div className="space-y-1 text-sm text-sub">
        {!self && (
          <p>
            {answeredText(score.responses, score.minimumResponses)}; totals only, nothing per
            person.
          </p>
        )}
        {score.versionDiffers && <p>Some questions changed since this round.</p>}
      </div>
      {!score.shown ? (
        <p className="rounded-lg border border-dashed border-border px-3 py-2.5 text-sm text-sub">
          Fewer than {score.minN} answered, so no results show.
        </p>
      ) : (
        <>
          {radarFits(scored.length) && radarFits(score.dimensions.length) ? (
            <RadarFigure
              label="Scores by dimension"
              axes={score.dimensions.map((d) => ({ id: d.id, label: d.label }))}
              range={score.range}
              series={[
                { label, values: score.dimensions.map((d) => d.score) },
                ...(compare
                  ? [
                      {
                        label: compare.label,
                        values: score.dimensions.map(
                          (d) => compare.score.dimensions.find((c) => c.id === d.id)?.score ?? null
                        ),
                      },
                    ]
                  : []),
              ]}
              summary={summary}
              table={table}
            />
          ) : (
            <DimensionBars
              label="Scores by dimension"
              dimensions={score.dimensions}
              range={score.range}
              compare={compare?.score.dimensions ?? null}
              summary={summary}
              table={table}
            />
          )}

          <div className="space-y-2">
            <p id={headingId} className="text-sm font-semibold text-text">
              What each dimension says
            </p>
            <ul aria-labelledby={headingId} className="space-y-2">
              {score.dimensions.map((d) => (
                <li
                  key={d.id}
                  className="min-w-0 rounded-lg border border-border bg-card px-3 py-2 text-sm"
                >
                  <p className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                    <span className="min-w-0 break-words font-medium text-text">{d.label}</span>
                    <span className="text-sub">
                      {d.score === null
                        ? "Too few answers to score"
                        : `${scoreText(d.score)} ${of}${d.band ? `, ${d.band.label}` : ""}`}
                    </span>
                  </p>
                  {d.score !== null && d.band?.meaning && (
                    <p className="mt-0.5 break-words text-xs text-sub">
                      {d.band.meaning}
                      {d.heldBy
                        ? ` Lowest: ${listAnd(d.heldBy.map((id) => `“${instrument.items.find((i) => i.id === id)?.text}”`))}`
                        : ""}
                    </p>
                  )}
                </li>
              ))}
            </ul>
            {leading && <p className="text-sm text-text">{leading}</p>}
            {score.overall && (
              <p className="text-sm text-text">
                Overall: {scoreText(score.overall.score)} {of}
                {score.overall.band ? ` (${score.overall.band.label})` : ""}
              </p>
            )}
          </div>
          <ItemTable instrument={instrument} score={score} />
        </>
      )}
    </div>
  );
}
