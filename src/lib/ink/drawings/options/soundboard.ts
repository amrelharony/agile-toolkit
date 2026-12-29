import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** What makes each sound of the facilitator's soundboard. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

export const SNARE = draw("snare", [
  { d: "M5.4 22L6.2 35.2Q9.8 43.2 24 43.6Q38.4 43.2 41.8 35.2L42.6 22Z", fill: "danger" },
  { d: "M8.4 27.6L14.4 40.8L20.6 30.6L27.6 42.8L33.8 30.4L39.6 38.6", w: 1.8 },
  { d: ring(24, 21.8, 18.8, 7.2, -2.3, 0.3), fill: "paper" },
  { d: "M40.4 3.8L14.8 20.4M45 9.8L22.4 25", tone: "wood", w: 3.6 },
  { d: `${dot(14, 20.8)}${dot(21.6, 25.4)}`, w: 5 },
]);

export const GONG = draw("gong", [
  { d: "M8 43.8L8.8 7.4M40.2 43.6L39.4 7", tone: "wood", w: 4 },
  { d: "M4 8Q24 5.6 44.2 7.6", w: 3.4 },
  { d: "M4.4 44.2L12.6 44M35.8 43.8L44.2 43.6", w: 2.8 },
  { d: "M17.6 7.4L18.6 15.4M31 7.2L30.2 15.2", w: 1.8 },
  { d: ring(24.2, 26.4, 12.8, 13, -2.3, 0.3), fill: "warning" },
  { d: ring(24.2, 26.6, 4.8, 4.8, -2, 0.3), fill: "wood", w: 2 },
]);

export const DESK_BELL = draw("desk-bell", [
  { d: "M7 34.4Q8.4 15.6 24 15.4Q39.6 15.6 41 34.2Z", fill: "warning" },
  { d: "M4.6 34.8Q24 33.4 43.4 34.4L42 41.8Q24 43.4 6 42Z", fill: "wood" },
  { d: "M24 15.4L24 10.6", w: 2.6 },
  { d: ring(24, 8, 5, 3, -2.3, 0.3), fill: "paper" },
  { d: "M13.2 28.6Q14.6 22.4 19.4 20.4", w: 2 },
  { d: "M9.4 14.8L5.4 10.6M38.6 14.6L42.8 10.4", w: 2.4 },
]);

/** Asking Amr for a cheer: the call goes out, his answer is his own picture. */
export const CHEER = draw("cheer", [
  { d: "M13.6 29.6L16.4 42.6Q20 44.4 23.2 41.8L21 31.6Z", fill: "wood" },
  { d: "M8.6 18L32 6.6L35.2 38L10.8 30.4Z", fill: "accent" },
  { d: "M8.6 18Q3.6 19 4 24.6Q5 30.4 10.8 30.4Z", fill: "paper" },
  { d: ring(33.6, 22.4, 3.6, 15.8, -2.3, 0.3, -5), fill: "paper" },
  { d: "M40.6 14.6L44.4 12M41.8 22.4L45 22.2M41 30.2L44.6 32.8", w: 2.2 },
]);
