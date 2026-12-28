/**
 * The DORA Scorecard's one-sentence answer over its latest quarter: the
 * weakest metric and its band, and how the rest compare. The page shows it,
 * the Markdown export and tool.dora_scorecard.list_state quote it.
 */

import type { DoraSample } from "@/lib/stores/workspace-types";
import {
  DORA_METRICS,
  DORA_METRIC_LABEL,
  bandRank,
  formatMetric,
  type DoraBand,
  type DoraMetric,
} from "./bands";
import {
  failureCount,
  failureSwingOf,
  latestSample,
  measuredValue,
  sampleBands,
  weakestMetrics,
} from "./samples";

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

const listAnd = (parts: string[]) =>
  parts.length <= 1
    ? parts.join("")
    : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;

const COUNT = ["", "one", "two", "three", "four"];

const nameOf = (m: DoraMetric) => lower(DORA_METRIC_LABEL[m]);

/** Why a metric with a value has no band: what its filled number stands on. */
function tooFew(s: DoraSample, m: DoraMetric): string {
  const c = failureCount(s);
  return m === "changeFailRate" && c
    ? `${nameOf(m)} has no band (${c.failed} of ${c.releases} release${c.releases === 1 ? "" : "s"} failed, and ${failureSwingOf(s)})`
    : `${nameOf(m)} has too few incidents for a band (${s.derivedFrom?.incidents ?? 0})`;
}

/** "is" or "are", for a list of `n` metrics. */
const isAre = (n: number) => (n === 1 ? "is" : "are");

/**
 *   "2026-Q3: lead time is the weakest (Medium, 5 days); the other three are High or better."
 *   "2026-Q3: all four metrics are Elite."
 *   "2026-Q3: deploy frequency is the weakest (High, 2 a week); lead time and change failure rate are Elite; time to restore is not measured."
 *   "2026-Q3: lead time is the weakest (High, 3 days); deploy frequency is Elite; change failure rate has no band (1 of 6 releases failed, and one fewer would make it Elite); ..."
 *   "No quarters logged yet."
 *
 * A metric not measured has no band, so it is never called Elite (or
 * anything else): the sentence names it as not measured. With some not
 * measured, the banded ones are named rather than counted ("the other two"
 * would leave the reader guessing which).
 */
export function doraVerdict(samples: readonly DoraSample[]): string {
  const latest = latestSample(samples);
  if (!latest) return "No quarters logged yet.";
  const bands = sampleBands(latest);
  const { metrics, band } = weakestMetrics(latest);
  const unmeasured = DORA_METRICS.filter((m) => measuredValue(latest, m) === null);
  const few = DORA_METRICS.filter((m) => bands[m] === null && !unmeasured.includes(m));
  const notMeasured = [
    ...few.map((m) => tooFew(latest, m)),
    ...(unmeasured.length > 0
      ? [`${listAnd(unmeasured.map(nameOf))} ${isAre(unmeasured.length)} not measured`]
      : []),
  ]
    .map((s) => `; ${s}`)
    .join("");
  if (!band || metrics.length === 0) {
    return few.length > 0
      ? `${latest.quarter}: ${notMeasured.slice(2)}.`
      : `${latest.quarter}: no metric is measured.`;
  }
  const banded = DORA_METRICS.filter((m) => bands[m] !== null);
  if (metrics.length === banded.length) {
    return banded.length === 4
      ? `${latest.quarter}: all four metrics are ${band}.`
      : `${latest.quarter}: ${listAnd(banded.map(nameOf))} ${isAre(banded.length)} ${band}${notMeasured}.`;
  }
  const others = banded.filter((m) => !metrics.includes(m));
  const otherWorst = others.reduce<DoraBand>(
    (worst, m) => (bandRank(bands[m]!) > bandRank(worst) ? bands[m]! : worst),
    "Elite"
  );
  const level = otherWorst === "Elite" ? "Elite" : `${otherWorst} or better`;
  const rest = notMeasured
    ? `${listAnd(others.map(nameOf))} ${isAre(others.length)} ${level}`
    : others.length === 1
      ? `the other is ${level}`
      : `the other ${COUNT[others.length]} are ${level}`;
  const names = metrics.map(nameOf);
  const weakest =
    metrics.length === 1
      ? `${names[0]} is the weakest (${band}, ${formatMetric(metrics[0], measuredValue(latest, metrics[0]))})`
      : `${listAnd(names)} are the weakest (${band})`;
  return `${latest.quarter}: ${weakest}; ${rest}${notMeasured}.`;
}
