/** The picture of each key value area, the same on its panel and on the wall. */

import type { EbmValueArea } from "@/lib/stores/workspace-types";
import type { InkDrawing } from "@/lib/ink/types";
import {
  ABILITY_TO_INNOVATE,
  CURRENT_VALUE,
  TIME_TO_MARKET,
  UNREALIZED_VALUE,
} from "@/lib/ink/drawings/options/ebm-dashboard";

export const AREA_ART: Record<EbmValueArea, InkDrawing> = {
  "current-value": CURRENT_VALUE,
  "unrealized-value": UNREALIZED_VALUE,
  "time-to-market": TIME_TO_MARKET,
  "ability-to-innovate": ABILITY_TO_INNOVATE,
};
