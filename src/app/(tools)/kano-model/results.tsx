"use client";

import { MapAxes } from "@/components/ink/diagram";
import { InkArt } from "@/components/ink/ink-art";
import { MapDot } from "@/components/ink/map-dot";
import { RuledSheet } from "@/components/ink/ruled-sheet";
import { ChartFigure } from "@/components/shared/chart-card";
import { NotEnoughData } from "@/components/shared/not-enough-data";
import { cn } from "@/lib/utils";
import {
  KANO_ANSWERS,
  KANO_ANSWER_LABEL,
  KANO_CATEGORY_LABEL,
  KANO_CLASS_CATEGORY,
  KANO_MIN_RESPONSES,
  KANO_TABLE,
  kanoCategory,
  readKano,
  type KanoCategory,
  type KanoClass,
} from "@/lib/prioritization/methods/kano";
import type { PairRoundResult } from "@/lib/realtime/vote-room/pair";
import type { RankedRow } from "@/lib/prioritization/rank";
import { leaders } from "@/lib/prioritization/ties";
import { listAnd } from "@/lib/charts/chart-text";
import type { PrioritizationItem } from "@/lib/stores/workspace-types";
import {
  FRAMEWORK,
  coefText,
  compareFeatures,
  featureView,
  shortName,
  shownCoefficients,
  type FeatureView,
} from "./model";
import { ANSWER_FACE, GROUP_CURVE } from "./kano-art";
import { applyKanoRound, holdsRound } from "./survey";

/** Each category's chip colours, as theme tokens (never a hex). */
export const CATEGORY_TONE: Record<KanoCategory, string> = {
  "must-be": "border-danger/40 text-danger",
  performance: "border-accent/40 text-accent",
  attractive: "border-success/40 text-success",
  indifferent: "border-border text-sub",
  reverse: "border-warning/40 text-warning",
  questionable: "border-border text-sub",
};

/** A dot's fill on the Better/Worse plot. */
const DOT: Record<KanoCategory, string> = {
  "must-be": "bg-danger",
  performance: "bg-accent",
  attractive: "bg-success",
  indifferent: "bg-sub",
  reverse: "bg-warning",
  questionable: "bg-sub",
};

const dotOf = (f: FeatureView) => (f.category ? DOT[f.category] : "bg-sub");

/** The map's quarters, from the top left: what a feature there turns out to be. */
const PANES: { category: KanoCategory; className: string; ink: string; low?: boolean }[] = [
  { category: "attractive", className: "bg-success/10", ink: "text-success" },
  { category: "performance", className: "bg-accent/10", ink: "text-accent" },
  { category: "indifferent", className: "bg-sub/5", ink: "text-sub", low: true },
  { category: "must-be", className: "bg-danger/10", ink: "text-danger", low: true },
];

/** Two quarters' names, over or under the map: inside it a dot could lie on them. */
function PaneNames({ panes }: { panes: typeof PANES }) {
  return (
    <div className="grid grid-cols-2 text-center text-sm font-semibold">
      {panes.map((pane) => (
        <span key={pane.category} className={pane.ink}>
          {KANO_CATEGORY_LABEL[pane.category]}
        </span>
      ))}
    </div>
  );
}

const CLASS_TONE: Record<KanoClass, string> = {
  A: "bg-success/20 text-success",
  O: "bg-accent/20 text-accent",
  M: "bg-danger/20 text-danger",
  I: "text-sub",
  R: "bg-warning/20 text-warning",
  Q: "bg-sub/10 text-sub",
};

/**
 * "How the category is found": the Kano evaluation table, rows the answer
 * to "If it has this", columns to "If it doesn't". Each answer pair is one
 * class; a feature's category is its most common class.
 */
