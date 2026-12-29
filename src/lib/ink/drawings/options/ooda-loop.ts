import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** Boyd's four stages, each as the thing you do it with. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** Observe: an eye, wide open. */
export const EYE = draw("eye-open", [
  { d: "M9.8 15.4L6.2 10.6M18.2 10.8L16.4 5.4M29.6 10.6L31.2 5.2M38.2 15.2L41.8 10.2", w: 2.6 },
  {
    d: "M3.2 27Q11.8 13.8 24 13.8Q36.6 14 44.8 26.8Q36.4 40.2 24 40.4Q11.4 40 3.2 27Z",
    fill: "paper",
  },
  { d: ring(24, 27, 9.4, 9.4, -2.2, 0.3), fill: "accent2", w: 2.6 },
  { d: ring(24, 27, 3.4, 3.4, -2, 0.2), fill: "ink", w: 2.2 },
  { d: "M27.4 22.4Q29.2 23.2 29.8 25", tone: "paper", w: 2.2 },
]);

/** Orient: which way are we facing? */
export const COMPASS = draw("compass", [
  { d: "M20.4 7.8Q20.2 3.2 24.2 3.2Q28 3.4 27.6 7.6", w: 2.6 },
  { d: ring(24, 26, 18.6, 18.6, -2.2, 0.4), fill: "success" },
  { d: ring(24, 26, 13.4, 13.4, -1.8, 0.3), fill: "paper", w: 2 },
  { d: "M33.4 16.8L27.4 29.2L20.8 22.8Z", fill: "danger", w: 2.2 },
  { d: "M14.4 35.4L20.8 22.8L27.4 29.2Z", fill: "paper", w: 2.2 },
  { d: dot(24.1, 26), w: 3.6 },
]);

/** Decide: one post, two ways to go. */
export const FORK = draw("signpost", [
  { d: "M21.8 8.4Q22.2 3.6 24.2 3.6Q26.4 3.8 26.2 8.4L26.6 44H21.4Z", fill: "wood", w: 2.4 },
  { d: "M10.4 8.8L34.6 8Q35.4 13.6 34.8 18.8L10.6 19.4L4 14.2Z", fill: "paper" },
  { d: "M13.8 23.2L38 22.6L44.4 28L38 33.4L13.6 33.6Q13 28.4 13.8 23.2Z", fill: "warning" },
  { d: "M14.6 44.4Q24 42.6 34.4 44.2", w: 2.6 },
]);

/** Act: a boot on its way. */
export const BOOT = draw("boot-stepping", [
  { d: "M4.4 17.4H9.8M3.2 25.4H8.6M5 33.4H9.6", tone: "sub", w: 2.6 },
  {
    d: "M14.6 5.4Q21 6.4 28 5Q27.4 13 28.6 19.4Q31.2 25.4 38.6 26.6Q44.6 28 44.4 35L14.4 35.6Q13.2 30 14.8 23.8Q15.6 14 14.6 5.4Z",
    fill: "accent3",
  },
  {
    d: "M14.2 35.6L44.6 35Q45 39.4 43.4 41.4H27.6L26.4 38.8L24.8 41.6H14.6Q13.4 38.8 14.2 35.6Z",
    fill: "wood",
    w: 2.4,
  },
  { d: "M22.8 13.6L28 12.6M23.4 19.2L28.6 18.2M27.4 25L31.6 22.6", w: 2.2 },
]);
