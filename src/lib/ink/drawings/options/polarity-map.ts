import { ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** What both poles are for: up there, in the light. */
export const PURPOSE = draw("sun-over-the-hill", [
  {
    d: "M24 3.4L24.2 8M11.2 8L14.2 12M37 7.6L33.8 11.8M4.6 18.4L9.4 20M43.6 18L38.8 19.8",
    w: 2.4,
  },
  { d: ring(24, 21.6, 9.4, 9.4, -2.2, 0.3), fill: "warning", w: 2.4 },
  { d: "M3.4 44.2Q9.4 27.6 24 26.8Q38.8 27.4 44.8 43.8Z", fill: "success", w: 2.6 },
  { d: "M20.4 43.8Q24.4 40 21.6 37Q19.8 34.2 24.6 31.6", tone: "paper", w: 2.4 },
]);

/** What nobody wants to end up in. */
export const FEAR = draw("storm-below", [
  {
    d: "M12.4 25.4Q4 25 4 17.8Q4.6 11.6 10.6 11.2Q12.4 3.4 21 3.4Q28.6 3.8 31 9.4Q34 7.6 38 9.2Q41.4 11 41 14.2Q44.6 15.8 44.2 20Q43 25.2 37.4 25.4Z",
    fill: "sub",
  },
  { d: "M26.4 21L18 32L23.8 31.8L21 41.6L33 28L26.8 28.2L29.8 21Z", fill: "warning", w: 2.2 },
  {
    d: "M3.4 41.4Q7.4 37.6 11.4 41.2Q15.4 44.6 19.6 41.2M28.4 41.4Q32.4 37.6 36.4 41.2Q40.4 44.4 44.8 40.8",
    tone: "accent2",
    w: 2.8,
  },
]);
