import type { Rect } from "@/lib/geometry/bbox";
import { draftCurve, type Point } from "@/lib/ink/draft";
import { mulberry32 } from "@/lib/ink/rng";

/** What a cluster is looped in, on the board and beside its name in the AI's list. */
const CLUSTER_INKS = [
  "var(--chart-1)",
  "var(--chart-4)",
  "var(--chart-3)",
  "var(--chart-2)",
  "var(--chart-5)",
  "var(--accent)",
];

export const clusterInk = (id: number): string => CLUSTER_INKS[id % CLUSTER_INKS.length];

/**
 * A loop thrown round a cluster's box with a pen, in the box's own units: never
 * inside it, so it crosses none of its notes, and past its own start at the end.
 */
export function clusterLoop({ x, y, w, h }: Rect, seed: number): string {
  const rand = mulberry32(seed + 31);
  const out = (most: number) => 1 + rand() * most;
  const r = Math.min(26, w / 4, h / 4);
  const [x2, y2] = [x + w, y + h];
  const points: Point[] = [
    [x + r * 0.7, y - 7],
    [x + w * 0.5, y - out(5)],
    [x2 - r, y - out(3)],
    [x2 + out(2), y + r],
    [x2 + out(5), y + h * 0.5],
    [x2 + out(2), y2 - r],
    [x2 - r, y2 + out(2)],
    [x + w * 0.5, y2 + out(5)],
    [x + r, y2 + out(2)],
    [x - out(2), y2 - r],
    [x - out(5), y + h * 0.5],
    [x - out(2), y + r],
    [x + r * 0.8, y - 1],
    [x + r * 2.2, y - 9],
  ];
  return draftCurve(points);
}
