/**
 * The extras behind "Advanced analysis": how far the 85% answer moves on
 * other histories like this one, and whether the pace changed along the way.
 */

import { lastChange, type Changepoint } from "@/lib/analytics/changepoint";
import { MIN_SAMPLE, enoughData } from "@/lib/analytics/min-sample";
import { createRng } from "@/lib/utils/random";
import { simulateRelease, type SimulationOptions } from "@/lib/sprints/release-forecast";

const HISTORIES = 200;
const RUNS = 500;
/** Draws each history gets, about: a release of 100 sprints takes fewer runs. */
const DRAWS = 10_000;

export interface P85Range {
  /** Sprints, 8 times in 10 between the two; null when it doesn't finish. */
  low: number | null;
  high: number | null;
}

/**
 * How much the 85% answer rests on the sprints that happen to be on file: the
 * forecast made again from 200 histories drawn from this one (the bootstrap),
 * and the middle 80% of what they answer.
 *
 * It replaced dividing the scope by the 15th-percentile velocity. That reads
 * every sprint as a slow one, so it wasn't the same quantity: for 400 points
 * at 12, 28, 20, 9, 31, 22, 18, 25 it said 33 sprints (20 to 45) beside a
 * simulated 21, and called that a cross-check. This says 19 to 25.
 */
export function p85Range(
  scope: number,
  samples: readonly number[],
  /** How much of a full sprint each one ahead is, and how often each past one is drawn. */
  { shares, weights }: Pick<SimulationOptions, "shares" | "weights"> = {}
): P85Range | null {
  const total = samples.reduce((a, b) => a + b, 0);
  if (!(scope > 0) || !(total > 0) || !enoughData(samples.length, "forecast")) return null;
  const rng = createRng("release-planner:p85-range");
  const sprints = Math.max(1, scope / (total / samples.length));
  const iterations = Math.max(100, Math.min(RUNS, Math.round(DRAWS / sprints)));
  const answers = Array.from({ length: HISTORIES }, (_, h) => {
    const drawn = samples.map(() => Math.floor(rng() * samples.length));
    const history = drawn.map((i) => samples[i]);
    return (
      simulateRelease(scope, history, {
        iterations,
        seed: h + 1,
        shares,
        weights: weights && drawn.map((i) => weights[i]),
      })?.p85 ?? Infinity
    );
  }).sort((a, b) => a - b);
  const at = (share: number) => {
    const v = answers[Math.round(share * (HISTORIES - 1))];
    return Number.isFinite(v) ? v : null;
  };
  return { low: at(0.1), high: at(0.9) };
}

/**
 * The latest lasting change in the numbers replayed, so the forecast mixes an
 * old pace with a new one; null when none shows, undefined below
 * `MIN_SAMPLE.changePoint` of them.
 */
export function paceChange(samples: readonly number[]): Changepoint | null | undefined {
  return enoughData(samples.length, MIN_SAMPLE.changePoint) ? lastChange(samples) : undefined;
}
