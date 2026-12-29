"use client";

/**
 * A revealed round: one chart per question (bars per scale point, with a
 * one-sentence summary and "View as table"), and "not enough answers" in
 * place of any question that has fewer than minN, whose distribution was
 * never revealed. Mean and median sit in Advanced analysis.
 *
 * Plain bars, no chart library: a scale has at most 11 points, and the
 * widths come from theme tokens only.
 */

import { useEffect, useId, useRef } from "react";
import { InkArt } from "@/components/ink/ink-art";
import { AdvancedAnalysis } from "@/components/shared/advanced-analysis";
import { ChartFigure } from "@/components/shared/chart-card";
import { NotEnoughData } from "@/components/shared/not-enough-data";
import { NO_VALUE, fmt, listAnd } from "@/lib/charts/chart-text";
import { confidenceRule, isPiRoundId } from "@/lib/pi-planning/confidence";
import { SHUT_ENVELOPE } from "@/lib/ink/drawings/options/vote-room";
import { blockLine } from "@/lib/quick-vote/results";
import { readSheetId } from "@/lib/quick-vote/sheets";
import {
  distributionMean,
  distributionMedian,
  pointShare,
} from "@/lib/realtime/vote-room/aggregate";
import type { Questionnaire, RevealedQuestion } from "@/lib/realtime/vote-room/protocol";
import { cn } from "@/lib/utils";
import { scaleArt } from "./answer-art";
import { RingedCount, leaders } from "./marks";
import { ResultsIntro } from "./results-intro";

export interface VoteResultsProps {
  questionnaire: Questionnaire;
  revealed: readonly RevealedQuestion[];
  minN: number;
  ballots: number;
  /**
   * Move focus to the "Results" heading on mount: Reveal just replaced the
   * control that had it.
   */
  focusHeading?: boolean;
  /** Amr beside the heading: a round just revealed. */
  amr?: boolean;
}

function pct(share: number | null): string {
  return share === null ? NO_VALUE : `${Math.round(share * 100)}%`;
}

/**
 * "Most chose Green (5 of 8)." or "Split between Green and Yellow (3 each,
 * of 8)." Quick Vote's fist of five (`qv:fist-of-five`) with anyone under 3
 * leads with its blocks and votes under 3, "1 block · 2 full support.", so
 * a block is never just one bar under a headline of support; its confidence
 * vote leads with its votes under 3 in the same way. PI Planning's round of
 * that format leads with the PI's rule instead, as its saved vote does: below
 * 3 on average, the plan is reworked, so nobody is told to commit.
 */
export function questionSummary(d: readonly number[], q: Questionnaire, responses: number): string {
  const top = Math.max(...d);
  if (responses === 0 || top === 0) return "No answers.";
  const leaders = q.scale.points.filter((_, i) => d[i] === top).map((p) => p.label);
  const most =
    leaders.length === 1
      ? `Most chose ${leaders[0]} (${top} of ${responses}, ${pct(top / responses)}).`
      : `Split between ${listAnd(leaders)} (${top} each, of ${responses}).`;
  const { presetId } = readSheetId(q.id);
  if (presetId === "confidence" && isPiRoundId(q.id)) return `${confidenceRule(d)} ${most}`;
  const block = blockLine(presetId, q.scale.points, d);
  return block ? `${block}. ${most}` : most;
}

/** The round's one-sentence verdict. */
export function resultsVerdict(
  revealed: readonly RevealedQuestion[],
  ballots: number,
  minN: number
): string {
  const people = `${ballots} ${ballots === 1 ? "person" : "people"} answered`;
  const shown = revealed.filter((r) => r.distribution !== null).length;
  if (shown === revealed.length) {
    return revealed.length === 1
      ? `${people}.`
      : `${people}; every question has enough answers to show.`;
  }
  if (shown === 0) {
    return `${people}, but no question has the ${minN} answers it needs to show.`;
  }
  return `${people}; ${shown} of ${revealed.length} questions have enough answers to show (${minN} or more).`;
}

