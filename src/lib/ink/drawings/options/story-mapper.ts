import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** The story map: whoever takes the journey along its top. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** The user setting out: rucksack on, one foot in front of the other. */
export const WALKER = draw("walker", [
  { d: "M22 30.6L16.4 37.4L15.4 44.6", w: 3 },
  { d: "M27.4 30.6L32.2 37L35.4 44.4", w: 3 },
  { d: "M11.8 44.8L17 44.8M34 44.8L39.4 44", w: 2.8 },
  { d: "M20 16.6Q11.4 16 11.6 24.4L12 28.8Q15.8 31.2 20.4 29.8Z", fill: "warning" },
  {
    d: "M20.6 16.4Q26 14.6 30.6 16.8Q32.4 24.4 31.2 31.6Q25.4 33 19.6 31.4Q18.6 23.4 20.6 16.4Z",
    fill: "accent2",
  },
  { d: "M28.6 19.4L31.6 25.2L38.6 24.4", w: 2.8 },
  { d: ring(26.4, 9.4, 6.2, 6.2, -2.2, 0.3), fill: "paper" },
  {
    d: "M20.4 9.6Q19.6 3.2 26.8 3.2Q31.8 3.4 32.4 6.4Q27.4 7.4 24.2 6.6Q24 9.8 21.2 11.8Z",
    fill: "wood",
  },
  { d: dot(28.8, 10.4), w: 2.2 },
]);
