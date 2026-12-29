import { disc, dot } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** Beside the four keys: what a team grows, and what it hands to a machine. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

export const CULTURE = draw("culture-plant", [
  { d: "M24 27.4Q23.4 18 24.2 10.6" },
  { d: "M24 20.4Q26.4 9.4 40.6 8.6Q40 21 24.2 22Z", fill: "success" },
  { d: "M23.8 25.4Q21.4 14.4 7.4 13.4Q8.2 25.4 23.8 27Z", fill: "moss" },
  { d: "M24.2 13Q18.2 8.6 23.4 3.4Q30 7.8 24.4 13.2Z", fill: "success" },
  { d: "M15.2 32L33 31.6L30.6 44.2L17.6 44.4Z", fill: "wood" },
  { d: "M12 27L36 26.6L36.2 32.2L12.4 32.6Z", fill: "wood" },
]);

export const AI_HELP = draw("robot-hand", [
  { d: "M30 17.4L35 17.2L35.4 43.4L30.2 43.6Z", fill: "paper" },
  {
    d: "M26.8 4.6L30 4.2L30.2 10.4L35 10.2L35.2 4L38.4 4.6Q42.4 12.4 35.2 18L30 18.2Q22.6 13 26.8 4.6Z",
    fill: "paper",
  },
  { d: "M3.6 38.4L10.4 31.4L16 36.8L9.4 44.2Z", fill: "accent2" },
  { d: "M18 24.4L26.6 20.6L40 22.6L39.6 27L27.4 25.4L20.8 29.4Z", fill: "accent" },
  { d: "M21 31.6L28 33L40.2 31.6L40.6 36L27.8 37.6L18.4 35.6Z", fill: "accent" },
  { d: disc(15.8, 30, 6.8), fill: "accent" },
  { d: dot(15.8, 30), w: 3.4 },
]);
