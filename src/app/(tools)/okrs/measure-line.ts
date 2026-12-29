/**
 * Where a key result's numbers stand between its baseline and its target. Pure.
 */

import { fmt } from "@/lib/charts/chart-text";
import { krBaseline, krDirection } from "@/lib/okrs/progress";
import type { KeyResult } from "@/lib/stores/workspace-types";

export interface MeasureLine {
  /** Its ends, where 0 is the baseline and 1 the target, whichever way the number goes. */
  min: number;
  max: number;
  now: number;
  labels: { kind: "start" | "now" | "target"; text: string; at: number }[];
}

/** The ruler's own room at each end. */
const PAD = 8;
const GAP = 8;

/**
 * The line for a box `width` wide, or null when there is nothing to measure between: a
 * number that goes down with no baseline, or a target that is where it started.
 */
export function measureLine(
  kr: Pick<KeyResult, "baseline" | "target" | "current" | "direction" | "unit">,
  width: number
): MeasureLine | null {
  const baseline = krBaseline(kr);
  if (baseline === null && krDirection(kr) === "decrease") return null;
  const start = baseline ?? 0;
  const span = kr.target - start;
  const now = (kr.current - start) / span;
  if (!span || !Number.isFinite(now)) return null;
  // Past the target, or back past the start, the line goes on to where it is.
  const min = Math.min(0, now);
  const max = Math.max(1, now);

  const show = (n: number) => fmt(n, 4) + (kr.unit?.trim() === "%" ? "%" : "");
  const room = width - 2 * PAD;
  const placed: { from: number; to: number }[] = [];
  const labels: MeasureLine["labels"] = [];
  for (const [kind, t, n] of [
    ["target", 1, kr.target],
    ["start", 0, start],
    ["now", now, kr.current],
  ] as const) {
    const at = (t - min) / (max - min);
    const text = show(n);
    const wide = text.length * 7.4;
    const from = at * room - at * wide;
    // The row's words say all three; one that has no room here stays out.
    if (room <= 0 || placed.some((p) => from < p.to + GAP && p.from < from + wide + GAP)) continue;
    placed.push({ from, to: from + wide });
    labels.push({ kind, text, at });
  }
  return { min, max, now, labels };
}
