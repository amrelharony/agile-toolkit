/**
 * What each level of a strategy map is, as the picture on its cards: levels 0
 * to 3 of each shape (lib/strategy-map/formats). The card's chip says the word.
 */

import {
  ACTOR,
  BULLSEYE,
  CHIPS,
  FLAGGED_MONTH,
  GOAL_HILL,
  HELD_DEAR,
  LENS,
  PARCEL,
  PEAK,
  SPADE,
  TALLY_SLIP,
  TELESCOPE,
  TURNING_STEPS,
  WHEELBARROW,
} from "@/lib/ink/drawings/options/strategy-map";
import type { InkDrawing } from "@/lib/ink/types";
import type { StrategyMapFormat } from "@/lib/stores/workspace-types";
import { LAST_LEVEL } from "@/lib/strategy-map/formats";

type Levels = readonly [InkDrawing, InkDrawing, InkDrawing, InkDrawing];

const LEVEL_ART: Readonly<Record<StrategyMapFormat, Levels>> = {
  "impact-map": [GOAL_HILL, ACTOR, TURNING_STEPS, PARCEL],
  dibb: [TALLY_SLIP, LENS, HELD_DEAR, CHIPS],
  "lean-value-tree": [TELESCOPE, GOAL_HILL, CHIPS, WHEELBARROW],
  hoshin: [PEAK, FLAGGED_MONTH, SPADE, BULLSEYE],
};

/** A level's picture; one past the last (a hand-edited row) takes the last's. */
export function levelArt(format: StrategyMapFormat, level: number): InkDrawing {
  return LEVEL_ART[format][Math.min(Math.max(0, Math.trunc(level)), LAST_LEVEL)];
}
