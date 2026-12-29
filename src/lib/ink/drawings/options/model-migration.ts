/** The two models of a migration: the one that runs today and the one to come. */

import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";
import { disc } from "../../pen";

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

const HEAD = "M9.6 17.4Q24 15.4 38.2 17.2Q40 29 38.4 40.4Q24 42.2 9.8 40.6Q8 29 9.6 17.4Z";
const EARS = "M8.6 25Q5 25.4 5 28.6Q5 32 8.8 32.4M39.2 25Q43 25.4 43 28.6Q43 32 39.2 32.4";

/** Half asleep, its aerial bent. */
export const OLD_MODEL = draw("model-migration-old", [
  { d: HEAD, fill: "wood" },
  { d: EARS },
  { d: "M23.8 16.4L23 11.4L30.4 8.6" },
  { d: disc(32, 8, 2.3), fill: "sub", w: 1.8 },
  { d: "M14 27.2Q17.4 30 20.8 27.2M27.4 27.2Q30.8 30 34.2 27.2", w: 2.6 },
  { d: "M19 35.4Q24 34.4 29 35.4" },
  { d: "M13 21.4L16.4 22.4L14.6 24", tone: "sub", w: 1.6 },
]);

/** Wide awake, a spark on its aerial. */
export const NEW_MODEL = draw("model-migration-new", [
  { d: HEAD, fill: "accent" },
  { d: EARS },
  { d: "M24 16.4V11.6" },
  {
    d: "M24 3.4Q24.6 6.6 27.8 7.4Q24.6 8.2 24 11.4Q23.4 8.2 20.2 7.4Q23.4 6.6 24 3.4Z",
    fill: "warning",
    w: 1.8,
  },
  { d: disc(17.4, 27, 3.2), fill: "paper" },
  { d: disc(30.8, 27, 3.2), fill: "paper" },
  { d: disc(17.8, 27.2, 0.9), fill: "ink", w: 1.4 },
  { d: disc(31.2, 27.2, 0.9), fill: "ink", w: 1.4 },
  { d: "M17.6 33.8Q24 39 30.6 33.6" },
  {
    d: "M33.6 6.4L36 3.8M36.4 10.4L39.8 9.6M14.4 6.4L12 3.8M11.6 10.4L8.2 9.6",
    tone: "sub",
    w: 1.8,
  },
]);
