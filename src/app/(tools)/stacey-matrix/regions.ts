/** The four regions of the matrix: how a pair of values is sorted, and how each region looks. */

import {
  EVERY_WAY,
  MANY_TURNS,
  STRAIGHT_THERE,
  TANGLED_WAY,
} from "@/lib/ink/drawings/options/stacey-matrix";
import type { InkDrawing } from "@/lib/ink/types";
import type { StaceyItem } from "@/lib/stores/workspace-types";

export type Region = NonNullable<StaceyItem["region"]>;

// 0..1 scales: where low ends and high starts.
export const LOW = 0.33;
export const HIGH = 0.66;

export function regionOf(agreement: number, certainty: number): Region {
  // BUG-T8-stacey-matrix-1: classic Stacey "complicated" is "ONE axis
  // high AND the other LOW". The prior `<= 0.66` band was too wide —
  // a mid+high point (e.g. agreement 0.5, certainty 0.7) bucketed as
  // complicated instead of complex. Tighten the low-side to `< 0.33`
  // so the band actually means "low" rather than "below the high
  // threshold".
  if (agreement >= HIGH && certainty >= HIGH) return "simple";
  if (agreement <= LOW && certainty <= LOW) return "chaotic";
  if ((agreement >= HIGH && certainty < LOW) || (certainty >= HIGH && agreement < LOW)) {
    return "complicated";
  }
  return "complex";
}

export const REGIONS = ["simple", "complicated", "complex", "chaotic"] as const;

/** The list an item is in. A region the schema doesn't know (an old save's) goes in with complex. */
export function listedIn(item: Pick<StaceyItem, "region">): Region {
  return REGIONS.find((r) => r === item.region) ?? "complex";
}

interface RegionLook {
  /** The way from here to there: straight, many turns, a tangle, every way at once. */
  art: InkDrawing;
  text: string;
  /** Its pins, and the meters in its list. */
  fill: string;
}

export const REGION_LOOK: Record<Region, RegionLook> = {
  simple: {
    art: STRAIGHT_THERE,
    text: "text-success",
    fill: "bg-success [print-color-adjust:exact]",
  },
  complicated: { art: MANY_TURNS, text: "text-info", fill: "bg-info [print-color-adjust:exact]" },
  complex: {
    art: TANGLED_WAY,
    text: "text-accent-3",
    fill: "bg-accent-3 [print-color-adjust:exact]",
  },
  chaotic: { art: EVERY_WAY, text: "text-danger", fill: "bg-danger [print-color-adjust:exact]" },
};
