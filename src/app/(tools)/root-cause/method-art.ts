/** The picture of each way to look for a cause: on the tiles that choose one, and in the list. */

import { FISH_BONES, LOOP_ROUND, WHY_STAIRS } from "@/lib/ink/drawings/options/root-cause";
import type { InkDrawing } from "@/lib/ink/types";
import type { RootCauseMethod } from "@/lib/stores/workspace-types";

export const METHOD_ART: Record<RootCauseMethod, InkDrawing> = {
  "five-whys": WHY_STAIRS,
  fishbone: FISH_BONES,
  "causal-loop": LOOP_ROUND,
};
