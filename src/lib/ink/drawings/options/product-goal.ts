import { dot } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";
import { FLAG_PLANTED } from "@/lib/ink/drawings/options/signs";

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** Given up: the way up the hill stops at a cross, and no flag stands on the top. */
export const TRAIL_LEFT = draw("trail-left", [
  {
    d: "M2.8 43.8Q12.4 40.4 20 24.6Q28.6 7.6 37 24.4Q41.4 36.6 45.6 43.6Q24 45 2.8 43.8Z",
    fill: "paper",
  },
  { d: `${dot(11.6, 40.4)}${dot(16.8, 37)}`, w: 3 },
  { d: "M22.6 24.4L33.6 36.4M33.8 24.2L22.8 36.2", tone: "danger", w: 3.4 },
]);

/** How an earlier goal ended, by its status. */
export const OUTCOME_ART = { achieved: FLAG_PLANTED, abandoned: TRAIL_LEFT } as const;
