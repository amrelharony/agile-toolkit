import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { ModelMetricField } from "@/lib/metrics/model-entry";
import type { ModelEntry } from "@/lib/stores/workspace-types";

/**
 * What stands under a figure of the models table: a bar on its column's own
 * scale, and a pen ring round the best of the column. All of it is worked out
 * from the ranked rows alone, so a value that breaks a rule sets no scale.
 */

const LATENCY: readonly ModelMetricField[] = ["latencyP50Ms", "latencyP95Ms"];
const MORE_IS_BETTER: readonly ModelMetricField[] = ["contextWindow", "evalScore"];

export interface ColumnMarks {
  /** What a full bar stands for; 0 without a value. The two latencies share one scale. */
  max: Record<ModelMetricField, number>;
  /** The best value of a column; undefined while there is nothing to choose between. */
  best: Partial<Record<ModelMetricField, number>>;
}

export function columnMarks(ranked: readonly ModelEntry[]): ColumnMarks {
  const max = {} as ColumnMarks["max"];
  const best: ColumnMarks["best"] = {};
  const valuesOf = (field: ModelMetricField) =>
    ranked.map((m) => m[field]).filter((v): v is number => typeof v === "number");
  const fields: readonly ModelMetricField[] = [
    "inputCostPer1k",
    "outputCostPer1k",
    "contextWindow",
    ...LATENCY,
    "evalScore",
  ];
  for (const field of fields) {
    const values = valuesOf(field);
    max[field] = Math.max(0, ...(LATENCY.includes(field) ? LATENCY.flatMap(valuesOf) : values));
    const [low, high] = [Math.min(...values), Math.max(...values)];
    if (values.length > 1 && low !== high)
      best[field] = MORE_IS_BETTER.includes(field) ? high : low;
  }
  return { max, best };
}

/** Flat along the top and the foot, so that a long figure stays inside it. */
const RING =
  "M9 7.5C24 2.6 78 1.4 91 6.4C99.6 10 99.4 31 90.6 35C76 39.6 22 39 9.4 34.6C.8 30.6 .6 10.6 12 6.2C20 3.6 32 3 40 3.2";

/** A figure of the table, ringed when it is the best of its column. The closer columns of paper get a closer ring. */
export function Figure({ best, children }: { best: boolean; children: ReactNode }) {
  if (!best) return <>{children}</>;
  return (
    <span className="relative inline-block" data-best="">
      <svg
        viewBox="0 0 100 40"
        preserveAspectRatio="none"
        className="pointer-events-none absolute -inset-x-2 -inset-y-0.5 h-[calc(100%+0.25rem)] w-[calc(100%+1rem)] overflow-visible print:-inset-x-1 print:w-[calc(100%+0.5rem)]"
        aria-hidden="true"
        focusable="false"
      >
        <path
          className="ink-rule ink-tone-accent"
          d={RING}
          strokeWidth={1.75}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      {children}
    </span>
  );
}

/** A value on its column's scale; `from` is where the plain part of it starts, for a p95 its p50. */
export function ColumnBar({ value, max, from }: { value: number; max: number; from?: number }) {
  const share = (v: number) => (max > 0 ? Math.max(0, Math.min(1, v / max)) * 100 : 0);
  const part =
    "absolute inset-y-0 left-0 rounded-r-[3px] border-[1.25px] [print-color-adjust:exact]";
  return (
    <span
      className="relative ml-auto mt-1 block h-2 w-14 print:w-9 border-l-[1.5px] border-text"
      aria-hidden="true"
      data-bar=""
    >
      {from !== undefined && value > 0 && (
        <span
          className={cn(part, "border-dashed border-sub bg-card")}
          style={{ width: `${share(value)}%` }}
        />
      )}
      {(from ?? value) > 0 && (
        <span
          className={cn(part, "border-text")}
          style={{
            width: `${share(from ?? value)}%`,
            backgroundColor: "var(--tool-pigment, var(--pigment-accent))",
          }}
        />
      )}
    </span>
  );
}
