import type { InkDrawing } from "@/lib/ink/types";
import { BOXED_PRODUCT, HAND_MADE_POT, SPROUT, TAP } from "@/lib/ink/drawings/options/wardley-map";

/** The four stages of evolution, each a quarter of the map, left to right. */
export const STAGES = ["Genesis", "Custom", "Product", "Commodity"] as const;

export type Stage = (typeof STAGES)[number];

export function evolutionStage(e: number): Stage {
  if (e < 0.25) return "Genesis";
  if (e < 0.5) return "Custom";
  if (e < 0.75) return "Product";
  return "Commodity";
}

/** How evolved a component of that stage is, drawn. */
export const STAGE_ART: Record<Stage, InkDrawing> = {
  Genesis: SPROUT,
  Custom: HAND_MADE_POT,
  Product: BOXED_PRODUCT,
  Commodity: TAP,
};
