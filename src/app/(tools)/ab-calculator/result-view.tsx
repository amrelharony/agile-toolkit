"use client";

/**
 * A result as the page shows it: the verdict first ("Don't read this
 * result yet" when the visitors didn't split as planned, "Too early to
 * call" until the planned sample is in, the numbers still below either),
 * how it stands against the change the plan looks for, each version's rate
 * with its interval (cards on a phone, a table from md up), B against A as
 * a difference and a lift, p, and the split check. Every number comes from
 * lib/experiments.
 */

import { AlertTriangle } from "lucide-react";
import { InkArt } from "@/components/ink/ink-art";
import { AmrStill } from "@/components/shared/amr-still";
import {
  EVEN_SHARE,
  analysisPText,
  liftDigits,
  liftText,
  percentText,
  pointsText,
  rateText,
  resultDigits,
  splitPText,
  type ConversionAnalysis,
} from "@/lib/experiments/ab";
import { SPLIT_HELP, countText, type ResultReading } from "@/lib/experiments/model";
import { A_WINS, B_WINS, LEVEL, TIED_DOWN } from "@/lib/ink/drawings/options/ab-calculator";
import type { InkDrawing } from "@/lib/ink/types";
import { AMR_NEED_MORE } from "@/lib/mascot/pictures/need-more";
import { cn } from "@/lib/utils";
import { ResultBells } from "./bells";

/** A result's colour by how B did, in the plan's direction: better, worse, or no clear difference. */
export function verdictTone(r: Pick<ConversionAnalysis, "outcome">): string {
  if (r.outcome === "unclear") return "text-text";
  return r.outcome === "better" ? "text-success" : "text-danger";
}

/** What the counts weigh: tipped to the version that did better, tied down until they can be read. */
function balanceOf({ held, analysis }: ResultReading): InkDrawing {
  if (held) return TIED_DOWN;
  if (analysis.outcome === "unclear") return LEVEL;
  return analysis.outcome === "better" ? B_WINS : A_WINS;
}

/** The visitors as one bar cut where they split, A before B; the marks over and under it are the planned cut. */
function SplitBar({ share, planned, off }: { share: number; planned: number; off: boolean }) {
  return (
    <span
      className="relative block h-3 w-36 shrink-0 [print-color-adjust:exact]"
      aria-hidden="true"
      data-split=""
    >
      <span className="flex h-full overflow-hidden rounded-full border-[1.5px] border-text">
        <span className="bg-sub/35" style={{ width: `${share * 100}%` }} />
        <span
          className={cn(
            "flex-1 border-l-2",
            off ? "border-danger bg-danger/20" : "border-text bg-accent/40"
          )}
        />
      </span>
      <span
        className="absolute -inset-y-1 w-0.5 -translate-x-1/2 border-y-4 border-text"
        style={{ left: `${planned * 100}%` }}
      />
    </span>
  );
}

