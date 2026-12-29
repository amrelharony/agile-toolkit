import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** The value stream map: its two states, its bottleneck, and who the work is for. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** How it goes today: a pile taller than the two stages it lies between. */
export const STATE_NOW = draw("state-now", [
  { d: "M3.4 28.4L15 28L15.2 43L3.6 43.2Z", fill: "accent2" },
  { d: "M33 28.2L44.6 27.8L44.8 42.8L33.2 43Z", fill: "accent2" },
  { d: "M17.4 36.6L30.8 36.2L31 43L17.6 43.2Z", fill: "warning" },
  { d: "M18.8 29.6L32 29.4L31.8 36L18.6 36.4Z", fill: "warning" },
  { d: "M16.6 22.6L29.6 22.2L29.8 29.2L16.8 29.4Z", fill: "warning" },
  { d: "M18.6 15.4L31.6 15.6L31.4 22L18.4 22.4Z", fill: "warning" },
  { d: "M17.2 8L30 8.6L29.8 15.4L17 14.8Z", fill: "warning" },
  { d: "M3 45Q24 46.2 45 44.8", tone: "sub", w: 1.6 },
]);

/** How it should go: straight through, nothing lying about. */
export const STATE_WANTED = draw("state-wanted", [
  { d: "M3.4 13.4L15.4 13L15.8 36L3.8 36.4Z", fill: "accent2" },
  { d: "M20.6 13.2L32.4 12.8L32.8 35.8L21 36.2Z", fill: "accent2" },
  { d: "M15.8 24.8L20.6 24.6", w: 2.6 },
  { d: "M32.8 24.4L44 24.2M38 17.6L44.6 24.2L38.4 30.8", w: 2.6 },
  { d: "M3 39.4Q17 40.8 34 39.4", tone: "sub", w: 1.6 },
]);

/** Where the work jams: a bottle on its side, slips crowding at its neck. */
export const BOTTLENECK = draw("bottleneck", [
  {
    d: "M3.6 12.6Q3.6 9 7 9L18.6 8.8Q25.4 9.4 28.8 16.4Q30 18.8 33 18.8L44.2 18.6L44.4 29.4L33 29.6Q30 29.8 28.8 32Q25.4 38.8 18.6 39.4L7 39.4Q3.6 39.4 3.6 35.8Z",
    fill: "info",
  },
  { d: "M7.4 13.2L16.8 12.4L17.6 20.2L8.2 21Z", fill: "paper", w: 1.8 },
  { d: "M6.6 25.4L15.6 27L14.2 35.2L5.6 33.6Z", fill: "paper", w: 1.8 },
  { d: "M16.6 28.4L24.4 24.6L27 31L19.4 35Z", fill: "paper", w: 1.8 },
  { d: "M18 16.6L25.6 19L24 26L16.4 23.4Z", fill: "paper", w: 1.8 },
  { d: "M30.6 21.4L39 20.8L39.4 26.8L31 27.4Z", fill: "warning", w: 1.8 },
]);

/** Out of the last stage: somebody has it in their hands. */
export const IN_THEIR_HANDS = draw("in-their-hands", [
  { d: "M7 44.4Q7.6 30.6 17 28.4L31 28.2Q40.6 30.4 41.4 44.2Z", fill: "accent3" },
  { d: ring(24, 16, 9.6, 10.2, -2.2, 0.3), fill: "paper" },
  {
    d: "M14.4 14.4Q14 4.6 24 4.4Q34 4.6 33.8 14.2Q28.8 13.6 26.4 9.8Q21.4 14 14.4 14.4Z",
    fill: "wood",
  },
  { d: `${dot(20.6, 17.4)}${dot(27.8, 17.4)}`, w: 2.8 },
  { d: "M20.6 21.2Q24 23.8 27.6 21", w: 1.7 },
  { d: "M14.6 31L33.8 30.4L34.2 44.2L15 44.6Z", fill: "paper" },
  { d: "M19.4 37.8L22.8 41L29.6 34", tone: "success", w: 2.8 },
]);
