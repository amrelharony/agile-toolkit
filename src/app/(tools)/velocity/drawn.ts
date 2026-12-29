/**
 * What this page draws from its own numbers: the sprints' points about their
 * mean, inked like the pictures of the tiles beside it, and the scale the
 * sprints' say/do meters share.
 */

import { dot } from "@/lib/ink/pen";
import { r1 } from "@/lib/ink/rng";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing } from "@/lib/ink/types";

/** Dots for this many sprints at most, the latest: more run into one another. */
export const SPREAD_DOTS = 10;

/**
 * The sprints' points as dots, oldest at the left, with their mean and one
 * standard deviation to each side as a band.
 */
export function spreadArt(points: readonly number[], spread: number): InkDrawing {
  const mean = points.reduce((sum, p) => sum + p, 0) / Math.max(1, points.length);
  const shown = points.slice(-SPREAD_DOTS);
  const reach = Math.max(spread, ...shown.map((p) => Math.abs(p - mean)));
  const middle = 24;
  const y = (v: number) => middle - (reach > 0 ? ((v - mean) / reach) * 18 : 0);
  const step = shown.length > 1 ? 34 / (shown.length - 1) : 0;
  const x = (i: number) => (shown.length > 1 ? 7 + i * step : middle);
  const [high, low] = [r1(y(mean + spread)), r1(y(mean - spread))];
  return {
    name: "velocity-spread",
    viewBox: OPTION_VIEWBOX,
    pen: OPTION_PEN,
    opaque: true,
    strokes: [
      {
        d: `M3 ${high}L45 ${high}L45 ${low}L3 ${low}Z`,
        fill: "warning",
        tone: "sub",
        w: 1.5,
      },
      { d: `M3 ${middle}L45 ${middle}`, w: 1.9 },
      { d: shown.map((p, i) => dot(x(i), y(p))).join(""), w: 4.8 },
    ],
  };
}

/** The say/do meters share one scale: at least a fifth over the commitment, at most twice it. */
export function sayDoScale(pcts: readonly number[]): number {
  return Math.min(200, Math.max(120, Math.ceil(Math.max(0, ...pcts) / 10) * 10));
}
