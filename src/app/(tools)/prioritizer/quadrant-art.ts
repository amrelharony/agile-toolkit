import { BIG_BETS, FILL_INS, QUICK_WINS, TIME_WASTERS } from "@/lib/ink/drawings/options/matrix";
import type { InkDrawing } from "@/lib/ink/types";
import type { ValueEffortQuadrant } from "@/lib/prioritization/methods/value-effort";

/** What a job in each corner is like, as on the Value vs Effort matrix. */
export const QUADRANT_ART: Readonly<Record<ValueEffortQuadrant, InkDrawing>> = {
  quick_wins: QUICK_WINS,
  big_bets: BIG_BETS,
  fill_ins: FILL_INS,
  time_wasters: TIME_WASTERS,
};
