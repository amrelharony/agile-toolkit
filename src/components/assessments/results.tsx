"use client";

/**
 * A scored round: how many answered (totals only), its picture, each
 * dimension's score and band in words (never colour alone) with the score
 * on its scale, the profile or ladder result, the overall score, and the
 * statements in a collapsible table. Below its minimum nothing but the count
 * shows.
 *
 * The picture is the check's own where it has one: a ladder's steps
 * (`LadderFigure`), the stages of a team (`StagePath`). Any other check is a
 * radar from 3 scored dimensions (`RadarFigure`, a compared round dashed), or
 * bars.
 *
 * It reads only a `RoundScore` and its instrument, so it renders the same
 * for a saved round, a revealed live round and a passed-phone round, and
 * holds no AI (the summary panel is apart, for saved rounds only).
 */

import { useId } from "react";
import { RadarFigure, radarFits } from "@/components/charts/radar-figure";
import { NO_VALUE, listAnd, type ChartTable } from "@/lib/charts/chart-text";
import { bandsFor } from "@/lib/assessments/bands";
import { answeredText, changeText, labelInSentence, scoreText } from "@/lib/assessments/format";
import { compareScores, type RoundScore } from "@/lib/assessments/score";
import type { AssessmentInstrument } from "@/lib/assessments/types";
import { cn } from "@/lib/utils";
import { DimensionBars } from "./dimension-bars";
import { ItemTable } from "./item-table";
import { LadderFigure, type LadderFigureProps } from "./ladder-figure";
import { ScoreTrack, bandBreaks } from "./score-track";
import { StagePath, hasStagePictures } from "./stage-path";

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

/** What a ladder check's steps look like: layers, levels, or (any other) a trail of steps. */
const LADDER_LOOKS: Readonly<Record<string, LadderFigureProps["look"]>> = {
  "five-layers": "stones",
  "conflict-level": "stair",
};

/** The highest and the lowest score; not one that two share, since a ring singles it out. */
export function extremesOf(score: RoundScore): string[] {
  const scored = score.dimensions
    .filter((d) => d.score !== null)
    .sort((a, b) => (b.score as number) - (a.score as number));
  const shown = scored.map((d) => scoreText(d.score as number));
  const ends = scored.length < 2 ? [] : [0, scored.length - 1];
  return ends
    .filter((i) => shown.filter((s) => s === shown[i]).length === 1)
    .map((i) => scored[i].id);
}

type Picture = "ladder" | "stages" | "radar" | "bars";

/** Which picture a round gets (see the module comment). */
function pictureOf(instrument: AssessmentInstrument, score: RoundScore): Picture {
  const scored = score.dimensions.filter((d) => d.score !== null).length;
  const { kind } = instrument.scoring;
  if (scored > 0 && kind === "ladder") return "ladder";
  if (scored > 0 && kind === "profile" && hasStagePictures(score.dimensions)) return "stages";
  return radarFits(scored) && radarFits(score.dimensions.length) ? "radar" : "bars";
}

/** Where each dimension's bands end, by its id. */
const breaksIn = (instrument: AssessmentInstrument) => (id: string) =>
  bandBreaks(
    bandsFor(
      instrument,
      instrument.dimensions.find((d) => d.id === id)
    )
  );

function ResultsPicture({
  picture,
  instrument,
  score,
  label,
  compare,
}: {
  picture: Picture;
  instrument: AssessmentInstrument;
  score: RoundScore;
  label: string;
  compare: { score: RoundScore; label: string } | null;
}) {
  const figure = {
    label: "Scores by dimension",
    summary: resultsSummary(score, compare),
    table: dimensionTableOf(score, label, compare),
  };
  const compared = compare ? { dimensions: compare.score.dimensions, label: compare.label } : null;
  if (picture === "ladder" && instrument.scoring.kind === "ladder") {
    return (
      <LadderFigure
        {...figure}
        look={LADDER_LOOKS[instrument.id] ?? "trail"}
        scoring={instrument.scoring}
        dimensions={score.dimensions}
        leading={score.leading}
        current={label}
        compare={compared}
      />
    );
  }
  if (picture === "stages") {
    return (
      <StagePath
        {...figure}
        dimensions={score.dimensions}
        leading={score.leading}
        current={label}
        compare={compared}
      />
    );
  }
  if (picture === "radar") {
    return (
      <RadarFigure
        {...figure}
        axes={score.dimensions.map((d) => ({ id: d.id, label: d.label }))}
        range={score.range}
        series={[
          { label, values: score.dimensions.map((d) => d.score) },
          ...(compared
            ? [
                {
                  label: compared.label,
                  values: score.dimensions.map(
                    (d) => compared.dimensions.find((c) => c.id === d.id)?.score ?? null
                  ),
                },
              ]
            : []),
        ]}
        ringed={extremesOf(score)}
      />
    );
  }
  return (
    <DimensionBars
      {...figure}
      dimensions={score.dimensions}
      range={score.range}
      breaks={breaksIn(instrument)}
      compare={compared?.dimensions ?? null}
    />
  );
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
  const leading = leadingText(score);
  const picture = pictureOf(instrument, score);
  const breaksOf = breaksIn(instrument);

  return (
    <div className={cn("@container min-w-0 space-y-4", className)} data-testid="assessment-results">
      <div className="space-y-1 text-sm text-sub">
        {!self && <p>{answeredText(score.responses)}; totals only, nothing per person.</p>}
        {score.versionDiffers && <p>Some questions changed since this round.</p>}
      </div>
      {!score.shown ? (
        <p className="rounded-lg border border-dashed border-border px-3 py-2.5 text-sm text-sub">
          Fewer than {score.minN} answered, so no results show.
        </p>
      ) : (
        <>
          <div className="grid min-w-0 gap-x-8 gap-y-4 @[44rem]:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
            <ResultsPicture
              picture={picture}
              instrument={instrument}
              score={score}
              label={label}
              compare={compare}
            />
            <div className="min-w-0 space-y-2">
              <p id={headingId} className="text-sm font-semibold text-text">
                What each dimension says
              </p>
              <ul aria-labelledby={headingId} className="space-y-2">
                {score.dimensions.map((d) => (
                  <li
                    key={d.id}
                    className="@container min-w-0 rounded-lg border border-border bg-card px-3 py-2 text-sm"
                  >
                    <div className="gap-x-4 @[24rem]:flex @[24rem]:items-center">
                      <p className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">
                        <span className="min-w-0 break-words font-medium text-text">{d.label}</span>
                        <span className="text-sub">
                          {d.score === null
                            ? "Too few answers to score"
                            : `${scoreText(d.score)} ${of}${d.band ? `, ${d.band.label}` : ""}`}
                        </span>
                      </p>
                      {/* The bars have it already. */}
                      {picture !== "bars" && (
                        <ScoreTrack
                          score={d.score}
                          range={score.range}
                          breaks={breaksOf(d.id)}
                          className="@[24rem]:w-[38cqw] @[24rem]:max-w-56"
                        />
                      )}
                    </div>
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
          </div>
          <ItemTable instrument={instrument} score={score} />
        </>
      )}
    </div>
  );
}
