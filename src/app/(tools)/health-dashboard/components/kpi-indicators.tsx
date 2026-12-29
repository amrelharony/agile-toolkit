"use client";

/**
 * Small visual primitives for the dashboard: a KPI's traffic light (an image
 * with its status as a name) and a Mann-Kendall chip, shown in Advanced
 * analysis once a series is long enough for a trend test.
 */

import { useMemo } from "react";
import { TrafficLight } from "@/components/ink/traffic-light";
import { mannKendall } from "@/lib/analytics/trend-test";
import type { TrafficStatus } from "@/lib/health-dashboard/settings";
import { r1 } from "@/lib/ink/rng";
import { cn } from "@/lib/utils";
import { STATUS_LABEL } from "../status-config";
import { pText } from "@/lib/analytics/p-text";

/** The series the test read, lowest to highest, ending in a dot at the latest. */
function Spark({ series }: { series: readonly number[] }) {
  const [low, high] = series.reduce(
    ([a, b], v) => [Math.min(a, v), Math.max(b, v)],
    [Infinity, -Infinity]
  );
  const at = series.map((v, i) => [
    r1(2 + (i / Math.max(1, series.length - 1)) * 40),
    r1(high > low ? 15 - ((v - low) / (high - low)) * 12 : 9),
  ]);
  const [x, y] = at[at.length - 1];
  return (
    <svg
      viewBox="0 0 46 18"
      className="mr-0.5 h-[1.125rem] w-[2.875rem] shrink-0"
      aria-hidden="true"
      focusable="false"
      data-spark={series.length}
    >
      <path
        className="ink-rule ink-tone-ink"
        d={`M${at.map((p) => p.join(" ")).join("L")}`}
        strokeWidth={1.8}
      />
      <circle cx={x} cy={y} r={2.6} fill="var(--card)" stroke="var(--text)" strokeWidth={1.8} />
    </svg>
  );
}

/**
 * The direction of a series by the Mann-Kendall test, and whether that is
 * good for this KPI. The arrow follows the data; good or bad follows the
 * KPI's direction (the old chip said "trending up" for a falling series
 * that happened to be good).
 */
export function MannKendallChip({
  label,
  series,
  higherIsBetter,
}: {
  label: string;
  series: readonly number[];
  higherIsBetter: boolean;
}) {
  const result = useMemo(() => mannKendall([...series]), [series]);
  if (!result.significant || result.trend === "none") {
    return (
      <span className="inline-flex items-center gap-1 rounded border border-border px-1.5 py-0.5 text-xs text-sub">
        <Spark series={series} />
        {label}: no confirmed trend ({pText(result.pValue)})
      </span>
    );
  }
  const up = result.trend === "up";
  const good = up === higherIsBetter;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-xs",
        good
          ? "border-success/40 bg-success/10 text-success"
          : "border-danger/40 bg-danger/10 text-danger"
      )}
      title="Mann-Kendall: a distribution-free test for a steady rise or fall"
    >
      <Spark series={series} />
      {label}: {up ? "rising" : "falling"}, {good ? "the better direction" : "the worse direction"}{" "}
      ({pText(result.pValue)})
    </span>
  );
}

/** One KPI's light on its post, named by its status; all lamps dark without one. */
export function KpiLight({
  status,
  emptyLabel,
}: {
  status: TrafficStatus | null;
  /** Its name without a light, as the KPI's card words it ("Not enough data"). */
  emptyLabel: string;
}) {
  return (
    <span role="img" aria-label={status ? STATUS_LABEL[status] : emptyLabel}>
      <TrafficLight lit={status} post className="h-20" />
    </span>
  );
}