export function EvaluationTable() {
  return (
    <div className="space-y-2">
      <p className="text-sm text-sub">
        Each answer pair falls in one class: <strong className="text-text">A</strong> attractive,{" "}
        <strong className="text-text">O</strong> performance,{" "}
        <strong className="text-text">M</strong> must-be, <strong className="text-text">I</strong>{" "}
        indifferent, <strong className="text-text">R</strong> reverse and{" "}
        <strong className="text-text">Q</strong> questionable (the answers contradict each other).
        In a survey, a feature&apos;s category is its most common class (a tie goes M, O, A, I, R,
        Q) once {KANO_MIN_RESPONSES} people have answered; one person&apos;s own pair gives its
        class straight away. Better = (A + O) ÷ (A + O + M + I), Worse = −(O + M) ÷ (A + O + M + I),
        from {KANO_MIN_RESPONSES} answers that aren&apos;t R or Q.
      </p>
      {/* Narrow, the rows go without their faces: the table then fits a phone. */}
      <div className="scroll-x-snap relative @container">
        <table className="mb-1 mr-1 border-separate border-spacing-0 text-xs">
          <caption className="sr-only">
            The Kano evaluation table: rows are the answer if it has the feature, columns the answer
            if it doesn&apos;t.
          </caption>
          <thead>
            <tr>
              <th scope="col" className="py-1 text-left align-bottom font-medium text-sub">
                <span className="block w-14 @md:w-auto @md:pr-3">Has it ↓ / doesn&apos;t →</span>
              </th>
              {KANO_ANSWERS.map((d) => (
                <th
                  key={d}
                  scope="col"
                  className="w-12 min-w-12 py-1 text-center align-bottom font-medium text-sub @md:w-[4.75rem] @md:min-w-[4.75rem]"
                >
                  <InkArt
                    drawing={ANSWER_FACE[d]}
                    still
                    className="ink-slot mx-auto mb-1 h-8 w-8"
                  />
                  {KANO_ANSWER_LABEL[d]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {KANO_ANSWERS.map((f, row) => (
              <tr key={f} className="h-11">
                <th scope="row" className="text-left font-normal text-sub">
                  <span className="flex w-14 items-center gap-2 pr-1 @md:w-auto @md:pr-3">
                    <InkArt
                      drawing={ANSWER_FACE[f]}
                      still
                      className="ink-slot hidden h-8 w-8 shrink-0 @md:block"
                    />
                    {KANO_ANSWER_LABEL[f]}
                  </span>
                </th>
                {KANO_ANSWERS.map((d, column) => {
                  const c = KANO_TABLE[f][d];
                  return (
                    <td
                      key={d}
                      className={cn(
                        "relative h-11 text-center font-mono text-sm font-semibold",
                        CLASS_TONE[c]
                      )}
                      title={KANO_CATEGORY_LABEL[KANO_CLASS_CATEGORY[c]]}
                    >
                      {row === 0 && column === 0 && <RuledSheet rows={5} columns={5} />}
                      {c}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** The features with Better and Worse (3 answers or more that count), in list order. */
export function plotted(rows: readonly RankedRow[]): FeatureView[] {
  return [...rows]
    .sort(compareFeatures)
    .map(featureView)
    .filter((f) => f.coefficients !== null);
}

/** "“A” and “B” (Better 0.71)": the features furthest along one axis, a tie named whole; "" at 0. */
function furthest(points: readonly FeatureView[], axis: "better" | "worse"): string {
  const at = (f: FeatureView) => Math.abs(f.coefficients?.[axis] ?? 0);
  const shown = (f: FeatureView) => coefText(f.coefficients?.[axis]);
  const { lead } = leaders(
    [...points].sort((a, b) => at(b) - at(a)),
    (a, b) => shown(a) === shown(b)
  );
  if (at(lead[0]) === 0) return "";
  const names = listAnd(lead.map((f) => `“${shortName(f.ranked.row.title)}”`));
  return `${names} (${axis === "better" ? "Better" : "Worse"} ${shown(lead[0])})`;
}

/** The plot's one-sentence summary. */
export function plotSummary(points: readonly FeatureView[]): string {
  if (points.length === 0) return "No feature has 3 answers yet.";
  const n = points.length;
  const best = furthest(points, "better");
  const worst = furthest(points, "worse");
  return [
    `${n} ${n === 1 ? "feature" : "features"} with enough answers.`,
    best ? `Most satisfying to have: ${best}.` : "None satisfies more for being there (Better 0).",
    worst ? `Most missed when absent: ${worst}.` : "None is missed when absent (Worse 0).",
  ].join(" ");
}

/** Where 0 and 1 lie, in percent from the map's edge: a dot there stays inside it on a phone too. */
const INSET = 6;
/** A dot and the gap to the next, in pixels. */
const DOT_STEP = 29;
/** Dots in a column before the next column starts. */
const DOT_COLUMN = 3;

/**
 * How far each dot moves from its spot, in pixels, when others share it:
 * features with the same Better and Worse stood on top of each other, and
 * only the last one's number showed. They stand in columns instead, away
 * from the nearest edges.
 */
export function dotOffsets(points: readonly FeatureView[]): { dx: number; dy: number }[] {
  const seen = new Map<string, number>();
  return points.map((f) => {
    const better = f.coefficients?.better ?? 0;
    const worse = f.coefficients?.worse ?? 0;
    const spot = `${coefText(better)}:${coefText(worse)}`;
    const i = seen.get(spot) ?? 0;
    seen.set(spot, i + 1);
    return {
      dx: Math.floor(i / DOT_COLUMN) * DOT_STEP * (Math.abs(worse) > 0.5 ? -1 : 1),
      dy: (i % DOT_COLUMN) * DOT_STEP * (better > 0.5 ? 1 : -1),
    };
  });
}

/**
 * Better against Worse, one dot per feature with 3 answers or more:
 * across, how much missing it hurts (|Worse|, 0–1); up, how much having
 * it helps (Better, 0–1). The quarters read as the categories do: top
 * left Attractive, top right Performance, bottom right Must-be, bottom
 * left Indifferent. Dots are numbered as the key under the plot; the
 * figure's summary and table carry the same for screen readers.
 */
export function BetterWorsePlot({ rows }: { rows: readonly RankedRow[] }) {
  const points = plotted(rows);
  const offsets = dotOffsets(points);
  const answered = rows.map(featureView).filter((f) => f.reading.counts !== null);
  if (points.length === 0) {
    // Answers Better and Worse count (not Reverse or Questionable).
    const most = answered.reduce((m, f) => Math.max(m, f.said), 0);
    return (
      <NotEnoughData
        amr
        have={most}
        need={KANO_MIN_RESPONSES}
        unit={["answer", "answers"]}
        action="Collect"
        what="Better and Worse for a feature"
      />
    );
  }
  return (
    <ChartFigure
      label="Better vs Worse"
      summary={plotSummary(points)}
      table={{
        columns: ["Feature", "Answers", "Better", "Worse", "Category"],
        rows: points.map((f) => [
          f.ranked.row.title,
          f.n,
          coefText(f.coefficients?.better),
          coefText(f.coefficients?.worse),
          f.category ? KANO_CATEGORY_LABEL[f.category] : "—",
        ]),
      }}
    >
      <div className="mx-auto w-full max-w-md space-y-2">
        <div className="text-xs font-medium text-sub">↑ Better (having it helps)</div>
        <PaneNames panes={PANES.slice(0, 2)} />
        <div className="relative aspect-square w-full">
          <div className="absolute inset-0 grid grid-cols-2 grid-rows-2 overflow-hidden rounded-lg border border-border">
            {PANES.map((pane) => (
              <div key={pane.category} className="bg-bg">
                <div
                  className={cn(
                    "flex h-full justify-center p-2 sm:p-3",
                    pane.low && "items-end",
                    pane.className
                  )}
                >
                  <InkArt
                    drawing={GROUP_CURVE[pane.category]}
                    still
                    rich
                    className="h-12 w-12 opacity-80 sm:h-16 sm:w-16"
                  />
                </div>
              </div>
            ))}
          </div>
          <MapAxes />
          {points.map((f, i) => {
            const x = Math.min(1, Math.abs(f.coefficients?.worse ?? 0));
            const y = Math.min(1, f.coefficients?.better ?? 0);
            return (
              <span
                key={f.ranked.row.id}
                className={cn(
                  "ink-dot absolute flex h-7 w-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full font-data text-xs font-bold leading-none text-bg",
                  dotOf(f)
                )}
                data-mark=""
                // Kept inside the frame at 0 and 1.
                style={{
                  left: `calc(${INSET + x * (100 - 2 * INSET)}% + ${offsets[i].dx}px)`,
                  top: `calc(${100 - INSET - y * (100 - 2 * INSET)}% + ${offsets[i].dy}px)`,
                }}
                title={f.ranked.row.title}
              >
                {i + 1}
              </span>
            );
          })}
        </div>
        <PaneNames panes={PANES.slice(2)} />
        <div className="text-right text-xs font-medium text-sub">|Worse| (missing it hurts) →</div>
        <ol className="grid grid-cols-1 gap-x-4 gap-y-1.5 text-sm text-text sm:grid-cols-2">
          {points.map((f, i) => (
            <li key={f.ranked.row.id} className="flex min-w-0 items-center gap-2">
              {/* The map's own dot; the number is read out here, as before. */}
              <span className="sr-only">{i + 1}</span>
              <MapDot className={dotOf(f)}>{i + 1}</MapDot>
              <span className="min-w-0 break-words">{f.ranked.row.title}</span>
            </li>
          ))}
        </ol>
      </div>
    </ChartFigure>
  );
}

/**
 * Beside a round's Save: what saving does to each feature, by the same
 * code that saves it (applyKanoRound, with "Add to earlier answers" as
 * set): its category and Better and Worse after the round, or why it is
 * left as it is. Once the round is saved (the panels keep this showing),
 * a feature holding the round shows what it stores, "Saved", never the
 * round folded in a second time.
 */
export function KanoRoundPreview({
  result,
  rows,
  add,
}: {
  result: PairRoundResult;
  rows: readonly PrioritizationItem[];
  add: boolean;
}) {
  const next = new Map(applyKanoRound(rows, result, { add }).map((r) => [r.id, r]));
  const held = new Map(
    rows.filter((r) => r.framework === FRAMEWORK && holdsRound(r, result)).map((r) => [r.id, r])
  );
  return (
    <div className="space-y-1">
      <h4 className="text-sm font-medium text-text">What saving does</h4>
      <ul className="space-y-1 text-sm">
        {result.items.map((item) => {
          const saved = !next.has(item.id) && held.has(item.id);
          const row = next.get(item.id) ?? held.get(item.id);
          const r = row ? readKano(row.fields) : null;
          const cat = r?.counts ? kanoCategory(r.counts) : null;
          const coef = shownCoefficients(r?.counts ?? null);
          return (
            <li key={item.id} className="flex flex-wrap items-baseline gap-x-2">
              <span className="min-w-0 text-text">{item.text}</span>
              {r && cat ? (
                <span className="text-xs text-sub">
                  {saved ? "Saved: " : ""}
                  {KANO_CATEGORY_LABEL[cat]} · {r.n} {r.n === 1 ? "answer" : "answers"}
                  {add && !saved ? " in all" : ""} · Better {coefText(coef?.better)}, Worse{" "}
                  {coefText(coef?.worse)}
                </span>
              ) : (
                <span className="text-xs text-sub">
                  {item.joint
                    ? "Not saved: it's no longer on the list"
                    : `Not saved: ${item.responses} ${item.responses === 1 ? "answer" : "answers"}, fewer than ${result.minN}`}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
