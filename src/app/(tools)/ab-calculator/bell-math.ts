/**
 * The two curves an A/B test is thought of in: version A's and version B's, as
 * wide as chance makes them. Worked out here from the plan or from the counts;
 * bells.tsx draws them. Every share is 0 to 1 of the picture's width.
 */

import { normalQuantile } from "@/lib/analytics/distributions";
import { criticalZ, directionSign, type ConversionAnalysis } from "@/lib/experiments/ab";
import type { AbTestPlan } from "@/lib/stores/workspace-types";

/** How many standard deviations of a curve are drawn to each side. */
const REACH = 3.1;
const STEPS = 56;

/** A curve's peak, and one standard deviation to its left and right. */
export interface Bell {
  at: number;
  left: number;
  right: number;
}

export interface Scale {
  min: number;
  max: number;
}

export const shareOf = ({ min, max }: Scale, v: number) => (v - min) / (max - min);

const heightAt = (b: Bell, v: number) => {
  const sd = v < b.at ? b.left : b.right;
  if (v === b.at) return 1;
  return sd > 0 ? Math.exp(-(((v - b.at) / sd) ** 2) / 2) : 0;
};

/** A line up from the foot to the curve at `v`: where an interval ends. */
export function edgePath(b: Bell, scale: Scale, v: number, top: number, base: number): string {
  const up = Math.round(heightAt(b, v) * (base - top) * 10) / 10;
  return `M${Math.round(shareOf(scale, v) * 10_000) / 10} ${base}v${-up}`;
}

/**
 * The curve between `from` and `to` in a box 1000 wide, its peak at `top` and its
 * foot at `base`: the line on its own, and closed along the foot for its paint.
 */
export function bellPath(
  b: Bell,
  scale: Scale,
  {
    from = -Infinity,
    to = Infinity,
    top,
    base,
  }: { from?: number; to?: number; top: number; base: number }
): { line: string; area: string } | null {
  const a = Math.max(from, scale.min, b.at - REACH * b.left);
  const z = Math.min(to, scale.max, b.at + REACH * b.right);
  if (!(z > a)) return null;
  const x = (v: number) => Math.round(shareOf(scale, v) * 10_000) / 10;
  const y = (v: number) => Math.round((base - heightAt(b, v) * (base - top)) * 10) / 10;
  const stops = Array.from({ length: STEPS + 1 }, (_, i) => a + ((z - a) * i) / STEPS);
  // The peak is a stop of its own, so the top is where the value is.
  if (b.at > a && b.at < z) stops.push(b.at);
  stops.sort((m, n) => m - n);
  const line = stops.map((v, i) => `${i ? "L" : "M"}${x(v)} ${y(v)}`).join("");
  return { line, area: `${line}L${x(z)} ${base}L${x(a)} ${base}Z` };
}

/**
 * Round places along a stretch, up to eight, counted from `from`. `n` is a
 * place's number, so that every other one can be left without its words.
 */
export function ticksOf(
  { min, max }: Scale,
  from = 0
): { step: number; at: { v: number; n: number }[] } {
  const about = (max - min) / 8;
  const size = 10 ** Math.floor(Math.log10(about));
  const step = ([1, 2, 5].find((n) => n * size >= about) ?? 10) * size;
  const at: { v: number; n: number }[] = [];
  for (let n = Math.ceil((min - from) / step); n <= Math.floor((max - from) / step); n++)
    at.push({ v: from + n * step, n });
  return { step, at };
}

export interface ResultBells {
  a: Bell;
  b: Bell;
  scale: Scale;
}

/** The counts' two curves, each as wide as its own interval says. */
export function resultBells(r: ConversionAnalysis): ResultBells {
  const z = criticalZ(r.confidence, r.sided);
  const bell = (v: ConversionAnalysis["a"]): Bell => ({
    at: v.rate,
    left: Math.max(0, v.rate - v.interval[0]) / z,
    right: Math.max(0, v.interval[1] - v.rate) / z,
  });
  const a = bell(r.a);
  const b = bell(r.b);
  const [dl, dh] = r.differenceInterval;
  // A rate is from 0 to 100%; what B adds to A's may reach past that.
  const min = Math.min(...[a, b].map((x) => Math.max(0, x.at - REACH * x.left)), r.a.rate + dl);
  const max = Math.max(...[a, b].map((x) => Math.min(1, x.at + REACH * x.right)), r.a.rate + dh);
  const room = (max - min || 0.01) * 0.03;
  return { a, b, scale: { min: min - room, max: max + room } };
}

export interface PlanBells {
  a: Bell;
  b: Bell;
  scale: Scale;
  /** Past this line B is called different; a two-sided plan has one on the other side too. */
  line: number;
  other: number | null;
}

/**
 * The plan's two curves, in standard errors: A where nothing changed, and B as
 * far from it as the sample is made to find, the way the rate should move.
 */
export function planBells(
  p: Pick<AbTestPlan, "confidence" | "power" | "sided" | "direction">
): PlanBells {
  const sign = directionSign(p.direction);
  const line = sign * criticalZ(p.confidence, p.sided);
  const peak = line + sign * normalQuantile(p.power);
  const one = { left: 1, right: 1 };
  return {
    a: { at: 0, ...one },
    b: { at: peak, ...one },
    scale: { min: Math.min(0, peak) - REACH - 0.2, max: Math.max(0, peak) + REACH + 0.2 },
    line,
    other: p.sided === "two" ? -line : null,
  };
}