export function ResultView({
  reading,
  live = false,
  className,
}: {
  reading: ResultReading;
  /** The calculator's own result: its verdict is a polite live region. */
  live?: boolean;
  className?: string;
}) {
  const r = reading.analysis;
  const level = percentText(r.level);
  const splitOff = reading.held === "split";
  const tooEarly = reading.held === "early";
  const versions = [
    { name: "A (control)", v: r.a },
    { name: "B", v: r.b },
  ];
  const [dl, dh] = r.differenceInterval;
  const digits = resultDigits(r);
  const rate = (fraction: number) => rateText(fraction, digits);
  const points = (fraction: number) => pointsText(fraction, digits);
  const lift = (fraction: number) => liftText(fraction, liftDigits(r.lift));
  return (
    <div className={cn("space-y-3", className)}>
      <div className="flex items-center gap-3">
        {/* The calculator only: a saved test is a card in a list. */}
        {live && tooEarly ? (
          <AmrStill picture={AMR_NEED_MORE} size="sm" decorative />
        ) : (
          <InkArt drawing={balanceOf(reading)} still rich className="h-14 w-14 shrink-0" />
        )}
        <p
          className={cn(
            "min-w-0 break-words text-sm font-medium",
            reading.held ? "text-warning" : verdictTone(r)
          )}
          {...(live ? { role: "status" } : {})}
        >
          {splitOff && (
            <AlertTriangle className="mr-1.5 inline h-4 w-4 align-text-bottom" aria-hidden="true" />
          )}
          {reading.verdict}
        </p>
      </div>
      {splitOff && <p className="text-xs text-sub">{SPLIT_HELP}</p>}
      {tooEarly && <p className="text-xs text-sub">So far: {reading.sentence}</p>}
      {reading.againstPlan && <p className="text-sm text-text">{reading.againstPlan}</p>}
      {reading.note && <p className="text-xs text-sub">{reading.note}</p>}

      <ResultBells result={r} held={reading.held !== null} />

      {/* A phone reads each version as a card; a wider screen as a table. */}
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:hidden" aria-label="Versions">
        {versions.map(({ name, v }) => (
          <li key={name} className="rounded-md border border-border bg-surface p-2.5 text-sm">
            <p className="font-medium text-text">{name}</p>
            <p className="text-text">
              {rate(v.rate)}{" "}
              <span className="text-sub">
                ({countText(v.conversions)} of {countText(v.visitors)})
              </span>
            </p>
            <p className="text-xs text-sub">
              {level} interval {rate(v.interval[0])} to {rate(v.interval[1])}
            </p>
          </li>
        ))}
      </ul>
      <table className="hidden w-full text-sm md:table">
        <caption className="sr-only">Each version&apos;s conversion rate</caption>
        <thead>
          <tr className="border-b border-border text-left text-xs text-sub">
            <th scope="col" className="py-1.5 pr-3 font-medium">
              Variant
            </th>
            <th scope="col" className="py-1.5 pr-3 text-right font-medium">
              Visitors
            </th>
            <th scope="col" className="py-1.5 pr-3 text-right font-medium">
              Conversions
            </th>
            <th scope="col" className="py-1.5 font-medium">
              Rate ({level} interval)
            </th>
          </tr>
        </thead>
        <tbody>
          {versions.map(({ name, v }) => (
            <tr key={name} className="border-b border-border">
              <th scope="row" className="py-1.5 pr-3 text-left font-medium text-text">
                {name}
              </th>
              <td className="py-1.5 pr-3 text-right tabular-nums">{countText(v.visitors)}</td>
              <td className="py-1.5 pr-3 text-right tabular-nums">{countText(v.conversions)}</td>
              <td className="py-1.5 tabular-nums">
                {rate(v.rate)}{" "}
                <span className="text-sub">
                  ({rate(v.interval[0])} to {rate(v.interval[1])})
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <dl className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-3">
        <div className="min-w-0">
          <dt className="text-xs text-sub">Difference, B − A</dt>
          <dd className="break-words text-text">
            {points(r.difference)} points{" "}
            <span className="text-sub">
              ({level} interval {points(dl)} to {points(dh)})
            </span>
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-xs text-sub">Lift</dt>
          <dd className="break-words text-text">
            {r.lift === null || !r.liftInterval ? (
              <span className="text-sub">Needs a conversion in each version</span>
            ) : (
              <>
                {lift(r.lift)}{" "}
                <span className="text-sub">
                  ({lift(r.liftInterval[0])} to {lift(r.liftInterval[1])})
                </span>
              </>
            )}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-xs text-sub">{r.sided === "one" ? "p (one-sided)" : "p"}</dt>
          <dd className="text-text">
            {analysisPText(r)}{" "}
            <span className="text-sub">
              {splitOff
                ? "not to be read until the split is explained"
                : r.significant
                  ? `significant at ${percentText(r.confidence)}`
                  : `not significant at ${percentText(r.confidence)}`}
            </span>
          </dd>
        </div>
      </dl>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <SplitBar
          share={r.a.visitors / (r.a.visitors + r.b.visitors)}
          planned={reading.unevenPlan ? parseFloat(reading.unevenPlan) / 100 : EVEN_SHARE}
          off={r.split.flagged}
        />
        <p className="min-w-0 text-xs text-sub">
          Split check: p {splitPText(r.split)}
          {r.split.flagged
            ? ", further from the planned split than chance would make it."
            : reading.unevenPlan
              ? `, as planned (${reading.unevenPlan}).`
              : ", as even as planned."}
        </p>
      </div>
    </div>
  );
}
