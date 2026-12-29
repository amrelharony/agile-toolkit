import { disc, dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** The three places a pull request passes: opened, reviewed, merged. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** A change on its sheet: lines that go, lines that come. */
export const PR_OPENED = draw("pr-opened", [
  { d: "M9.6 4.6L30.4 4.4L39.4 13.6L39.2 43.2L9.4 43.6Z", fill: "paper" },
  { d: "M30.2 4.8L30.4 13.8L39 13.8", w: 2 },
  { d: "M15 14.4L20 14.2M15 34.4L20 34.2", w: 2.4 },
  { d: "M24.4 21L33.6 20.8M15.2 21L19.4 20.8", tone: "danger", w: 2.8 },
  { d: "M24.4 27.8L33.6 27.6M15.2 27.8L19.6 27.6M17.4 25.6L17.4 29.8", tone: "success", w: 2.8 },
]);

/** Somebody has read it and says something. */
export const PR_REVIEWED = draw("pr-reviewed", [
  { d: "M5.6 4.6L23.4 4.4L31 12.2L30.8 40.6L5.4 41Z", fill: "paper" },
  { d: "M23.2 4.8L23.4 12.4L30.6 12.4", w: 2 },
  { d: "M10.4 14.2L17.8 14M10.4 20.6L15.4 20.4M10.4 27L14 26.8", tone: "sub", w: 2.4 },
  {
    d: "M20.8 19.8L41 19.4Q44.4 19.8 44.6 23L44.6 34.4Q44.4 37.6 41 37.8L30.8 38L24.4 44.6L24.6 38Q18.4 38.2 18 34.6L17.8 23.2Q18 20 20.8 19.8Z",
    fill: "info",
  },
  { d: `${dot(24.8, 28.8)}${dot(31.2, 28.7)}${dot(37.6, 28.6)}`, w: 4 },
]);

/** Its branch has joined the main line. */
export const PR_MERGED = draw("pr-merged", [
  { d: "M32.4 4.4L32.6 13M32.4 35.6L32.6 44.4", w: 3 },
  { d: "M32.4 13L32.6 24", w: 3 },
  { d: "M12.8 13.6Q12.6 28.2 25.4 29.6", w: 3 },
  { d: ring(12.8, 9.4, 4.6, 4.6, -2.2, 0.3), fill: "paper", w: 2.4 },
  { d: ring(32.6, 30, 7.4, 7.2, -2.2, 0.3), fillD: disc(32.6, 30, 7.2), fill: "success", w: 2.6 },
  { d: "M29.2 30.2Q31 31.4 31.8 33.2Q33.6 29 36.4 26.8", w: 2.4 },
]);
