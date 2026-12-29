/**
 * Where a measure's start, its latest reading and its target stand on one line,
 * as shares of it from left (worse) to right (better), whichever way is better.
 * Pure: the drawing is measure-numbers.tsx.
 */

import type { ProductMetric } from "@/lib/stores/workspace-types";
import { latestReading, metricBaseline } from "@/lib/product-metrics/model";

export interface MeasureTrack {
  start: number;
  now: number;
  target: number;
  /** The part to paint, from and to: the way walked; null when it is no nearer than at the start. */
  walked: [number, number] | null;
}

type Measure = Pick<ProductMetric, "readings" | "direction" | "baseline" | "target">;

/** Null without a target or a reading: there is no way to draw. */
export function measureTrack(m: Measure): MeasureTrack | null {
  const start = metricBaseline(m)?.value;
  const now = latestReading(m)?.value;
  const target = m.target;
  if (start === undefined || now === undefined || typeof target !== "number") return null;
  if (!Number.isFinite(target)) return null;
  const sign = m.direction === "decrease" ? -1 : 1;
  const low = Math.min(start * sign, now * sign, target * sign);
  const span = Math.max(start * sign, now * sign, target * sign) - low;
  // Nothing moved and nothing had to: it stands at the target.
  if (span === 0) return { start: 1, now: 1, target: 1, walked: [0, 1] };
  const at = (v: number) => (v * sign - low) / span;
  const place = { start: at(start), now: at(now), target: at(target) };
  // Started at the target or past it: it is all there for as long as it stays there.
  if (place.start >= place.target) {
    return { ...place, walked: place.now >= place.target ? [0, place.now] : null };
  }
  return { ...place, walked: place.now > place.start ? [place.start, place.now] : null };
}
