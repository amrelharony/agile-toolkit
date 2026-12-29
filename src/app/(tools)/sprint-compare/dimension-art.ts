import { FLAG_PLANTED } from "@/lib/ink/drawings/options/signs";
import { LENS, ON_TARGET, SMILE, SPEED, STACK } from "@/lib/ink/drawings/options/sprint-compare";
import type { InkDrawing } from "@/lib/ink/types";
import type { Dimension } from "./view";

/** What each of the six scores looks at. */
export const DIMENSION_ART: Record<Dimension, InkDrawing> = {
  Velocity: SPEED,
  Quality: LENS,
  "Scope Stability": STACK,
  "Team Happiness": SMILE,
  "Goal Achievement": FLAG_PLANTED,
  Predictability: ON_TARGET,
};
