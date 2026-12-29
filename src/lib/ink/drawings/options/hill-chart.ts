import { dot } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** What stands on the hill: a signpost at its top, a finish flag at its far foot. */

/** Questions are back that way, doing is on this way. Its foot is at the bottom middle. */
export const SIGNPOST = draw("hill-signpost", [
  { d: "M24.4 46.4L23.8 4", w: 3.2 },
  { d: "M3.4 12.8L9.6 6.6L30.4 6.2L30.8 19.2L9.8 19.4Z", fill: "accent" },
  { d: "M17.4 23L38.4 22.4L44.8 28.8L38.8 35.6L17.6 35.4Z", fill: "success" },
  {
    d: `M16.2 11.4Q16.8 8.8 19.6 9Q22.6 9.6 21.8 12Q19.6 13.2 19.4 14.4${dot(19.2, 17)}`,
    w: 1.9,
  },
  { d: "M24.4 29.2L28.2 32.2L35.2 25.6", w: 2.4 },
]);

/** Stands past the foot, its cloth blown back over the way the work came. */
export const FINISH_FLAG = draw("hill-finish-flag", [
  { d: "M41 46.4L40 3.2", w: 3 },
  {
    d: "M40 5.2Q32 2.4 23.6 5.6Q15.4 8.4 5.8 5.2L6.8 23.4Q15.8 26.4 24 23.2Q32.4 20.4 40.6 23.2Z",
    fill: "paper",
  },
  { d: "M6 5.4L14.6 7L15 15.8L6.4 14.4Z", fill: "ink", w: 1 },
  { d: "M23.4 5.7L31.8 3.8L32 12.6L23.8 14.4Z", fill: "ink", w: 1 },
  { d: "M15 15.8L23.8 14.4L24 23.2L15.6 24.8Z", fill: "ink", w: 1 },
  { d: "M32 12.6L40.4 14.2L40.6 22.9L32.2 21.2Z", fill: "ink", w: 1 },
]);
