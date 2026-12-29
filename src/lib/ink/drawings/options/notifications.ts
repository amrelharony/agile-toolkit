import { ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** What a level or a badge brings: a line in a list, a card held up now and then, a string of flags. */

/** Focus with no end of its own: a switch that is on until somebody turns it off. */
export const SWITCHED_ON = draw("focus-switch", [
  {
    d: "M15.4 13.2L33.2 12.8Q43.6 13.2 44 23.8Q43.6 34.6 33 35L15 35.2Q4.6 34.6 4.2 24.4Q4.6 13.6 15.4 13.2Z",
    fill: "accent",
  },
  { d: ring(33, 24, 7.6, 7.6, -2.2, 0.3), fill: "paper" },
  { d: "M13.2 24.4L20.6 24.2", w: 2.6 },
]);

export const QUIET = draw("celebrate-quiet", [
  { d: "M9.4 5.6L38.4 4.8L39.2 42.6L10 43.4Z", fill: "paper" },
  { d: ring(16.4, 14.6, 2.9, 2.9, -2, 0.2), fill: "warning", w: 1.7 },
  { d: "M22.8 14.8L33.6 14.4", tone: "sub", w: 1.9 },
  { d: ring(16.6, 24.4, 2.9, 2.9, -1.6, 0.2), fill: "info", w: 1.7 },
  { d: "M23 24.6L31 24.2", tone: "sub", w: 1.9 },
  { d: ring(16.8, 34.2, 2.9, 2.9, -2.4, 0.2), fill: "success", w: 1.7 },
  { d: "M23.2 34.4L33.8 34", tone: "sub", w: 1.9 },
]);

export const BALANCED = draw("celebrate-balanced", [
  { d: "M17.4 25.4L11.6 42.6L18.4 39.8L22.4 45L26 29Z", fill: "info" },
  { d: "M30.6 25.4L36.6 42.4L29.8 39.8L25.8 45L22 29Z", fill: "info" },
  { d: ring(24, 17.8, 13.6, 13.6, -2.2, 0.4), fill: "warning" },
  { d: ring(24, 17.8, 9, 9, -1.4, 0.3), w: 1.5 },
  { d: "M18.8 18.2L22.8 21.8L29.6 13.6", w: 2.6 },
]);

export const LIVELY = draw("celebrate-lively", [
  { d: "M2.6 8.4Q23.4 23.6 45.4 7.4", w: 2 },
  { d: "M5.4 10.4L15.2 15.6L7.2 24.4Z", fill: "danger" },
  { d: "M18.4 16.8L29.8 16.8L24.4 27.6Z", fill: "warning" },
  { d: "M33 15.4L42.6 9.8L41.6 22Z", fill: "accent" },
  { d: "M5.6 33.4L12.4 31.2M9.8 41.6L15.4 37.4", tone: "info", w: 2.6 },
  { d: "M42.4 33L35.8 31M38.2 41.6L32.8 37.2", tone: "plum", w: 2.6 },
  { d: ring(24, 38, 6.4, 6.4, -2, 0.3), fill: "success" },
  { d: "M21.2 38.2L23.2 40.2L27 35.8", w: 2 },
]);
