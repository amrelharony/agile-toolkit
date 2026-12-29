import { MIN_SAMPLE } from "@/lib/analytics/min-sample";
import { plural } from "@/lib/charts/chart-text";
import { THROUGHPUT_SOURCE_LABEL, type ForecastMode, type ThroughputSample } from "./throughput";
import type { VelocitySource } from "./velocity-source";

export interface MethodEvidence {
  points: number | null;
  pointHistory: readonly number[];
  pointSource: VelocitySource;
  items: number | null;
  weekly: ThroughputSample;
  /** Other board histories, only if no source was picked by hand. */
  others?: readonly ThroughputSample[];
  partial: boolean;
  slice: boolean;
}

export function usableHistory(values: readonly number[]) {
  return (
    values.length >= MIN_SAMPLE.forecast &&
    values.every((v) => Number.isFinite(v) && v >= 0) &&
    values.some((v) => v > 0)
  );
}

/** Compare real inputs without simulating the hidden mode or translating units.
 * The host has to pick the alternative. An explicit week source stays selected. */
export function methodFit(mode: ForecastMode, evidence: MethodEvidence) {
  const {
    pointHistory: points,
    weekly,
    others = [],
    items,
    pointSource,
    slice,
    partial,
  } = evidence;
  const path = [weekly, ...others].find((w) => usableHistory(w.values)) ?? weekly;
  const itemReady = usableHistory(path.values);
  const pointReady = usableHistory(points);
  const itemScope = items !== null && items > 0;
  const pointScope = evidence.points !== null && evidence.points > 0;
  const current =
    mode === "items" ? usableHistory(weekly.values) && itemScope : pointReady && pointScope;
  if (current) return null;
  const alternative =
    mode === "items" && pointReady
      ? "points"
      : itemReady && (mode === "points" || path.source !== weekly.source)
        ? "items"
        : null;
  if (!alternative) return null;
  const target = alternative === "items";
  const units = target
    ? plural(path.values.length, path.source === "typed" ? "typed week" : "complete week")
    : plural(points.length, pointSource === "manual" ? "typed sprint" : "finished sprint");
  const origin =
    target && path.source !== "typed" ? ` on the ${THROUGHPUT_SOURCE_LABEL[path.source]}` : "";
  const scope = target
    ? itemScope
      ? plural(items!, "item")
      : "enter an item count"
    : pointScope
      ? plural(evidence.points!, "point")
      : "enter points";
  const why =
    mode === "items"
      ? !usableHistory(weekly.values)
        ? "The selected weeks do not give a usable pace."
        : "There is no item count yet."
      : !pointReady
        ? "The sprint history does not give a usable point forecast."
        : "There is no point total yet.";
  const caveat = slice
    ? "A story-map slice and a count of open items can cover different work."
    : partial
      ? "Some stories have no points. The item count can include them."
      : "Check that this history covers similar work and the same team.";
  return {
    mode: alternative as ForecastMode,
    source: target ? path.source : undefined,
    why,
    description: `${units}${origin} available. Scope in this mode — ${scope}. ${caveat} No units are converted.`,
  };
}
