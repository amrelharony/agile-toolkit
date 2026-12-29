import {
  SHAPE_BLOCK,
  SHAPE_CONE,
  SHAPE_DIAMOND,
  SHAPE_HOURGLASS,
  SHAPE_PYRAMID,
  SHAPE_SKETCHED,
} from "@/lib/ink/drawings/options/test-pyramid";
import type { InkDrawing } from "@/lib/ink/types";
import { PYRAMID_SHAPE_LABEL, type PyramidShape } from "@/lib/quality/pyramid";

export const SHAPE_ART: Record<PyramidShape, InkDrawing> = {
  pyramid: SHAPE_PYRAMID,
  "ice-cream-cone": SHAPE_CONE,
  hourglass: SHAPE_HOURGLASS,
  diamond: SHAPE_DIAMOND,
  even: SHAPE_BLOCK,
  empty: SHAPE_SKETCHED,
};

const ART_BY_LABEL = new Map(
  (Object.keys(SHAPE_ART) as PyramidShape[]).map((s) => [PYRAMID_SHAPE_LABEL[s], SHAPE_ART[s]])
);

/** The outline of a shape by the name the page prints; none for "No run times". */
export const shapeArtOf = (label: string): InkDrawing | undefined => ART_BY_LABEL.get(label);

/** At most `room` of `n` places, evenly apart, the first and the last always among them. */
export function thinned(n: number, room: number): number[] {
  if (n <= room) return Array.from({ length: n }, (_, i) => i);
  return Array.from({ length: room }, (_, k) => Math.round((k * (n - 1)) / (room - 1)));
}
