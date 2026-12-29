"use client";

/**
 * Product Metrics' four views: the North Star with its inputs, HEART by
 * feature, the AARRR funnel's latest period, and every metric. Each reads
 * lib/product-metrics/model; the page passes the writes in.
 */

import Link from "@/components/motion/transition-link";
import { Pencil, Plus, Star, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { InkArt } from "@/components/ink/ink-art";
import { Meter } from "@/components/ink/meter";
import { TrendArrow } from "@/components/ink/trend-arrow";
import { AmrBeside } from "@/components/shared/amr-still";
import { ChartFigure } from "@/components/shared/chart-card";
import {
  HEART_CATEGORIES,
  type HeartCategory,
  type ProductMetric,
} from "@/lib/stores/workspace-types";
import { formatMetric } from "@/lib/hypotheses/model";
import { draftHead, nib } from "@/lib/ink/draft";
import { HEART_ART, NORTH_STAR } from "@/lib/ink/drawings/options/product-metrics";
import type { InkDrawing } from "@/lib/ink/types";
import { unpainted } from "@/lib/ink/unpainted";
import { AMR_NORTH_STAR } from "@/lib/mascot/pictures/north-star";
import { testFixHref } from "@/lib/product-metrics/next-steps";
import {
  AARRR_LABEL,
  AARRR_MEANING,
  HEART_LABEL,
  HEART_MEANING,
  NORTH_STAR_CHECKS,
  changeText,
  isEbmExample,
  latestReading,
  latestText,
  leakWords,
  progressFromText,
  metricChange,
  metricChips,
  metricProgress,
  metricTrend,
  noLeakText,
  pctText,
  pointsText,
  progressText,
  readingOriginText,
  sortedReadings,
  trendText,
  type FunnelView,
  type HeartFeature,
} from "@/lib/product-metrics/model";
import { cn } from "@/lib/utils";
import { FunnelPiece, funnelBands } from "./funnel-picture";
import styles from "./north-star.module.css";

/**
 * A tiny line of the readings, with a dot on the latest one and, when it lies among
 * them, the target's level dotted across; the text beside it says the trend.
 */
export function Sparkline({ metric, className }: { metric: ProductMetric; className?: string }) {
  const values = sortedReadings(metric).map((r) => r.value);
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const x = (i: number) => (i / (values.length - 1)) * 100;
  const y = (v: number) => 26 - ((v - min) / span) * 22;
  const points = values.map((v, i) => `${x(i)},${y(v)}`).join(" ");
  const { target } = metric;
  return (
    <svg
      viewBox="0 0 100 30"
      preserveAspectRatio="none"
      className={cn("h-6 w-20 shrink-0 overflow-visible", className)}
      aria-hidden="true"
    >
      <path
        className="ink-rule ink-tone-sub"
        d="M0 29.4C30 29 66 29.8 100 29.3"
        strokeWidth={1}
        vectorEffect="non-scaling-stroke"
      />
      {target !== undefined && target >= min && target <= max && (
        <path
          className="ink-rule ink-tone-sub"
          d={`M0 ${y(target)}H100`}
          strokeWidth={1.5}
          strokeDasharray="0.5 4"
          vectorEffect="non-scaling-stroke"
        />
      )}
      <polyline
        points={points}
        fill="none"
        stroke="var(--accent)"
        strokeWidth={2}
        vectorEffect="non-scaling-stroke"
      />
      {/* A line of no length: its round ends make a dot the stretched box can't squash. */}
      <path
        d={`M100 ${y(values[values.length - 1])}h0.01`}
        stroke="var(--accent)"
        strokeWidth={7}
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

/**
 * Progress as a bar with its words, and where it is measured from ("from
 * 42 teams (the first reading)"); "not measured" has no bar.
 */
export function ProgressLine({
  metric,
  large = false,
}: {
  metric: ProductMetric;
  /** The whole way across, with the target's flag at its end. */
  large?: boolean;
}) {
  const p = metricProgress(metric);
  const from = progressFromText(metric);
  return (
    <div
      className={cn(
        "flex min-w-0 text-xs text-sub",
        large ? "flex-col gap-1.5" : "items-center gap-2"
      )}
    >
      {p !== null && large && <Meter value={p * 100} flag={100} className="mr-3 max-w-md" />}
      {p !== null && !large && (
        <span className="meter meter-sm w-20 shrink-0" aria-hidden="true">
          <span className="meter-fill" style={{ width: `${Math.round(p * 100)}%` }} />
        </span>
      )}
      <span className="min-w-0">
        {p === null
          ? "Progress: not measured"
          : `${progressText(p)} of the way to the target${from ? `, ${from}` : ""}`}
      </span>
    </div>
  );
}

const changeClass = (m: ProductMetric) => {
  const c = metricChange(m);
  return c?.better === true ? "text-success" : c?.better === false ? "text-danger" : "text-sub";
};

const changeTrend = (m: ProductMetric) => {
  const delta = metricChange(m)?.delta ?? 0;
  return delta > 0 ? "up" : delta < 0 ? "down" : "none";
};

/** One metric's numbers: latest reading, change, target, progress and trend. */
export function MetricNumbers({
  metric,
  large = false,
}: {
  metric: ProductMetric;
  large?: boolean;
}) {
  const latest = latestReading(metric);
  const change = changeText(metric);
  // On a measure that reads a toolkit source, say whether the reading came from it.
  const origin = latest ? readingOriginText(metric, latest) : null;
  return (
    <div className={cn("min-w-0", large ? "space-y-1.5" : "space-y-1")}>
      <p
        className={cn(
          "flex flex-wrap items-baseline gap-x-2",
          // A figure with a long unit takes a smaller size than "58 teams".
          !large ? "text-base" : latestText(metric).length > 14 ? "text-2xl" : "text-4xl"
        )}
      >
        <span className="min-w-0 break-words font-data font-semibold text-text">
          {latestText(metric)}
        </span>
        {latest && (
          <span className="text-xs text-sub">
            on {latest.date}
            {origin && `, ${origin}`}
          </span>
        )}
        {change && (
          <span className={cn("min-w-0 text-xs", changeClass(metric))}>
            <TrendArrow trend={changeTrend(metric)} className="mr-1 h-3.5 w-[1.375rem]" />
            {change}
          </span>
        )}
      </p>
      <p className="text-xs text-sub">
        Target {metric.target !== undefined ? formatMetric(metric.target, metric.unit) : "not set"}
      </p>
      <ProgressLine metric={metric} large={large} />
      <div className={cn("flex items-center gap-2 text-xs text-sub", large && "gap-3 pt-1")}>
        <Sparkline metric={metric} className={large ? "h-12 w-36" : undefined} />
        <span>{trendText(metricTrend(metric))}</span>
      </div>
    </div>
  );
}

export interface MetricActions {
  onReading: (m: ProductMetric) => void;
  onEdit: (m: ProductMetric) => void;
  onSetNorthStar?: (m: ProductMetric) => void;
  onDelete?: (m: ProductMetric) => void;
}

/** Beside a metric's name: the four stay together, at the right, also where they go under it. */
const BESIDE_NAME = "ml-auto shrink-0";

function RowActions({
  metric,
  actions,
  className,
}: {
  metric: ProductMetric;
  actions: MetricActions;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap gap-1", className)}>
      <Button type="button" size="sm" variant="outline" onClick={() => actions.onReading(metric)}>
        <Plus aria-hidden="true" />
        Reading <span className="sr-only">for “{metric.name}”</span>
      </Button>
      <IconButton
        label={`Edit “${metric.name}”`}
        icon={<Pencil className="h-4 w-4" aria-hidden="true" />}
        onClick={() => actions.onEdit(metric)}
      />
      {actions.onSetNorthStar && metric.role !== "north-star" && (
        <IconButton
          label={`Set “${metric.name}” as the North Star`}
          icon={<Star className="h-4 w-4" aria-hidden="true" />}
          onClick={() => actions.onSetNorthStar?.(metric)}
        />
      )}
      {actions.onDelete && (
        <IconButton
          label={`Delete “${metric.name}”`}
          icon={<Trash2 className="h-4 w-4" aria-hidden="true" />}
          onClick={() => actions.onDelete?.(metric)}
        />
      )}
    </div>
  );
}

/* ── North Star ─────────────────────────────────────────────────────── */

const TIP_UP = nib(draftHead(7, 1.5, -Math.PI / 2, 9, 4), 2.6, 2);
const TIP_LEFT = nib(draftHead(1.5, 8, Math.PI, 10, 6), 2.6, 3);

/** An arm from each of `n` inputs, one above another at one height, to the star beside them. */
function InputArms({ n }: { n: number }) {
  const star = n * 50;
  return (
    <>
      <svg
        viewBox={`0 0 100 ${n * 100}`}
        preserveAspectRatio="none"
        className={styles.arms}
        aria-hidden="true"
        focusable="false"
        data-arms={n}
      >
        {Array.from({ length: n }, (_, i) => (
          <path
            key={i}
            className="ink-rule ink-tone-sub"
            d={`M100 ${i * 100 + 50}C48 ${i * 100 + 50} 52 ${star} 4 ${star}`}
            strokeWidth={2}
            vectorEffect="non-scaling-stroke"
          />
        ))}
      </svg>
      <svg
        viewBox="0 0 14 16"
        className={cn(styles.tip, "h-4 w-3.5")}
        aria-hidden="true"
        focusable="false"
      >
        <path className="ink-fill-sub" d={TIP_LEFT} />
      </svg>
    </>
  );
}

export function NorthStarPanel({
  northStar,
  inputs,
  productGoal,
  actions,
  onNew,
  readOnly = false,
}: {
  northStar: ProductMetric | null;
  inputs: readonly ProductMetric[];
  productGoal: string | null;
  actions?: MetricActions;
  onNew?: (role: "north-star" | "input") => void;
  readOnly?: boolean;
}) {
  const fed = inputs.length > 0 ? "" : undefined;
  return (
    <div className="space-y-4 @container">
      <p className="break-words text-sm text-sub">
        {productGoal ? (
          <>
            <span className="font-medium text-text">Product Goal: </span>
            {productGoal}
          </>
        ) : readOnly ? (
          "No Product Goal yet."
        ) : (
          <>
            No Product Goal yet.{" "}
            <Link href="/product-goal" className="text-accent hover:underline">
              Write one
            </Link>{" "}
            so the North Star has something to serve.
          </>
        )}
      </p>
      <div className={styles.map} data-fed={fed}>
        {northStar ? (
          <section aria-label="North Star" className={cn("ink-box p-4", styles.star)}>
            <div className="flex items-start gap-3">
              <InkArt
                drawing={NORTH_STAR}
                still
                rich
                className="-ml-1 -mt-1 h-16 w-16 shrink-0 sm:h-20 sm:w-20"
              />
              <div className="flex min-w-0 flex-1 flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-sub">North Star</p>
                  <h3 className="break-words font-display text-lg font-semibold text-text">
                    {northStar.name}
                  </h3>
                  {northStar.definition && (
                    <p className="break-words text-sm text-sub">{northStar.definition}</p>
                  )}
                  {northStar.owner && <p className="text-xs text-sub">Owner: {northStar.owner}</p>}
                </div>
                {!readOnly && actions && <RowActions metric={northStar} actions={actions} />}
              </div>
            </div>
            <div className="mt-3">
              <MetricNumbers metric={northStar} large />
            </div>
          </section>
        ) : (
          <div
            className={cn(
              "rounded-lg border border-dashed border-border p-3 text-sm text-sub",
              styles.star
            )}
          >
            <AmrBeside picture={AMR_NORTH_STAR}>
              <p>No North Star yet: the one number that counts the value people get.</p>
              {!readOnly && onNew && (
                <Button
                  type="button"
                  size="sm"
                  className="mt-2"
                  onClick={() => onNew("north-star")}
                >
                  <Plus aria-hidden="true" />
                  Add the North Star
                </Button>
              )}
            </AmrBeside>
          </div>
        )}
        <section aria-label="Inputs" className={cn("space-y-2", styles.inputs)} data-fed={fed}>
          <div className={cn("flex flex-wrap items-center justify-between gap-2", styles.head)}>
            <h3 className="text-sm font-medium text-text">Inputs ({inputs.length} of 5)</h3>
            {!readOnly && onNew && inputs.length < 5 && (
              <Button type="button" size="sm" variant="outline" onClick={() => onNew("input")}>
                <Plus aria-hidden="true" />
                Add an input
              </Button>
            )}
          </div>
          {inputs.length === 0 ? (
            <p className="text-sm text-sub">
              No inputs yet: the few numbers a team can move that move it.
            </p>
          ) : (
            <div className="relative">
              <InputArms n={inputs.length} />
              <ul className="grid grid-cols-1 @[46rem]:auto-rows-fr">
                {inputs.map((m) => (
                  <li key={m.id} className={cn("min-w-0 py-1", styles.input)}>
                    <div className="ink-box h-full p-3">
                      <div className="flex flex-wrap items-start gap-2">
                        <div className="min-w-0 flex-1 basis-40">
                          <p className="break-words text-sm font-medium text-text">{m.name}</p>
                          {m.owner && <p className="text-xs text-sub">Owner: {m.owner}</p>}
                        </div>
                        {!readOnly && actions && (
                          <RowActions metric={m} actions={actions} className={BESIDE_NAME} />
                        )}
                      </div>
                      <div className="mt-2">
                        <MetricNumbers metric={m} />
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {inputs.length > 0 && (
            <svg
              viewBox="0 0 14 12"
              className={cn(styles.up, "h-3 w-3.5")}
              aria-hidden="true"
              focusable="false"
            >
              <path className="ink-fill-sub" d={TIP_UP} />
            </svg>
          )}
        </section>
      </div>
      {!readOnly && (
        <section aria-label="Check list" className="rounded-lg bg-surface-deep p-3">
          <h3 className="text-xs font-medium text-sub">A good North Star</h3>
          <ul className="ink-points mt-1 space-y-0.5 text-sm text-text">
            {NORTH_STAR_CHECKS.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/* ── HEART ──────────────────────────────────────────────────────────── */

/** Each category's picture, and the same without its paint while no metric reads it. */
const HEART_EMPTY = Object.fromEntries(
  HEART_CATEGORIES.map((c) => [c, unpainted(HEART_ART[c])])
) as Record<HeartCategory, InkDrawing>;

function HeartPicture({ category, read }: { category: HeartCategory; read: boolean }) {
  return (
    <InkArt
      drawing={read ? HEART_ART[category] : HEART_EMPTY[category]}
      still
      rich
      className={cn("h-10 w-10 shrink-0", !read && "opacity-60")}
    />
  );
}

/** A long link breaks anywhere: its width would push the table past the page. */
const WORDS_CELL = "py-2 pr-2 align-top [overflow-wrap:anywhere]";

export function HeartPanel({
  features,
  actions,
  onNew,
}: {
  features: readonly HeartFeature[];
  actions: MetricActions;
  onNew: (preset: { category: HeartCategory; feature: string }) => void;
}) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-sub">
          Goals, signals and a metric for each feature. You don&apos;t need all five.
        </p>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => onNew({ category: "happiness", feature: "" })}
        >
          <Plus aria-hidden="true" />
          Add a HEART goal
        </Button>
      </div>
      {features.length === 0 && (
        <p className="text-sm text-sub">
          No HEART goals yet. Add one for the feature you care about most.
        </p>
      )}
      {features.map((g) => (
        <section key={g.key} aria-label={`HEART for ${g.feature}`} className="space-y-2 @container">
          <h3 className="break-words font-display text-base font-semibold text-text">
            {g.feature}
          </h3>
          <table className="hidden w-full text-left text-sm @2xl:table">
            <thead className="text-xs text-sub">
              <tr>
                <th className="py-1 pr-2 font-medium">Category</th>
                <th className="py-1 pr-2 font-medium">Goal</th>
                <th className="py-1 pr-2 font-medium">Signal</th>
                <th className="py-1 pr-2 font-medium">Metric</th>
                <th className="py-1 pr-2 font-medium">Latest</th>
                <th className="py-1 font-medium">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {HEART_CATEGORIES.map((c) => {
                const m = g.rows[c];
                return (
                  <tr key={c}>
                    <th scope="row" className="py-2 pr-3 align-top font-medium text-text">
                      <span className="flex items-center gap-2">
                        <HeartPicture category={c} read={Boolean(m)} />
                        {HEART_LABEL[c]}
                      </span>
                    </th>
                    <td className={WORDS_CELL}>{m?.heart?.goal ?? "—"}</td>
                    <td className={WORDS_CELL}>{m?.heart?.signal ?? "—"}</td>
                    <td className={WORDS_CELL}>{m?.name ?? "—"}</td>
                    <td className="py-2 pr-2 align-top font-data">{m ? latestText(m) : "—"}</td>
                    <td className="py-2 align-top">
                      {m ? (
                        <RowActions metric={m} actions={actions} />
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => onNew({ category: c, feature: g.feature })}
                        >
                          Add
                          <span className="sr-only">
                            {" "}
                            {HEART_LABEL[c]} for {g.feature}
                          </span>
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <ul className="space-y-2 @2xl:hidden">
            {HEART_CATEGORIES.map((c) => {
              const m = g.rows[c];
              return (
                <li key={c} className="rounded-lg border border-border p-3">
                  <div className="flex items-start gap-3">
                    <HeartPicture category={c} read={Boolean(m)} />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-text">{HEART_LABEL[c]}</p>
                      <p className="text-xs text-sub">{HEART_MEANING[c]}</p>
                    </div>
                  </div>
                  {m ? (
                    <div className="mt-2 space-y-1 text-sm">
                      {m.heart?.goal && <p className="break-words">Goal: {m.heart.goal}</p>}
                      {m.heart?.signal && <p className="break-words">Signal: {m.heart.signal}</p>}
                      <p className="break-words">
                        {m.name}: <span className="font-data">{latestText(m)}</span>
                      </p>
                      <RowActions metric={m} actions={actions} />
                    </div>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="mt-2"
                      onClick={() => onNew({ category: c, feature: g.feature })}
                    >
                      Add {HEART_LABEL[c]}
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

/* ── The funnel ─────────────────────────────────────────────────────── */

export function FunnelPanel({
  funnel,
  missingStages,
  example = false,
  onSetUp,
  periodForm,
}: {
  funnel: FunnelView;
  /** Stages with no metric of the team's own. */
  missingStages: number;
  /** The funnel shown is the example's (the team has no stage of its own). */
  example?: boolean;
  onSetUp: () => void;
  periodForm: React.ReactNode;
}) {
  // The leak names the two steps it is weighed on: "35% of Acquisition",
  // and the other of Activation and Retention when it has a share.
  const words = leakWords(funnel);
  const leak = words?.stage;
  const share = words?.share ?? "";
  const otherText = words?.against ? `; ${words.against}` : "";
  const bands = funnelBands(funnel.stages);
  const table = {
    columns: ["Stage", "Count", "Of the stage before", "Of everyone acquired"],
    rows: funnel.stages.map((s) => [
      AARRR_LABEL[s.stage],
      s.count ?? "—",
      s.stage === "acquisition"
        ? "—"
        : // Referral and Revenue are shares of Retention, not of the stage listed before them.
          `${pctText(s.ofBefore)}${s.stage === "referral" || s.stage === "revenue" ? " of Retention" : ""}`,
      pctText(s.ofAcquired),
    ]),
  };
  return (
    <div className="space-y-4">
      {missingStages > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-sub">
          <p>
            {example
              ? "This is the example's funnel. Set up your own stages to add your team's counts."
              : missingStages === 5
                ? "No funnel yet: one metric for each of the five stages."
                : `${missingStages} of the five stages have no metric yet.`}
          </p>
          <Button type="button" size="sm" variant="outline" onClick={onSetUp}>
            Set up the funnel
          </Button>
        </div>
      )}
      {funnel.date ? (
        <ChartFigure
          label="The funnel's latest period"
          summary={`Period of ${funnel.date}. ${
            funnel.nested
              ? leak
                ? `${AARRR_LABEL[leak.stage]} is the leakiest stage, at ${share}${otherText}.`
                : noLeakText(funnel)
              : "These counts don't nest: check the period's numbers."
          }`}
          table={table}
        >
          <ul className="@container">
            {funnel.stages.map((s, i) => (
              <li
                key={s.stage}
                className="grid min-w-0 grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-x-4 @lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)] @lg:gap-x-8"
              >
                <FunnelPiece bands={bands} index={i} leaks={s.stage === funnel.leakiest} />
                <div className="min-w-0 pb-4">
                  <div className="flex flex-wrap items-baseline gap-x-3 text-sm">
                    <span className="font-medium text-text">
                      {AARRR_LABEL[s.stage]}
                      <span className="sr-only">: {AARRR_MEANING[s.stage]}</span>
                    </span>
                    <span className="font-data text-lg font-semibold leading-6 text-text">
                      {s.count ?? "—"}
                    </span>
                  </div>
                  {s.stage !== "acquisition" && (
                    <p className="mt-0.5 text-xs text-sub">
                      {pctText(s.ofBefore)}{" "}
                      {s.stage === "referral" || s.stage === "revenue"
                        ? "of Retention"
                        : "of the stage before"}{" "}
                      · {pctText(s.ofAcquired)} of everyone acquired
                      {s.change !== null && ` · ${pointsText(s.change)}`}
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </ChartFigure>
      ) : (
        <p className="text-sm text-sub">
          No period yet: add a day&apos;s counts for Acquisition and at least one other stage.
        </p>
      )}
      {funnel.date && !funnel.nested && (
        <p className="text-sm text-danger" role="status">
          These counts don&apos;t nest: check the period&apos;s numbers.
        </p>
      )}
      {leak && leak.metric && (
        <p className="flex flex-wrap items-center gap-2 text-sm text-text">
          <span>
            Leakiest stage: <span className="font-medium">{AARRR_LABEL[leak.stage]}</span>, at{" "}
            {share}
            {leak.change !== null ? ` (${pointsText(leak.change)} since the period before)` : ""}
            {otherText}.
          </span>
          <Link href={testFixHref(leak.metric.id)} className="text-accent hover:underline">
            Test a fix
          </Link>
        </p>
      )}
      {periodForm}
    </div>
  );
}

/* ── All metrics ────────────────────────────────────────────────────── */

export function AllMetricsPanel({
  metrics,
  actions,
  onNew,
}: {
  metrics: readonly ProductMetric[];
  actions: MetricActions;
  onNew: () => void;
}) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-sub">
          Every metric, with the views it sits in. The numbers come from your own analytics, typed
          or pasted.
        </p>
        <Button type="button" size="sm" variant="outline" onClick={onNew}>
          <Plus aria-hidden="true" />
          Add a metric
        </Button>
      </div>
      <ul className="space-y-2">
        {metrics.map((m) => {
          const chips = metricChips(m);
          return (
            <li key={m.id} className="min-w-0 rounded-lg border border-border p-3">
              <div className="flex flex-wrap items-start gap-2">
                <div className="min-w-0 flex-1 basis-40">
                  <p className="break-words text-sm font-medium text-text">{m.name}</p>
                  <p className="flex flex-wrap gap-1 pt-1">
                    {chips.map((c) => (
                      <span
                        key={c}
                        className="rounded-full border border-border px-2 py-0.5 text-xs text-sub"
                      >
                        {c}
                      </span>
                    ))}
                    {isEbmExample(m.id) && (
                      <span className="px-1 text-xs text-sub">from the EBM example</span>
                    )}
                  </p>
                </div>
                <RowActions metric={m} actions={actions} className={BESIDE_NAME} />
              </div>
              <div className="mt-2">
                <MetricNumbers metric={m} />
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