export function VoteResults({
  questionnaire,
  revealed,
  minN,
  ballots,
  focusHeading = false,
  amr = false,
}: VoteResultsProps) {
  const headingId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const rows = questionnaire.questions.map((q, i) => ({ q, r: revealed[i] }));
  const shown = rows.filter((x) => x.r?.distribution);

  useEffect(() => {
    if (focusHeading) headingRef.current?.focus();
    // On mount only: later renders keep focus wherever the person moved it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <section aria-labelledby={headingId} className="space-y-4">
      <ResultsIntro amr={amr} withheld={shown.length === 0}>
        <h2
          ref={headingRef}
          id={headingId}
          tabIndex={-1}
          className="text-base font-semibold text-text outline-none"
        >
          Results
        </h2>
        <p className="text-sm text-sub">{resultsVerdict(revealed, ballots, minN)}</p>
      </ResultsIntro>

      <ol className="space-y-3">
        {rows.map(({ q, r }, i) => (
          <li key={q.id} className="rounded-lg border border-border bg-card p-3">
            <QuestionResult
              index={i}
              text={q.text}
              questionnaire={questionnaire}
              revealed={r ?? { responses: 0, distribution: null }}
              minN={minN}
            />
          </li>
        ))}
      </ol>

      {shown.length > 0 && (
        <AdvancedAnalysis summary="Mean and median">
          <div className="scroll-x-snap">
            <table className="w-full text-sm">
              <caption className="sr-only">Mean and median per question</caption>
              <thead>
                <tr className="text-left text-xs text-sub">
                  <th scope="col" className="py-1 pr-3 font-medium">
                    Question
                  </th>
                  <th scope="col" className="py-1 pr-3 font-medium text-right">
                    Answers
                  </th>
                  <th scope="col" className="py-1 pr-3 font-medium text-right">
                    Mean
                  </th>
                  <th scope="col" className="py-1 font-medium text-right">
                    Median
                  </th>
                </tr>
              </thead>
              <tbody>
                {shown.map(({ q, r }) => {
                  const d = r.distribution ?? [];
                  const mean = distributionMean(d, questionnaire.scale);
                  const median = distributionMedian(d, questionnaire.scale);
                  return (
                    <tr key={q.id} className="border-t border-border">
                      <th scope="row" className="py-1 pr-3 text-left font-normal text-text">
                        {q.text}
                      </th>
                      <td className="py-1 pr-3 text-right font-data">{r.responses}</td>
                      <td className="py-1 pr-3 text-right font-data">
                        {mean === null ? NO_VALUE : fmt(mean, 2)}
                      </td>
                      <td className="py-1 text-right font-data">
                        {median === null ? NO_VALUE : fmt(median, 1)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-sub">
            On the scale&apos;s own values:{" "}
            {questionnaire.scale.points.map((p) => `${p.label} = ${p.value}`).join(", ")}.
          </p>
        </AdvancedAnalysis>
      )}
    </section>
  );
}

function QuestionResult({
  index,
  text,
  questionnaire,
  revealed,
  minN,
}: {
  index: number;
  text: string;
  questionnaire: Questionnaire;
  revealed: RevealedQuestion;
  minN: number;
}) {
  const titleId = useId();
  const title = (
    <h3 id={titleId} className="text-sm font-medium text-text">
      {index + 1}. {text}
    </h3>
  );
  const d = revealed.distribution;
  if (!d) {
    return (
      <div className="space-y-2">
        {title}
        {/* The round is closed: say what it lacked, not what to collect now. */}
        <NotEnoughData
          have={revealed.responses}
          need={minN}
          unit={["answer", "answers"]}
          action="It needed"
          what="its results"
        />
        <div className="flex items-center gap-2.5">
          <InkArt drawing={SHUT_ENVELOPE} still className="h-10 w-10 shrink-0" />
          <p className="min-w-0 text-xs text-sub">
            Withheld: {revealed.responses} {revealed.responses === 1 ? "answer" : "answers"}, and a
            question shows its results from {minN}. Ask more people in the next round to see it.
          </p>
        </div>
      </div>
    );
  }
  const points = questionnaire.scale.points;
  const art = scaleArt(questionnaire.id, questionnaire.scale);
  const lead = leaders(d);
  const fist = readSheetId(questionnaire.id).presetId === "fist-of-five";
  // The votes the summary counts first, joined at the left while there are any.
  const under = fist && points.some((p, i) => p.value < 3 && d[i] > 0);
  const table = {
    columns: ["Answer", "People", "Share"],
    rows: points.map((p, i) => [p.label, d[i], pct(pointShare(d, i))]),
    caption: text,
  };
  return (
    <div className="space-y-2">
      {title}
      <ChartFigure
        labelledBy={titleId}
        summary={questionSummary(d, questionnaire, revealed.responses)}
        table={table}
      >
        <ul className="space-y-1.5">
          {points.map((p, i) => {
            const share = pointShare(d, i) ?? 0;
            return (
              <li
                key={p.value}
                className={cn(
                  "relative grid items-center gap-2 text-xs",
                  art
                    ? // On paper the picture stays off, and its column with it.
                      "grid-cols-[1.75rem_minmax(0,7rem)_1fr_auto] print:grid-cols-[minmax(0,7rem)_1fr_auto]"
                    : "grid-cols-[minmax(0,7rem)_1fr_auto]"
                )}
              >
                {under && p.value < 3 && (
                  <span
                    className={cn(
                      "pointer-events-none absolute -bottom-[3px] -left-2 -top-[3px] w-1.5 border-l-2 border-text",
                      p.value === 0 && "top-1 rounded-tl-md border-t-2",
                      p.value === 2 && "bottom-1 rounded-bl-md border-b-2"
                    )}
                    aria-hidden="true"
                  />
                )}
                {art && <InkArt drawing={art[i]} still className="h-7 w-7" />}
                <span className="min-w-0 break-words text-sub">{p.label}</span>
                <span className="meter">
                  <span
                    className={cn("meter-fill", fist && p.value === 0 && "bg-danger")}
                    style={{ width: `${Math.round(share * 100)}%` }}
                  />
                </span>
                <RingedCount ringed={lead[i]}>{d[i]}</RingedCount>
              </li>
            );
          })}
        </ul>
      </ChartFigure>
    </div>
  );
}
