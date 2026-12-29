import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** What ICE's three scales ask about. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** Impact: how big a splash it makes. */
export const SPLASH = draw("splash", [
  {
    d: "M7.6 33.4Q8.4 22.6 14.8 28.4Q16.4 14.6 21 25.6Q24 9.4 27.2 25.6Q32 14.4 33.4 28.4Q39.6 22.4 40.6 33.2Q38 41 24 41.2Q10 41 7.6 33.4Z",
    fill: "accent2",
  },
  { d: "M15.4 34.6Q24 38.2 32.8 34.4", w: 1.8 },
  { d: ring(24, 6.4, 2.6, 2.8, -2, 0.3), fill: "accent2", w: 1.8 },
  { d: ring(11.6, 14.4, 2.3, 2.6, -2, 0.3), fill: "accent2", w: 1.8 },
  { d: ring(36.8, 13.6, 2.3, 2.6, -2, 0.3), fill: "accent2", w: 1.8 },
  { d: "M3.4 40.4Q5 43 9 44M44.6 40Q43 42.8 39 44", tone: "sub", w: 1.8 },
]);

/** Confidence: how sure you are of the way. */
export const COMPASS = draw("compass", [
  { d: ring(24, 24, 19.4, 19.2, -2.3, 0.3), fill: "warning" },
  { d: ring(24, 24, 14, 13.8, -1.2, 0.3), fill: "paper", w: 1.8 },
  { d: "M24 12.4L24 14.6M24 33.6L24 35.8M12.2 24L14.4 24M33.6 24L35.8 24", tone: "sub", w: 1.8 },
  { d: "M32.6 14.4L26.8 27.2L21 21.2Z", fill: "danger", w: 2 },
  { d: "M15.2 33.6L21 21.2L26.8 27.2Z", fill: "paper", w: 2 },
  { d: dot(23.9, 24.1), w: 3 },
]);

/** Ease: how lightly it can be done. */
export const FEATHER = draw("feather", [
  {
    d: "M43.4 4.2Q29 4.8 20.8 12.6L22 17L16.4 17.4Q11.4 24.4 12.2 34.4Q21.6 35.6 28.4 31.2L27.6 26.6L33.8 26.2Q42 17.6 43.4 4.2Z",
    fill: "info",
  },
  { d: "M4.2 44.4Q13.4 33.4 38 9.8", w: 2.2 },
  { d: "M19 27.4L16.6 23.2M20.6 30.6L24.4 31M30.4 16.6L28.6 11.4M33.2 18L37 18.2", w: 1.6 },
  { d: "M28.4 41.4Q34 38.4 40.4 41", tone: "sub", w: 1.7 },
]);
