"use client";

/**
 * A revealed number round: how many answered and the median, always; the
 * lowest, the middle half (quartiles), the highest and a 10-bucket
 * histogram only from 5 answers (before that it says why they are
 * missing). All of it on one ruled line (`number-line.tsx`), no chart
 * library.
 */

import { useEffect, useId, useRef } from "react";
import { ChartFigure } from "@/components/shared/chart-card";
import { VOTE_LIMITS } from "@/lib/realtime/vote-room/protocol";
import {
  numberAmount,
  numberBucketRange,
  type NumberSheet,
  type RevealedNumber,
} from "@/lib/realtime/vote-room/number";
import { LineKey, NumberLine } from "./number-line";
import { ResultsIntro } from "./results-intro";

export interface NumberResultsProps {
  sheet: NumberSheet;
  revealed: RevealedNumber;
  minN: number;
  /** The real answer, once the host has added it: a flag on the line. The caller says it in words. */
  realAnswer?: number | null;
  /** Move focus to the "Results" heading on mount: Reveal just replaced the control that had it. */
  focusHeading?: boolean;
  /** Amr beside the heading: a round just revealed. */
  amr?: boolean;
}

/** "Median 40%. Middle half 30% to 55%." (the spread part only when it shows) */
export function numberSummary(sheet: NumberSheet, r: RevealedNumber): string {
  const amount = (n: number) => numberAmount(n, sheet.unit, sheet.decimals + 2);
  const median = `Median ${amount(r.median)}.`;
  if (!r.spread) return median;
  return `${median} Middle half ${amount(r.spread.q1)} to ${amount(r.spread.q3)}; lowest ${amount(r.spread.min)}, highest ${amount(r.spread.max)}.`;
}

export function NumberResults({
  sheet,
  revealed,
  minN,
  realAnswer,
  focusHeading = false,
  amr = false,
}: NumberResultsProps) {
  const headingId = useId();
  const chartId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focusHeading) headingRef.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const amount = (n: number) => numberAmount(n, sheet.unit, sheet.decimals + 2);
  const spread = revealed.spread;
  const buckets = spread
    ? spread.histogram
        .map((count, k) => ({ count, range: numberBucketRange(k, sheet) }))
        .filter((b): b is { count: number; range: [number, number] } => b.range !== null)
    : [];
  const label = (range: [number, number]) =>
    range[0] === range[1] ? amount(range[0]) : `${amount(range[0])}–${amount(range[1])}`;

  return (
    <section aria-labelledby={headingId} className="space-y-3">
      <ResultsIntro amr={amr}>
        <h2
          ref={headingRef}
          id={headingId}
          tabIndex={-1}
          className="text-base font-semibold text-text outline-none"
        >
          Results
        </h2>
        <p className="text-sm text-sub">
          {revealed.count} {revealed.count === 1 ? "person" : "people"} answered, from{" "}
          {amount(sheet.min)} to {amount(sheet.max)}.
        </p>
      </ResultsIntro>
      <div className="space-y-3 rounded-lg border border-border bg-card p-3">
        <h3 id={chartId} className="text-sm font-medium text-text">
          {sheet.title}
        </h3>
        <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
          <div>
            <dt className="flex items-center gap-1 text-xs text-sub">
              <LineKey mark="median" />
              Median
            </dt>
            <dd className="font-data text-lg text-text">{amount(revealed.median)}</dd>
          </div>
          {spread && (
            <>
              <div>
                <dt className="flex items-center gap-1 text-xs text-sub">
                  <LineKey mark="middle" />
                  Middle half
                </dt>
                <dd className="font-data text-text">
                  {amount(spread.q1)} to {amount(spread.q3)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-sub">Lowest</dt>
                <dd className="font-data text-text">{amount(spread.min)}</dd>
              </div>
              <div>
                <dt className="text-xs text-sub">Highest</dt>
                <dd className="font-data text-text">{amount(spread.max)}</dd>
              </div>
            </>
          )}
        </dl>
        {spread ? (
          <ChartFigure
            labelledBy={chartId}
            summary={numberSummary(sheet, revealed)}
            table={{
              columns: ["Range", "People"],
              rows: buckets.map((b) => [label(b.range), b.count]),
              caption: sheet.title,
            }}
          >
            <NumberLine sheet={sheet} revealed={revealed} realAnswer={realAnswer} />
          </ChartFigure>
        ) : (
          <>
            <NumberLine sheet={sheet} revealed={revealed} />
            <p className="text-xs text-sub">
              The lowest, the highest, the middle half and the spread show from{" "}
              {Math.max(minN, VOTE_LIMITS.minNSpread)} answers: with fewer, they would be close to
              someone&apos;s exact answer.
            </p>
          </>
        )}
      </div>
    </section>
  );
}
