import { dot } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** Which way a key result's number should go: up to its flag, or down to it. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** More is better: the way climbs to the flag on the hill. */
export const GO_UP = draw("key-result-up", [
  { d: "M2.8 43.8Q14 41.6 20.6 32.4Q27.6 21.8 35 21.4Q41 21.6 45.2 27.6L45.4 43.6Z", fill: "moss" },
  { d: "M34.8 21.6L34.6 4.4", w: 2.6 },
  { d: "M34.6 5Q28.4 6.6 22.4 9.6Q28.6 12.2 34.8 14.6Z", fill: "success" },
  { d: "M4 32.6Q12.6 29.4 20 17.6M13.4 18.8L20.6 16.6L22.2 24", w: 3 },
]);

/** Less is better: the way runs down to the flag in the valley. */
export const GO_DOWN = draw("key-result-down", [
  {
    d: "M2.6 12.8Q10.4 13.4 16.4 24.4Q22.4 35.6 32 36.2Q39.4 36.2 45.4 32.6L45.2 44L2.8 44Z",
    fill: "moss",
  },
  { d: "M34.8 36L34.6 17.8", w: 2.6 },
  { d: "M34.6 18.4Q40 19.8 46 22.6Q40 25.2 34.8 27.8Z", fill: "success" },
  { d: "M11.4 5.4Q20 9 26.4 22.6M19 20.4L27 23.6L29.4 15.8", w: 3 },
  { d: `${dot(8.4, 34)}${dot(15.4, 38.6)}`, tone: "sub", w: 2.4 },
]);
